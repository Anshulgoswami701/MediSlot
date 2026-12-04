import re
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, current_app, jsonify, request

from app.api.responses import api_error
from app.db import get_db_connection


doctors_bp = Blueprint("doctors", __name__, url_prefix="/api/v1")
PER_PAGE = 12
MAX_PAGE = 100000
MAX_DATABASE_ID = 18446744073709551615
MAX_SEARCH_LENGTH = 100
ALLOWED_SEARCH_PARAMS = {"q", "specialty_id", "date", "page"}
DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DOCTOR_SELECT = """
    SELECT d.id, d.specialty_id, u.full_name, s.name AS specialty_name,
           d.bio, d.consultation_fee, d.appointment_duration_minutes
    FROM doctors d
    JOIN users u ON u.id = d.user_id
    JOIN specialties s ON s.id = d.specialty_id
"""


def _serialize_doctor(doctor):
    fee = doctor["consultation_fee"]
    return {
        "id": doctor["id"],
        "full_name": doctor["full_name"],
        "specialty_id": doctor["specialty_id"],
        "specialty_name": doctor["specialty_name"],
        "bio": doctor["bio"],
        "consultation_fee": format(fee, ".2f") if fee is not None else None,
        "appointment_duration_minutes": doctor["appointment_duration_minutes"],
    }


def _parse_date(value):
    if not isinstance(value, str) or not DATE_PATTERN.fullmatch(value):
        return None
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        return None
    return parsed if parsed.isoformat() == value and parsed < date.max else None


def _parse_search_filters():
    errors = {}
    unknown = set(request.args) - ALLOWED_SEARCH_PARAMS
    if unknown:
        errors["query"] = "Unsupported query parameters: {}".format(
            ", ".join(sorted(unknown))
        )
    for key in request.args:
        if len(request.args.getlist(key)) != 1:
            errors[key] = "Provide this query parameter only once."

    query = request.args.get("q", "").strip()
    if len(query) > MAX_SEARCH_LENGTH:
        errors["q"] = "Search text must be 100 characters or fewer."

    specialty_id = None
    specialty_value = request.args.get("specialty_id")
    if specialty_value is not None:
        if (
            len(specialty_value) > 20
            or not specialty_value.isascii()
            or not specialty_value.isdigit()
        ):
            errors["specialty_id"] = "Select a valid specialty."
        else:
            specialty_id = int(specialty_value)
            if not 1 <= specialty_id <= MAX_DATABASE_ID:
                errors["specialty_id"] = "Select a valid specialty."

    date_value = request.args.get("date")
    selected_date = None
    if date_value is not None:
        selected_date = _parse_date(date_value)
        if selected_date is None:
            errors["date"] = "Enter a date in YYYY-MM-DD format."
        else:
            clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
            if selected_date < datetime.now(clinic_timezone).date():
                errors["date"] = "Select today or a future date."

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
        "q": query,
        "specialty_id": specialty_id,
        "date": selected_date,
        "page": page,
    }, {}


def _like_pattern(value):
    escaped = value.replace("!", "!!").replace("%", "!%").replace("_", "!_")
    return "%{}%".format(escaped)


def _doctor_filters(filters):
    clauses = ["d.is_active = TRUE", "u.is_active = TRUE"]
    parameters = []
    if filters["q"]:
        pattern = _like_pattern(filters["q"])
        clauses.append(
            "(u.full_name LIKE %s ESCAPE '!' OR s.name LIKE %s ESCAPE '!')"
        )
        parameters.extend((pattern, pattern))
    if filters["specialty_id"] is not None:
        clauses.append("d.specialty_id = %s")
        parameters.append(filters["specialty_id"])
    if filters["date"] is not None:
        clauses.extend(
            [
                """
                EXISTS (
                    SELECT 1
                    FROM doctor_availability da
                    WHERE da.doctor_id = d.id
                      AND da.weekday = %s
                      AND da.is_available = TRUE
                )
                """,
                """
                NOT EXISTS (
                    SELECT 1
                    FROM doctor_unavailable_dates ud
                    WHERE ud.doctor_id = d.id
                      AND ud.unavailable_date = %s
                )
                """,
            ]
        )
        parameters.extend((filters["date"].weekday(), filters["date"]))
    return " AND ".join(clauses), parameters


@doctors_bp.get("/specialties")
def list_public_specialties():
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id, name FROM specialties ORDER BY name, id")
            specialties = cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()
    return jsonify(specialties=specialties)


@doctors_bp.get("/doctors")
def search_doctors():
    filters, errors = _parse_search_filters()
    if errors:
        return api_error(
            400,
            "validation_error",
            "Correct the query parameters and try again.",
            errors,
        )

    where_clause, parameters = _doctor_filters(filters)
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT COUNT(*) AS total
                FROM doctors d
                JOIN users u ON u.id = d.user_id
                JOIN specialties s ON s.id = d.specialty_id
                WHERE {}
                """.format(where_clause),
                parameters,
            )
            total = cursor.fetchone()["total"]
            cursor.execute(
                "{} WHERE {} ORDER BY u.full_name, d.id LIMIT %s OFFSET %s".format(
                    DOCTOR_SELECT, where_clause
                ),
                parameters + [PER_PAGE, (filters["page"] - 1) * PER_PAGE],
            )
            doctors = [_serialize_doctor(row) for row in cursor.fetchall()]
        finally:
            cursor.close()
    finally:
        connection.close()

    pages = (total + PER_PAGE - 1) // PER_PAGE
    return jsonify(
        doctors=doctors,
        pagination={
            "page": filters["page"],
            "per_page": PER_PAGE,
            "total": total,
            "pages": pages,
            "has_next": filters["page"] < pages,
        },
    )


@doctors_bp.get("/doctors/<int:doctor_id>")
def get_public_doctor(doctor_id):
    if not 1 <= doctor_id <= MAX_DATABASE_ID:
        return api_error(404, "not_found", "Doctor not found.")
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                "{} WHERE d.id = %s AND d.is_active = TRUE "
                "AND u.is_active = TRUE".format(DOCTOR_SELECT),
                (doctor_id,),
            )
            doctor = cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()
    if doctor is None:
        return api_error(404, "not_found", "Doctor not found.")
    return jsonify(doctor=_serialize_doctor(doctor))


def _as_time(value):
    if isinstance(value, time):
        return value.replace(tzinfo=None)
    if isinstance(value, str):
        return time.fromisoformat(value)
    raise TypeError("MySQL returned an unsupported TIME value.")


def _as_utc(value):
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _calculate_open_slots(
    selected_date,
    weekly_hours,
    appointments,
    duration_minutes,
    clinic_timezone,
    now_utc=None,
):
    if duration_minutes < 1:
        raise ValueError("Appointment duration must be positive.")
    if now_utc is None:
        now_utc = datetime.now(timezone.utc)
    else:
        now_utc = _as_utc(now_utc)

    duration = timedelta(minutes=duration_minutes)
    booked_intervals = [
        (_as_utc(item["start_at"]), _as_utc(item["end_at"]))
        for item in appointments
    ]
    slots = {}
    for window in weekly_hours:
        start_time = _as_time(window["start_time"])
        end_time = _as_time(window["end_time"])
        break_start = (
            _as_time(window["break_start"])
            if window["break_start"] is not None
            else None
        )
        break_end = (
            _as_time(window["break_end"])
            if window["break_end"] is not None
            else None
        )
        candidate = datetime.combine(selected_date, start_time)
        window_end = datetime.combine(selected_date, end_time)
        while candidate + duration <= window_end:
            candidate_end = candidate + duration
            overlaps_break = (
                break_start is not None
                and candidate.time() < break_end
                and candidate_end.time() > break_start
            )
            local_start = candidate.replace(tzinfo=clinic_timezone)
            local_end = candidate_end.replace(tzinfo=clinic_timezone)
            start_utc = local_start.astimezone(timezone.utc)
            end_utc = local_end.astimezone(timezone.utc)
            if (
                not overlaps_break
                and start_utc > now_utc
                and not any(
                    start_utc < booked_end and end_utc > booked_start
                    for booked_start, booked_end in booked_intervals
                )
            ):
                slots[local_start.isoformat(timespec="minutes")] = local_start
            candidate += duration
    return [
        {
            "start_at": slot.isoformat(timespec="minutes"),
            "start_time": slot.strftime("%H:%M"),
        }
        for slot in sorted(slots.values())
    ]


def _availability_error(message):
    return api_error(
        400,
        "validation_error",
        message,
        fields={"date": "Enter a date in YYYY-MM-DD format."},
    )


@doctors_bp.get("/doctors/<int:doctor_id>/availability")
def get_public_doctor_availability(doctor_id):
    if not 1 <= doctor_id <= MAX_DATABASE_ID:
        return api_error(404, "not_found", "Doctor not found.")
    unknown = set(request.args) - {"date"}
    if unknown:
        return api_error(
            400,
            "validation_error",
            "Correct the query parameters and try again.",
            fields={"query": "Only the date query parameter is supported."},
        )
    if len(request.args.getlist("date")) != 1:
        return _availability_error("Provide one valid date query parameter.")
    selected_date = _parse_date(request.args.get("date"))
    if selected_date is None:
        return _availability_error("Enter a date in YYYY-MM-DD format.")

    clinic_timezone = ZoneInfo(current_app.config["CLINIC_TIMEZONE"])
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                "{} WHERE d.id = %s AND d.is_active = TRUE "
                "AND u.is_active = TRUE".format(DOCTOR_SELECT),
                (doctor_id,),
            )
            doctor = cursor.fetchone()
            if doctor is None:
                return api_error(404, "not_found", "Doctor not found.")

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
            cursor.execute(
                """
                SELECT 1
                FROM doctor_unavailable_dates
                WHERE doctor_id = %s AND unavailable_date = %s
                LIMIT 1
                """,
                (doctor_id, selected_date),
            )
            is_unavailable = cursor.fetchone() is not None

            appointments = []
            if weekly_hours and not is_unavailable:
                day_start = datetime.combine(
                    selected_date, time.min, tzinfo=clinic_timezone
                )
                day_end = datetime.combine(
                    selected_date + timedelta(days=1),
                    time.min,
                    tzinfo=clinic_timezone,
                )
                cursor.execute(
                    """
                    SELECT start_at, end_at
                    FROM appointments
                    WHERE doctor_id = %s
                      AND status = 'booked'
                      AND start_at < %s
                      AND end_at > %s
                    """,
                    (
                        doctor_id,
                        day_end.astimezone(timezone.utc).replace(tzinfo=None),
                        day_start.astimezone(timezone.utc).replace(tzinfo=None),
                    ),
                )
                appointments = cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()

    slots = []
    if weekly_hours and not is_unavailable:
        slots = _calculate_open_slots(
            selected_date,
            weekly_hours,
            appointments,
            doctor["appointment_duration_minutes"],
            clinic_timezone,
        )
    return jsonify(
        doctor_id=doctor_id,
        date=selected_date.isoformat(),
        timezone=current_app.config["CLINIC_TIMEZONE"],
        duration_minutes=doctor["appointment_duration_minutes"],
        slots=slots,
    )
