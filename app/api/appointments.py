from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, current_app, g, jsonify, request, send_file

from app.api.doctors import MAX_DATABASE_ID, _calculate_open_slots
from app.api.requests import json_object
from app.api.responses import api_error
from app.auth import roles_required
from app.db import get_db_connection
from app.notifications import build_appointment_receipt_pdf, send_appointment_confirmation


appointments_bp = Blueprint("appointments", __name__, url_prefix="/api/v1")
APPOINTMENT_STATUSES = {"booked", "cancelled", "completed", "no_show"}
PER_PAGE = 20
MAX_PAGE = 100000
APPOINTMENT_SELECT = """
    SELECT a.id, a.patient_id, a.doctor_id, a.start_at, a.end_at,
           a.status, a.reason, d.appointment_duration_minutes,
           d.consultation_fee, u.full_name AS doctor_name,
           s.name AS specialty_name
    FROM appointments a
    JOIN doctors d ON d.id = a.doctor_id
    JOIN users u ON u.id = d.user_id
    JOIN specialties s ON s.id = d.specialty_id
"""


def _parse_start_at(value):
    if not isinstance(value, str) or not value or len(value) > 40:
        return None
    try:
        parsed = datetime.fromisoformat(
            value[:-1] + "+00:00" if value.endswith("Z") else value
        )
    except ValueError:
        return None
    if (
        parsed.tzinfo is None
        or parsed.utcoffset() is None
        or parsed.second != 0
        or parsed.microsecond != 0
    ):
        return None
    return parsed


def _validate_booking(data):
    errors = {}
    unknown = set(data) - {"doctor_id", "start_at", "reason"}
    if unknown:
        errors["fields"] = "Unknown fields: {}".format(", ".join(sorted(unknown)))

    doctor_id = data.get("doctor_id")
    if (
        not isinstance(doctor_id, int)
        or isinstance(doctor_id, bool)
        or not 1 <= doctor_id <= MAX_DATABASE_ID
    ):
        errors["doctor_id"] = "Select a valid doctor."

    start_at = _parse_start_at(data.get("start_at"))
    if start_at is None:
        errors["start_at"] = (
            "Enter an ISO 8601 appointment date and time with a timezone offset."
        )

    reason = data.get("reason")
    if reason is not None and (
        not isinstance(reason, str) or len(reason.strip()) > 1000
    ):
        errors["reason"] = "Reason must be 1000 characters or fewer."
    elif isinstance(reason, str):
        reason = reason.strip() or None

    if errors:
        return None, errors
    return {"doctor_id": doctor_id, "start_at": start_at, "reason": reason}, {}


def _validate_reschedule(data):
    errors = {}
    unknown = set(data) - {"start_at"}
    if unknown:
        errors["fields"] = "Unknown fields: {}".format(", ".join(sorted(unknown)))
    start_at = _parse_start_at(data.get("start_at"))
    if start_at is None:
        errors["start_at"] = (
            "Enter an ISO 8601 appointment date and time with a timezone offset."
        )
    if errors:
        return None, errors
    return {"start_at": start_at}, {}


def _to_utc(value):
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _utc_datetime_for_database(value):
    return _to_utc(value).replace(tzinfo=None)


def _clinic_day_bounds(selected_date, clinic_timezone):
    start_local = datetime.combine(
        selected_date, time.min, tzinfo=clinic_timezone
    )
    end_local = datetime.combine(
        selected_date + timedelta(days=1), time.min, tzinfo=clinic_timezone
    )
    return (
        start_local.astimezone(timezone.utc).replace(tzinfo=None),
        end_local.astimezone(timezone.utc).replace(tzinfo=None),
    )


def _open_slots_for_date(
    cursor, doctor_id, selected_date, duration_minutes, clinic_timezone, exclude_id=None
):
    if selected_date == date.max:
        return []
    cursor.execute(
        """
        SELECT TIME_FORMAT(start_time, '%H:%i') AS start_time,
               TIME_FORMAT(end_time, '%H:%i') AS end_time,
               TIME_FORMAT(break_start, '%H:%i') AS break_start,
               TIME_FORMAT(break_end, '%H:%i') AS break_end
        FROM doctor_availability
        WHERE doctor_id = %s
          AND weekday = %s
          AND is_available = TRUE
        ORDER BY start_time
        """,
        (doctor_id, selected_date.weekday()),
    )
    weekly_hours = cursor.fetchall()
    if not weekly_hours:
        return []

    cursor.execute(
        """
        SELECT 1
        FROM doctor_unavailable_dates
        WHERE doctor_id = %s AND unavailable_date = %s
        LIMIT 1
        """,
        (doctor_id, selected_date),
    )
    if cursor.fetchone() is not None:
        return []

    day_start, day_end = _clinic_day_bounds(selected_date, clinic_timezone)
    appointment_query = """
        SELECT start_at, end_at
        FROM appointments
        WHERE doctor_id = %s
          AND status = 'booked'
          AND start_at < %s
          AND end_at > %s
    """
    parameters = [doctor_id, day_end, day_start]
    if exclude_id is not None:
        appointment_query += " AND id <> %s"
        parameters.append(exclude_id)
    cursor.execute(appointment_query, parameters)
    appointments = cursor.fetchall()
    cursor.execute("SELECT UTC_TIMESTAMP() AS utc_now")
    utc_now = cursor.fetchone()["utc_now"].replace(tzinfo=timezone.utc)

    return _calculate_open_slots(
        selected_date,
        weekly_hours,
        appointments,
        duration_minutes,
        clinic_timezone,
        utc_now,
    )


def _lock_booked_appointments_for_day(
    cursor,
    doctor_id,
    selected_date,
    clinic_timezone,
    exclude_id=None,
):
    day_start, day_end = _clinic_day_bounds(selected_date, clinic_timezone)
    query = """
        SELECT id, start_at, end_at
        FROM appointments
        WHERE doctor_id = %s
          AND status = 'booked'
          AND start_at < %s
          AND end_at > %s
    """
    parameters = [doctor_id, day_end, day_start]
    if exclude_id is not None:
        query += " AND id <> %s"
        parameters.append(exclude_id)
    query += " FOR UPDATE"
    cursor.execute(query, parameters)
    return cursor.fetchall()


def _slot_start_utc(slot):
    return datetime.fromisoformat(slot["start_at"]).astimezone(timezone.utc)


def _find_requested_slot(slots, requested_start_at):
    requested_utc = requested_start_at.astimezone(timezone.utc)
    return next(
        (slot for slot in slots if _slot_start_utc(slot) == requested_utc),
        None,
    )


def _serialize_appointment(appointment, clinic_timezone):
    start_at = _to_utc(appointment["start_at"]).astimezone(clinic_timezone)
    end_at = _to_utc(appointment["end_at"]).astimezone(clinic_timezone)
    fee = appointment["consultation_fee"]
    return {
        "id": appointment["id"],
        "doctor_id": appointment["doctor_id"],
        "doctor_name": appointment["doctor_name"],
        "specialty_name": appointment["specialty_name"],
        "start_at": start_at.isoformat(timespec="minutes"),
        "end_at": end_at.isoformat(timespec="minutes"),
        "status": appointment["status"],
        "reason": appointment["reason"],
        "duration_minutes": appointment["appointment_duration_minutes"],
        "consultation_fee": format(fee, ".2f") if fee is not None else None,
    }


def _load_appointment(cursor, appointment_id, patient_id=None):
    query = APPOINTMENT_SELECT + " WHERE a.id = %s"
    parameters = [appointment_id]
    if patient_id is not None:
        query += " AND a.patient_id = %s"
        parameters.append(patient_id)
    cursor.execute(query, parameters)
    return cursor.fetchone()


def _appointment_not_available():
    return api_error(
        409,
        "appointment_time_unavailable",
        "That appointment time is no longer available. Choose another time.",
    )


def _active_doctor(cursor, doctor_id, lock=False):
    query = """
        SELECT d.id, d.is_active AS doctor_active, u.is_active AS user_active,
               d.appointment_duration_minutes
        FROM doctors d
        JOIN users u ON u.id = d.user_id
        WHERE d.id = %s
    """
    if lock:
        query += " FOR UPDATE"
    cursor.execute(query, (doctor_id,))
    return cursor.fetchone()


def _booking_end(start_at, duration_minutes):
    return start_at.astimezone(timezone.utc) + timedelta(minutes=duration_minutes)


@appointments_bp.post("/appointments")
@roles_required("patient")
def create_appointment():
    data, error_response = json_object()
    if error_response:
        return error_response
    booking, errors = _validate_booking(data)
    if errors:
        return api_error(
            400,
            "validation_error",
            "Correct the appointment details and try again.",
            errors,
        )

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    local_start = booking["start_at"].astimezone(clinic_timezone)
    connection = get_db_connection()
    try:
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        try:
            doctor = _active_doctor(cursor, booking["doctor_id"], lock=True)
            if doctor is None:
                connection.rollback()
                return api_error(404, "not_found", "Doctor not found.")
            if not doctor["doctor_active"] or not doctor["user_active"]:
                connection.rollback()
                return api_error(409, "doctor_unavailable", "This doctor is not accepting appointments.")

            _lock_booked_appointments_for_day(
                cursor,
                doctor["id"],
                local_start.date(),
                clinic_timezone,
            )
            slots = _open_slots_for_date(
                cursor,
                doctor["id"],
                local_start.date(),
                doctor["appointment_duration_minutes"],
                clinic_timezone,
            )
            if _find_requested_slot(slots, booking["start_at"]) is None:
                connection.rollback()
                return _appointment_not_available()

            start_utc = booking["start_at"].astimezone(timezone.utc)
            end_utc = _booking_end(
                booking["start_at"], doctor["appointment_duration_minutes"]
            )
            cursor.execute(
                """
                INSERT INTO appointments (
                    patient_id, doctor_id, start_at, end_at, reason
                )
                VALUES (%s, %s, %s, %s, %s)
                """,
                (
                    g.current_user["id"],
                    doctor["id"],
                    start_utc.replace(tzinfo=None),
                    end_utc.replace(tzinfo=None),
                    booking["reason"],
                ),
            )
            appointment_id = cursor.lastrowid
            appointment = _load_appointment(cursor, appointment_id, g.current_user["id"])
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()

    serialized = _serialize_appointment(appointment, clinic_timezone)
    notification = send_appointment_confirmation(
        serialized,
        g.current_user["email"],
        g.current_user["full_name"],
    )
    return jsonify(
        appointment=serialized,
        notification=notification,
        message="Appointment booked successfully.",
    ), 201


@appointments_bp.get("/appointments/<int:appointment_id>/receipt.pdf")
@roles_required("patient")
def download_patient_receipt(appointment_id):
    if not 1 <= appointment_id <= MAX_DATABASE_ID:
        return api_error(404, "not_found", "Appointment not found.")
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            appointment = _load_appointment(
                cursor, appointment_id, g.current_user["id"]
            )
        finally:
            cursor.close()
    finally:
        connection.close()
    if appointment is None:
        return api_error(404, "not_found", "Appointment not found.")

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    serialized = _serialize_appointment(appointment, clinic_timezone)
    pdf_bytes = build_appointment_receipt_pdf(
        serialized,
        g.current_user["full_name"],
    )
    from io import BytesIO

    return send_file(
        BytesIO(pdf_bytes),
        mimetype="application/pdf",
        as_attachment=True,
        download_name="medislot-appointment-{}.pdf".format(appointment_id),
    )


def _parse_list_filters():
    errors = {}
    allowed = {"period", "status", "date", "page"}
    unknown = set(request.args) - allowed
    if unknown:
        errors["query"] = "Unsupported query parameters: {}".format(
            ", ".join(sorted(unknown))
        )
    for key in request.args:
        if len(request.args.getlist(key)) != 1:
            errors[key] = "Provide this query parameter only once."

    period = request.args.get("period", "upcoming")
    if period not in {"upcoming", "past", "all"}:
        errors["period"] = "Choose upcoming, past, or all."

    status = request.args.get("status")
    if status is not None and status not in APPOINTMENT_STATUSES:
        errors["status"] = "Choose a valid appointment status."

    date_value = request.args.get("date")
    selected_date = None
    if date_value is not None:
        if not isinstance(date_value, str) or len(date_value) != 10:
            selected_date = None
        else:
            try:
                selected_date = date.fromisoformat(date_value)
            except ValueError:
                selected_date = None
        if selected_date is None or selected_date.isoformat() != date_value or selected_date == date.max:
            errors["date"] = "Enter a date in YYYY-MM-DD format."

    page_value = request.args.get("page", "1")
    page = 1
    if (
        len(page_value) > len(str(MAX_PAGE))
        or not page_value.isascii()
        or not page_value.isdigit()
    ):
        errors["page"] = "Page must be a positive integer."
    else:
        page = int(page_value)
        if not 1 <= page <= MAX_PAGE:
            errors["page"] = "Page must be between 1 and {}.".format(MAX_PAGE)

    if errors:
        return None, errors
    return {
        "period": period,
        "status": status,
        "date": selected_date,
        "page": page,
    }, {}


@appointments_bp.get("/appointments")
@roles_required("patient")
def list_patient_appointments():
    filters, errors = _parse_list_filters()
    if errors:
        return api_error(
            400,
            "validation_error",
            "Correct the appointment filters and try again.",
            errors,
        )

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    clauses = ["a.patient_id = %s"]
    parameters = [g.current_user["id"]]
    if filters["period"] == "upcoming":
        clauses.append("a.status = 'booked' AND a.start_at >= UTC_TIMESTAMP()")
    elif filters["period"] == "past":
        clauses.append("NOT (a.status = 'booked' AND a.start_at >= UTC_TIMESTAMP())")
    if filters["status"] is not None:
        clauses.append("a.status = %s")
        parameters.append(filters["status"])
    if filters["date"] is not None:
        start_at, end_at = _clinic_day_bounds(filters["date"], clinic_timezone)
        clauses.append("a.start_at >= %s AND a.start_at < %s")
        parameters.extend((start_at, end_at))
    where_clause = " AND ".join(clauses)

    if filters["period"] == "upcoming":
        order_clause = "a.start_at ASC, a.id ASC"
    else:
        order_clause = "a.start_at DESC, a.id DESC"

    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                "SELECT COUNT(*) AS total FROM appointments a WHERE {}".format(
                    where_clause
                ),
                parameters,
            )
            total = cursor.fetchone()["total"]
            cursor.execute(
                "{} WHERE {} ORDER BY {} LIMIT %s OFFSET %s".format(
                    APPOINTMENT_SELECT, where_clause, order_clause
                ),
                parameters + [PER_PAGE, (filters["page"] - 1) * PER_PAGE],
            )
            appointments = [
                _serialize_appointment(row, clinic_timezone)
                for row in cursor.fetchall()
            ]
        finally:
            cursor.close()
    finally:
        connection.close()

    pages = (total + PER_PAGE - 1) // PER_PAGE
    return jsonify(
        appointments=appointments,
        period=filters["period"],
        timezone=current_app.config["CLINIC_TIMEZONE"],
        pagination={
            "page": filters["page"],
            "per_page": PER_PAGE,
            "total": total,
            "pages": pages,
            "has_next": filters["page"] < pages,
        },
    )


@appointments_bp.get("/appointments/<int:appointment_id>")
@roles_required("patient")
def get_patient_appointment(appointment_id):
    if not 1 <= appointment_id <= MAX_DATABASE_ID:
        return api_error(404, "not_found", "Appointment not found.")
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            appointment = _load_appointment(
                cursor, appointment_id, g.current_user["id"]
            )
        finally:
            cursor.close()
    finally:
        connection.close()
    if appointment is None:
        return api_error(404, "not_found", "Appointment not found.")
    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    return jsonify(
        appointment=_serialize_appointment(appointment, clinic_timezone)
    )


@appointments_bp.patch("/appointments/<int:appointment_id>")
@roles_required("patient")
def reschedule_patient_appointment(appointment_id):
    if not 1 <= appointment_id <= MAX_DATABASE_ID:
        return api_error(404, "not_found", "Appointment not found.")
    data, error_response = json_object()
    if error_response:
        return error_response
    reschedule, errors = _validate_reschedule(data)
    if errors:
        return api_error(
            400,
            "validation_error",
            "Provide a valid new appointment time.",
            errors,
        )

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    local_start = reschedule["start_at"].astimezone(clinic_timezone)
    connection = get_db_connection()
    try:
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                "SELECT doctor_id FROM appointments WHERE id = %s AND patient_id = %s",
                (appointment_id, g.current_user["id"]),
            )
            original = cursor.fetchone()
            if original is None:
                connection.rollback()
                return api_error(404, "not_found", "Appointment not found.")

            doctor = _active_doctor(cursor, original["doctor_id"], lock=True)
            if doctor is None:
                connection.rollback()
                return api_error(404, "not_found", "Appointment not found.")
            if not doctor["doctor_active"] or not doctor["user_active"]:
                connection.rollback()
                return api_error(409, "doctor_unavailable", "This doctor is not accepting appointments.")

            cursor.execute(
                """
                SELECT id, doctor_id, status, start_at, UTC_TIMESTAMP() AS utc_now
                FROM appointments
                WHERE id = %s AND patient_id = %s
                FOR UPDATE
                """,
                (appointment_id, g.current_user["id"]),
            )
            current = cursor.fetchone()
            if current is None:
                connection.rollback()
                return api_error(404, "not_found", "Appointment not found.")
            if (
                current["status"] != "booked"
                or current["start_at"] <= current["utc_now"]
            ):
                connection.rollback()
                return api_error(
                    409,
                    "appointment_not_reschedulable",
                    "Only upcoming booked appointments can be rescheduled.",
                )

            _lock_booked_appointments_for_day(
                cursor,
                doctor["id"],
                local_start.date(),
                clinic_timezone,
                exclude_id=appointment_id,
            )
            slots = _open_slots_for_date(
                cursor,
                doctor["id"],
                local_start.date(),
                doctor["appointment_duration_minutes"],
                clinic_timezone,
                exclude_id=appointment_id,
            )
            if _find_requested_slot(slots, reschedule["start_at"]) is None:
                connection.rollback()
                return _appointment_not_available()

            start_utc = reschedule["start_at"].astimezone(timezone.utc)
            end_utc = _booking_end(
                reschedule["start_at"], doctor["appointment_duration_minutes"]
            )
            cursor.execute(
                """
                UPDATE appointments
                SET start_at = %s, end_at = %s
                WHERE id = %s AND patient_id = %s AND status = 'booked'
                """,
                (
                    start_utc.replace(tzinfo=None),
                    end_utc.replace(tzinfo=None),
                    appointment_id,
                    g.current_user["id"],
                ),
            )
            appointment = _load_appointment(
                cursor, appointment_id, g.current_user["id"]
            )
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()

    return jsonify(
        appointment=_serialize_appointment(appointment, clinic_timezone),
        message="Appointment rescheduled successfully.",
    )


@appointments_bp.post("/appointments/<int:appointment_id>/cancel")
@roles_required("patient", "admin")
def cancel_appointment(appointment_id):
    if not 1 <= appointment_id <= MAX_DATABASE_ID:
        return api_error(404, "not_found", "Appointment not found.")
    patient_id = (
        g.current_user["id"] if g.current_user["role"] == "patient" else None
    )
    query = """
        SELECT id, patient_id, status, start_at, UTC_TIMESTAMP() AS utc_now
        FROM appointments
        WHERE id = %s
    """
    parameters = [appointment_id]
    if patient_id is not None:
        query += " AND patient_id = %s"
        parameters.append(patient_id)
    query += " FOR UPDATE"

    connection = get_db_connection()
    try:
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(query, parameters)
            appointment = cursor.fetchone()
            if appointment is None:
                connection.rollback()
                return api_error(404, "not_found", "Appointment not found.")
            if (
                appointment["status"] != "booked"
                or appointment["start_at"] <= appointment["utc_now"]
            ):
                connection.rollback()
                return api_error(
                    409,
                    "appointment_not_cancellable",
                    "Only upcoming booked appointments can be cancelled.",
                )

            cursor.execute(
                """
                UPDATE appointments
                SET status = 'cancelled'
                WHERE id = %s AND status = 'booked'
                  AND start_at > UTC_TIMESTAMP()
                """,
                (appointment_id,),
            )
            if cursor.rowcount != 1:
                connection.rollback()
                return api_error(
                    409,
                    "appointment_not_cancellable",
                    "Only upcoming booked appointments can be cancelled.",
                )
            appointment = _load_appointment(cursor, appointment_id)
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    return jsonify(
        appointment=_serialize_appointment(appointment, clinic_timezone),
        message="Appointment cancelled successfully.",
    )


def _parse_doctor_appointment_filters():
    from datetime import date as date_type

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    date_value = request.args.get("date")
    if date_value is None or not date_value.strip():
        selected_date = datetime.now(clinic_timezone).date()
    else:
        try:
            selected_date = date_type.fromisoformat(date_value)
        except ValueError:
            selected_date = None

    status = request.args.get("status")
    if status not in (None, "booked", "cancelled", "completed", "no_show"):
        status = "invalid"

    try:
        page = int(request.args.get("page", "1"))
    except (TypeError, ValueError):
        page = 0

    errors = {}
    if selected_date is None:
        errors["date"] = "Use a valid date in YYYY-MM-DD format."
    if status == "invalid":
        errors["status"] = "Select a valid appointment status."
    if not 1 <= page <= MAX_PAGE:
        errors["page"] = "Page must be between 1 and 100000."
    if errors:
        return None, errors
    return {"date": selected_date, "status": status, "page": page}, {}


def _serialize_doctor_appointment(row, clinic_timezone):
    start_at = _to_utc(row["start_at"]).astimezone(clinic_timezone)
    end_at = _to_utc(row["end_at"]).astimezone(clinic_timezone)
    fee = row.get("consultation_fee")
    return {
        "id": row["id"],
        "patient_id": row["patient_id"],
        "patient_name": row["patient_name"],
        "patient_phone": row["patient_phone"],
        "doctor_id": row["doctor_id"],
        "start_at": start_at.isoformat(timespec="minutes"),
        "end_at": end_at.isoformat(timespec="minutes"),
        "status": row["status"],
        "reason": row["reason"],
        "duration_minutes": row["appointment_duration_minutes"],
        "consultation_fee": format(fee, ".2f") if fee is not None else None,
    }


def _load_doctor_appointment(cursor, appointment_id, doctor_user_id):
    cursor.execute(
        """
        SELECT a.id, a.patient_id, a.doctor_id, a.start_at, a.end_at,
               a.status, a.reason, d.appointment_duration_minutes,
               d.consultation_fee, pu.full_name AS patient_name,
               pu.phone AS patient_phone
        FROM appointments a
        JOIN doctors d ON d.id = a.doctor_id
        JOIN users pu ON pu.id = a.patient_id
        WHERE a.id = %s AND d.user_id = %s
        """,
        (appointment_id, doctor_user_id),
    )
    return cursor.fetchone()


@appointments_bp.get("/doctor/appointments")
@roles_required("doctor")
def list_doctor_appointments():
    filters, errors = _parse_doctor_appointment_filters()
    if errors:
        return api_error(
            400,
            "validation_error",
            "Correct the appointment filters and try again.",
            errors,
        )

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    day_start, day_end = _clinic_day_bounds(filters["date"], clinic_timezone)
    clauses = ["d.user_id = %s", "a.start_at >= %s", "a.start_at < %s"]
    parameters = [g.current_user["id"], day_start, day_end]
    if filters["status"] is not None:
        clauses.append("a.status = %s")
        parameters.append(filters["status"])
    where_clause = " AND ".join(clauses)

    select = """
        SELECT a.id, a.patient_id, a.doctor_id, a.start_at, a.end_at,
               a.status, a.reason, d.appointment_duration_minutes,
               d.consultation_fee, pu.full_name AS patient_name,
               pu.phone AS patient_phone
        FROM appointments a
        JOIN doctors d ON d.id = a.doctor_id
        JOIN users pu ON pu.id = a.patient_id
    """
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                "SELECT COUNT(*) AS total FROM appointments a JOIN doctors d ON d.id = a.doctor_id WHERE {}".format(
                    where_clause
                ),
                parameters,
            )
            total = cursor.fetchone()["total"]
            cursor.execute(
                "{} WHERE {} ORDER BY a.start_at ASC, a.id ASC LIMIT %s OFFSET %s".format(
                    select, where_clause
                ),
                parameters + [PER_PAGE, (filters["page"] - 1) * PER_PAGE],
            )
            appointments = [
                _serialize_doctor_appointment(row, clinic_timezone)
                for row in cursor.fetchall()
            ]
        finally:
            cursor.close()
    finally:
        connection.close()

    pages = (total + PER_PAGE - 1) // PER_PAGE
    return jsonify(
        appointments=appointments,
        date=filters["date"].isoformat(),
        status=filters["status"],
        timezone=current_app.config["CLINIC_TIMEZONE"],
        pagination={
            "page": filters["page"],
            "per_page": PER_PAGE,
            "total": total,
            "pages": pages,
            "has_next": filters["page"] < pages,
        },
    )


@appointments_bp.patch("/doctor/appointments/<int:appointment_id>/status")
@roles_required("doctor")
def update_doctor_appointment_status(appointment_id):
    if not 1 <= appointment_id <= MAX_DATABASE_ID:
        return api_error(404, "not_found", "Appointment not found.")
    data, error_response = json_object()
    if error_response:
        return error_response
    unknown = set(data) - {"status"}
    status = data.get("status")
    errors = {}
    if unknown:
        errors["fields"] = "Unknown fields: {}".format(", ".join(sorted(unknown)))
    if status not in {"completed", "no_show"}:
        errors["status"] = "Status must be completed or no_show."
    if errors:
        return api_error(
            400,
            "validation_error",
            "Provide a valid appointment status.",
            errors,
        )

    connection = get_db_connection()
    try:
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT a.id, a.status, a.start_at, UTC_TIMESTAMP() AS utc_now
                FROM appointments a
                JOIN doctors d ON d.id = a.doctor_id
                WHERE a.id = %s AND d.user_id = %s
                FOR UPDATE
                """,
                (appointment_id, g.current_user["id"]),
            )
            appointment = cursor.fetchone()
            if appointment is None:
                connection.rollback()
                return api_error(404, "not_found", "Appointment not found.")
            if appointment["status"] != "booked":
                connection.rollback()
                return api_error(
                    409,
                    "appointment_status_not_allowed",
                    "Only booked appointments can be completed or marked no-show.",
                )
            if appointment["start_at"] > appointment["utc_now"]:
                connection.rollback()
                return api_error(
                    409,
                    "appointment_status_not_allowed",
                    "The appointment status can be updated only after its start time.",
                )

            cursor.execute(
                """
                UPDATE appointments
                SET status = %s
                WHERE id = %s AND status = 'booked'
                """,
                (status, appointment_id),
            )
            appointment = _load_doctor_appointment(cursor, appointment_id, g.current_user["id"])
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    return jsonify(
        appointment=_serialize_doctor_appointment(appointment, clinic_timezone),
        message="Appointment status updated successfully.",
    )
