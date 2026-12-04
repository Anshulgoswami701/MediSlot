import re
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

import mysql.connector
from flask import Blueprint, current_app, jsonify
from werkzeug.security import generate_password_hash

from app.api.responses import api_error
from app.api.requests import json_object
from app.auth import roles_required
from app.db import get_db_connection


admin_doctors_bp = Blueprint("admin_doctors", __name__)
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
TIME_PATTERN = re.compile(r"^\d{2}:\d{2}$")
MAX_CONSULTATION_FEE = Decimal("99999999.99")
DOCTOR_FIELDS = {
    "full_name",
    "email",
    "password",
    "phone",
    "specialty_id",
    "bio",
    "consultation_fee",
    "appointment_duration_minutes",
    "is_active",
}


def _validate_doctor(data, partial=False):
    errors = {}
    values = {}
    allowed_fields = (
        DOCTOR_FIELDS - {"password"}
        if partial
        else DOCTOR_FIELDS - {"is_active"}
    )
    unknown = set(data) - allowed_fields
    if unknown:
        errors["fields"] = "Unknown fields: {}".format(", ".join(sorted(unknown)))

    required = set() if partial else {"full_name", "email", "specialty_id", "password"}

    if "full_name" in data or "full_name" in required:
        full_name = data.get("full_name")
        if not isinstance(full_name, str) or not full_name.strip() or len(full_name.strip()) > 120:
            errors["full_name"] = "Enter a name between 1 and 120 characters."
        else:
            values["full_name"] = full_name.strip()

    if "email" in data or "email" in required:
        email = data.get("email")
        if not isinstance(email, str):
            errors["email"] = "Enter a valid email address."
        else:
            email = email.strip().casefold()
            if len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
                errors["email"] = "Enter a valid email address."
            else:
                values["email"] = email

    if not partial:
        password = data.get("password")
        if not isinstance(password, str) or not 12 <= len(password) <= 128:
            errors["password"] = "Password must be between 12 and 128 characters."
        else:
            values["password"] = password

    if "phone" in data:
        phone = data["phone"]
        if phone is not None and (not isinstance(phone, str) or len(phone.strip()) > 32):
            errors["phone"] = "Phone must be 32 characters or fewer."
        else:
            values["phone"] = phone.strip() if phone and phone.strip() else None

    if "specialty_id" in data or "specialty_id" in required:
        specialty_id = data.get("specialty_id")
        if not isinstance(specialty_id, int) or isinstance(specialty_id, bool) or specialty_id < 1:
            errors["specialty_id"] = "Select a valid specialty."
        else:
            values["specialty_id"] = specialty_id

    if "bio" in data:
        bio = data["bio"]
        if bio is not None and (not isinstance(bio, str) or len(bio) > 5000):
            errors["bio"] = "Bio must be 5000 characters or fewer."
        else:
            values["bio"] = bio.strip() or None if isinstance(bio, str) else None

    if "consultation_fee" in data or not partial:
        fee = data.get("consultation_fee")
        if fee is None or fee == "":
            values["consultation_fee"] = None
        elif isinstance(fee, bool):
            errors["consultation_fee"] = "Enter a valid non-negative fee with up to 2 decimals."
        else:
            try:
                fee = Decimal(str(fee))
            except (InvalidOperation, ValueError):
                errors["consultation_fee"] = "Enter a valid non-negative fee with up to 2 decimals."
            else:
                if (
                    not fee.is_finite()
                    or fee < 0
                    or fee > MAX_CONSULTATION_FEE
                    or fee.as_tuple().exponent < -2
                ):
                    errors["consultation_fee"] = (
                        "Enter a valid non-negative fee with up to 2 decimals."
                    )
                else:
                    values["consultation_fee"] = fee

    if "appointment_duration_minutes" in data or not partial:
        duration = data.get("appointment_duration_minutes", 30)
        if (
            not isinstance(duration, int)
            or isinstance(duration, bool)
            or not 5 <= duration <= 240
        ):
            errors["appointment_duration_minutes"] = "Duration must be between 5 and 240 minutes."
        else:
            values["appointment_duration_minutes"] = duration

    if partial and "is_active" in data:
        if not isinstance(data["is_active"], bool):
            errors["is_active"] = "Active status must be true or false."
        else:
            values["is_active"] = data["is_active"]

    return values, errors


def _validate_schedule(data):
    errors = {}
    weekly_hours = data.get("weekly_hours")
    unavailable_dates = data.get("unavailable_dates")
    unknown_fields = set(data) - {"weekly_hours", "unavailable_dates"}
    if unknown_fields:
        errors["fields"] = "Unknown fields: {}".format(", ".join(sorted(unknown_fields)))
    if not isinstance(weekly_hours, list) or len(weekly_hours) > 7:
        errors["weekly_hours"] = "Provide at most one working window for each weekday."
        weekly_hours = []
    if not isinstance(unavailable_dates, list) or len(unavailable_dates) > 366:
        errors["unavailable_dates"] = "Provide up to 366 unavailable dates."
        unavailable_dates = []

    validated_hours = []
    intervals_by_weekday = {}
    for index, window in enumerate(weekly_hours):
        key = "weekly_hours.{}".format(index)
        if not isinstance(window, dict):
            errors[key] = "Each availability window must be an object."
            continue
        unknown_window_fields = set(window) - {
            "weekday",
            "start_time",
            "end_time",
            "break_start",
            "break_end",
        }
        if unknown_window_fields:
            errors[key] = "Availability window contains unsupported fields."
            continue

        weekday = window.get("weekday")
        if not isinstance(weekday, int) or isinstance(weekday, bool) or not 0 <= weekday <= 6:
            errors[key] = "Weekday must be an integer from 0 (Monday) to 6 (Sunday)."
            continue

        start_time = _parse_time(window.get("start_time"))
        end_time = _parse_time(window.get("end_time"))
        break_start = _parse_time(window.get("break_start"), optional=True)
        break_end = _parse_time(window.get("break_end"), optional=True)
        if (
            window.get("break_start") not in (None, "")
            and break_start is None
        ) or (
            window.get("break_end") not in (None, "")
            and break_end is None
        ):
            errors[key] = "Enter break times in HH:MM format."
            continue
        if start_time is None or end_time is None or start_time >= end_time:
            errors[key] = "Enter a valid start and end time; start must be before end."
            continue
        if (break_start is None) != (break_end is None):
            errors[key] = "Provide both break start and break end, or leave both empty."
            continue
        if break_start is not None and not (
            start_time <= break_start < break_end <= end_time
        ):
            errors[key] = "Break times must fall inside the working window."
            continue

        validated_hours.append(
            {
                "weekday": weekday,
                "start_time": start_time,
                "end_time": end_time,
                "break_start": break_start,
                "break_end": break_end,
            }
        )
        intervals_by_weekday.setdefault(weekday, []).append((start_time, end_time))

    for weekday, intervals in intervals_by_weekday.items():
        intervals.sort()
        if len(intervals) > 1:
            errors["weekly_hours"] = (
                "Provide only one working window per weekday for now."
            )
        if any(current[0] < previous[1] for previous, current in zip(intervals, intervals[1:])):
            errors["weekly_hours"] = (
                "Working windows must not overlap on weekday {}.".format(weekday)
            )

    validated_dates = []
    seen_dates = set()
    for index, unavailable in enumerate(unavailable_dates):
        key = "unavailable_dates.{}".format(index)
        if not isinstance(unavailable, dict):
            errors[key] = "Each unavailable date must be an object."
            continue
        if set(unavailable) - {"date", "reason"}:
            errors[key] = "Unavailable date contains unsupported fields."
            continue
        date_value = unavailable.get("date")
        if not isinstance(date_value, str):
            errors[key] = "Enter an unavailable date in YYYY-MM-DD format."
            continue
        try:
            unavailable_date = date.fromisoformat(date_value)
        except ValueError:
            errors[key] = "Enter an unavailable date in YYYY-MM-DD format."
            continue
        if unavailable_date.isoformat() != date_value:
            errors[key] = "Enter an unavailable date in YYYY-MM-DD format."
            continue
        if unavailable_date in seen_dates:
            errors[key] = "Unavailable dates must not be duplicated."
            continue

        reason = unavailable.get("reason")
        if reason is not None and (not isinstance(reason, str) or len(reason) > 255):
            errors[key] = "Reason must be 255 characters or fewer."
            continue
        seen_dates.add(unavailable_date)
        validated_dates.append(
            {"date": unavailable_date, "reason": reason.strip() or None if reason else None}
        )

    return validated_hours, validated_dates, errors


def _parse_time(value, optional=False):
    if optional and value in (None, ""):
        return None
    if not isinstance(value, str) or not TIME_PATTERN.fullmatch(value):
        return None
    try:
        return datetime.strptime(value, "%H:%M").time()
    except ValueError:
        return None


def _doctor_query():
    return """
        SELECT d.id, d.user_id, u.full_name, u.email, u.phone,
               d.specialty_id, s.name AS specialty_name, d.bio,
               d.consultation_fee, d.appointment_duration_minutes,
               d.is_active AS doctor_active, u.is_active AS user_active
        FROM doctors d
        JOIN users u ON u.id = d.user_id
        JOIN specialties s ON s.id = d.specialty_id
    """


def _serialize_doctor(doctor):
    fee = doctor["consultation_fee"]
    return {
        "id": doctor["id"],
        "user_id": doctor["user_id"],
        "full_name": doctor["full_name"],
        "email": doctor["email"],
        "phone": doctor["phone"],
        "specialty_id": doctor["specialty_id"],
        "specialty_name": doctor["specialty_name"],
        "bio": doctor["bio"],
        "consultation_fee": format(fee, ".2f") if fee is not None else None,
        "appointment_duration_minutes": doctor["appointment_duration_minutes"],
        "is_active": bool(doctor["doctor_active"] and doctor["user_active"]),
    }


def _load_doctor(cursor, doctor_id):
    cursor.execute(_doctor_query() + " WHERE d.id = %s", (doctor_id,))
    return cursor.fetchone()


def _duplicate_email_response():
    return api_error(
        409,
        "email_already_registered",
        "An account with this email already exists.",
        fields={"email": "Use a different email address."},
    )


@admin_doctors_bp.get("/specialties")
@roles_required("admin")
def list_specialties():
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id, name FROM specialties ORDER BY name")
            specialties = cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()
    return jsonify(specialties=specialties)


@admin_doctors_bp.get("/doctors")
@roles_required("admin")
def list_doctors():
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(_doctor_query() + " ORDER BY u.full_name, d.id")
            doctors = [_serialize_doctor(row) for row in cursor.fetchall()]
        finally:
            cursor.close()
    finally:
        connection.close()
    return jsonify(doctors=doctors)


@admin_doctors_bp.post("/doctors")
@roles_required("admin")
def create_doctor():
    data, error_response = json_object()
    if error_response:
        return error_response
    values, errors = _validate_doctor(data)
    if errors:
        return api_error(400, "validation_error", "Correct the doctor details and try again.", errors)

    connection = get_db_connection()
    try:
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id FROM specialties WHERE id = %s", (values["specialty_id"],))
            if cursor.fetchone() is None:
                connection.rollback()
                return api_error(400, "invalid_specialty", "Select an existing specialty.")

            cursor.execute(
                """
                INSERT INTO users (full_name, email, password_hash, role, phone)
                VALUES (%s, %s, %s, 'doctor', %s)
                """,
                (
                    values["full_name"],
                    values["email"],
                    generate_password_hash(values["password"]),
                    values.get("phone"),
                ),
            )
            user_id = cursor.lastrowid
            cursor.execute(
                """
                INSERT INTO doctors (
                    user_id, specialty_id, bio, consultation_fee,
                    appointment_duration_minutes
                )
                VALUES (%s, %s, %s, %s, %s)
                """,
                (
                    user_id,
                    values["specialty_id"],
                    values.get("bio"),
                    values.get("consultation_fee"),
                    values["appointment_duration_minutes"],
                ),
            )
            doctor = _load_doctor(cursor, cursor.lastrowid)
            connection.commit()
        except mysql.connector.IntegrityError as error:
            connection.rollback()
            if error.errno == 1062:
                return _duplicate_email_response()
            raise
        finally:
            cursor.close()
    finally:
        connection.close()

    return jsonify(doctor=_serialize_doctor(doctor)), 201


@admin_doctors_bp.get("/doctors/<int:doctor_id>")
@roles_required("admin")
def get_doctor(doctor_id):
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            doctor = _load_doctor(cursor, doctor_id)
        finally:
            cursor.close()
    finally:
        connection.close()
    if doctor is None:
        return api_error(404, "not_found", "Doctor not found.")
    return jsonify(doctor=_serialize_doctor(doctor))


@admin_doctors_bp.patch("/doctors/<int:doctor_id>")
@roles_required("admin")
def update_doctor(doctor_id):
    data, error_response = json_object()
    if error_response:
        return error_response
    if not data:
        return api_error(400, "validation_error", "Provide at least one field to update.")
    values, errors = _validate_doctor(data, partial=True)
    if errors:
        return api_error(400, "validation_error", "Correct the doctor details and try again.", errors)

    user_columns = {"full_name": "full_name", "email": "email", "phone": "phone"}
    doctor_columns = {
        "specialty_id": "specialty_id",
        "bio": "bio",
        "consultation_fee": "consultation_fee",
        "appointment_duration_minutes": "appointment_duration_minutes",
    }
    user_updates = [(user_columns[key], values[key]) for key in user_columns if key in values]
    doctor_updates = [
        (doctor_columns[key], values[key]) for key in doctor_columns if key in values
    ]

    connection = get_db_connection()
    try:
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        try:
            current = _load_doctor(cursor, doctor_id)
            if current is None:
                connection.rollback()
                return api_error(404, "not_found", "Doctor not found.")
            if "specialty_id" in values:
                cursor.execute(
                    "SELECT id FROM specialties WHERE id = %s",
                    (values["specialty_id"],),
                )
                if cursor.fetchone() is None:
                    connection.rollback()
                    return api_error(400, "invalid_specialty", "Select an existing specialty.")

            if user_updates:
                assignments = ", ".join("{} = %s".format(column) for column, _ in user_updates)
                parameters = [value for _, value in user_updates] + [current["user_id"]]
                cursor.execute(
                    "UPDATE users SET {} WHERE id = %s".format(assignments),
                    parameters,
                )
            if doctor_updates:
                assignments = ", ".join("{} = %s".format(column) for column, _ in doctor_updates)
                parameters = [value for _, value in doctor_updates] + [doctor_id]
                cursor.execute(
                    "UPDATE doctors SET {} WHERE id = %s".format(assignments),
                    parameters,
                )
            if "is_active" in values:
                cursor.execute(
                    "UPDATE users SET is_active = %s WHERE id = %s",
                    (values["is_active"], current["user_id"]),
                )
                cursor.execute(
                    "UPDATE doctors SET is_active = %s WHERE id = %s",
                    (values["is_active"], doctor_id),
                )

            doctor = _load_doctor(cursor, doctor_id)
            connection.commit()
        except mysql.connector.IntegrityError as error:
            connection.rollback()
            if error.errno == 1062:
                return _duplicate_email_response()
            raise
        finally:
            cursor.close()
    finally:
        connection.close()
    return jsonify(doctor=_serialize_doctor(doctor))


@admin_doctors_bp.get("/doctors/<int:doctor_id>/availability")
@roles_required("admin")
def get_doctor_availability(doctor_id):
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id FROM doctors WHERE id = %s", (doctor_id,))
            if cursor.fetchone() is None:
                return api_error(404, "not_found", "Doctor not found.")
            cursor.execute(
                """
                SELECT weekday, start_time, end_time, break_start, break_end, is_available
                FROM doctor_availability
                WHERE doctor_id = %s
                ORDER BY weekday, start_time
                """,
                (doctor_id,),
            )
            weekly_hours = [
                {
                    "weekday": row["weekday"],
                    "start_time": _format_time(row["start_time"]),
                    "end_time": _format_time(row["end_time"]),
                    "break_start": _format_time(row["break_start"])
                    if row["break_start"] is not None
                    else None,
                    "break_end": _format_time(row["break_end"])
                    if row["break_end"] is not None
                    else None,
                    "is_available": bool(row["is_available"]),
                }
                for row in cursor.fetchall()
            ]
            cursor.execute(
                """
                SELECT unavailable_date, reason
                FROM doctor_unavailable_dates
                WHERE doctor_id = %s
                ORDER BY unavailable_date
                """,
                (doctor_id,),
            )
            unavailable_dates = [
                {"date": row["unavailable_date"].isoformat(), "reason": row["reason"]}
                for row in cursor.fetchall()
            ]
        finally:
            cursor.close()
    finally:
        connection.close()
    return jsonify(doctor_id=doctor_id, weekly_hours=weekly_hours, unavailable_dates=unavailable_dates)


def _appointments_fit_schedule(cursor, doctor_id, weekly_hours, unavailable_dates):
    timezone_name = current_app.config["CLINIC_TIMEZONE"]
    clinic_timezone = ZoneInfo(timezone_name)
    unavailable = {item["date"].isoformat() for item in unavailable_dates}
    windows_by_weekday = {}
    for window in weekly_hours:
        windows_by_weekday.setdefault(window["weekday"], []).append(window)

    cursor.execute(
        """
        SELECT start_at, end_at
        FROM appointments
        WHERE doctor_id = %s
          AND status = 'booked'
          AND start_at >= UTC_TIMESTAMP()
        FOR UPDATE
        """,
        (doctor_id,),
    )
    for appointment in cursor.fetchall():
        start_at = appointment["start_at"].replace(tzinfo=timezone.utc).astimezone(clinic_timezone)
        end_at = appointment["end_at"].replace(tzinfo=timezone.utc).astimezone(clinic_timezone)
        local_date = start_at.date().isoformat()
        if start_at.date() != end_at.date() or local_date in unavailable:
            return False
        windows = windows_by_weekday.get(start_at.weekday(), [])
        fits_window = any(
            window["start_time"] <= start_at.time().replace(tzinfo=None)
            and end_at.time().replace(tzinfo=None) <= window["end_time"]
            and not (
                window["break_start"] is not None
                and start_at.time().replace(tzinfo=None) < window["break_end"]
                and end_at.time().replace(tzinfo=None) > window["break_start"]
            )
            for window in windows
        )
        if not fits_window:
            return False
    return True


@admin_doctors_bp.put("/doctors/<int:doctor_id>/availability")
@roles_required("admin")
def replace_doctor_availability(doctor_id):
    data, error_response = json_object()
    if error_response:
        return error_response
    weekly_hours, unavailable_dates, errors = _validate_schedule(data)
    if errors:
        return api_error(400, "validation_error", "Correct the availability details and try again.", errors)

    connection = get_db_connection()
    try:
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id FROM doctors WHERE id = %s FOR UPDATE", (doctor_id,))
            if cursor.fetchone() is None:
                connection.rollback()
                return api_error(404, "not_found", "Doctor not found.")
            if not _appointments_fit_schedule(cursor, doctor_id, weekly_hours, unavailable_dates):
                connection.rollback()
                return api_error(
                    409,
                    "schedule_conflicts_with_bookings",
                    "The new schedule conflicts with existing upcoming appointments.",
                )

            cursor.execute("DELETE FROM doctor_availability WHERE doctor_id = %s", (doctor_id,))
            cursor.execute(
                "DELETE FROM doctor_unavailable_dates WHERE doctor_id = %s",
                (doctor_id,),
            )
            if weekly_hours:
                cursor.executemany(
                    """
                    INSERT INTO doctor_availability (
                        doctor_id, weekday, start_time, end_time, break_start, break_end
                    )
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    [
                        (
                            doctor_id,
                            item["weekday"],
                            item["start_time"],
                            item["end_time"],
                            item["break_start"],
                            item["break_end"],
                        )
                        for item in weekly_hours
                    ],
                )
            if unavailable_dates:
                cursor.executemany(
                    """
                    INSERT INTO doctor_unavailable_dates (doctor_id, unavailable_date, reason)
                    VALUES (%s, %s, %s)
                    """,
                    [
                        (doctor_id, item["date"], item["reason"])
                        for item in unavailable_dates
                    ],
                )
            connection.commit()
        except mysql.connector.IntegrityError as error:
            connection.rollback()
            if error.errno == 1062:
                return api_error(409, "duplicate_schedule_entry", "The schedule contains a duplicate entry.")
            raise
        finally:
            cursor.close()
    finally:
        connection.close()
    return jsonify(
        doctor_id=doctor_id,
        weekly_hours=len(weekly_hours),
        unavailable_dates=len(unavailable_dates),
    )


def _parse_time(value, optional=False):
    if optional and value in (None, ""):
        return None
    if not isinstance(value, str) or not TIME_PATTERN.fullmatch(value):
        return None
    try:
        return datetime.strptime(value, "%H:%M").time()
    except ValueError:
        return None


def _format_time(value):
    if isinstance(value, time):
        return value.strftime("%H:%M")
    if isinstance(value, timedelta):
        total_minutes = int(value.total_seconds() // 60)
        return "{:02d}:{:02d}".format(total_minutes // 60, total_minutes % 60)
    raise TypeError("MySQL returned an unsupported TIME value.")
