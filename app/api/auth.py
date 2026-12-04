import re

import mysql.connector
from flask import Blueprint, g, jsonify, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from app.api.responses import api_error
from app.auth import login_required
from app.db import get_db_connection
from app.security import get_csrf_token


auth_bp = Blueprint("auth", __name__)
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PASSWORD_MIN_LENGTH = 12
PASSWORD_MAX_LENGTH = 128


def _request_data():
    if not request.is_json:
        return None, api_error(400, "invalid_json", "Send the request body as JSON.")
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, api_error(400, "invalid_json", "The JSON body must be an object.")
    return data, None


def _validate_registration(data):
    errors = {}
    full_name = data.get("full_name")
    email = data.get("email")
    password = data.get("password")
    phone = data.get("phone")

    if not isinstance(full_name, str) or not full_name.strip() or len(full_name.strip()) > 120:
        errors["full_name"] = "Enter a name between 1 and 120 characters."

    if not isinstance(email, str):
        errors["email"] = "Enter a valid email address."
        normalized_email = ""
    else:
        normalized_email = email.strip().casefold()
        if len(normalized_email) > 254 or not EMAIL_PATTERN.fullmatch(normalized_email):
            errors["email"] = "Enter a valid email address."

    if not isinstance(password, str) or not PASSWORD_MIN_LENGTH <= len(password) <= PASSWORD_MAX_LENGTH:
        errors["password"] = (
            f"Password must be between {PASSWORD_MIN_LENGTH} and "
            f"{PASSWORD_MAX_LENGTH} characters."
        )

    if phone is not None and (not isinstance(phone, str) or len(phone.strip()) > 32):
        errors["phone"] = "Phone must be 32 characters or fewer."

    if errors:
        return None, errors

    return {
        "full_name": full_name.strip(),
        "email": normalized_email,
        "password": password,
        "phone": phone.strip() if phone and phone.strip() else None,
    }, {}


def _safe_user(user):
    return {
        "id": user["id"],
        "full_name": user["full_name"],
        "email": user["email"],
        "role": user["role"],
        "phone": user["phone"],
    }


@auth_bp.get("/csrf")
def csrf_token():
    response = jsonify(csrf_token=get_csrf_token())
    response.headers["Cache-Control"] = "no-store"
    return response


@auth_bp.post("/register")
def register():
    data, error_response = _request_data()
    if error_response:
        return error_response

    registration, errors = _validate_registration(data)
    if errors:
        return api_error(
            400,
            "validation_error",
            "Correct the highlighted fields and try again.",
            fields=errors,
        )

    connection = get_db_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO users (full_name, email, password_hash, role, phone)
                VALUES (%s, %s, %s, 'patient', %s)
                """,
                (
                    registration["full_name"],
                    registration["email"],
                    generate_password_hash(registration["password"]),
                    registration["phone"],
                ),
            )
            user_id = cursor.lastrowid
            connection.commit()
        except mysql.connector.IntegrityError as error:
            connection.rollback()
            if error.errno == 1062:
                return api_error(
                    409,
                    "email_already_registered",
                    "An account with this email already exists.",
                    fields={"email": "Use a different email address or sign in."},
                )
            raise
        finally:
            cursor.close()
    finally:
        connection.close()

    return jsonify(
        user={
            "id": user_id,
            "full_name": registration["full_name"],
            "email": registration["email"],
            "role": "patient",
            "phone": registration["phone"],
        }
    ), 201


@auth_bp.post("/login")
def login():
    data, error_response = _request_data()
    if error_response:
        return error_response

    email = data.get("email")
    password = data.get("password")
    if (
        not isinstance(email, str)
        or len(email) > 254
        or not isinstance(password, str)
        or len(password) > PASSWORD_MAX_LENGTH
    ):
        return api_error(
            400,
            "validation_error",
            "Email must be valid and password must not exceed 128 characters.",
        )

    normalized_email = email.strip().casefold()
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, full_name, email, password_hash, role, phone, is_active
                FROM users
                WHERE email = %s
                """,
                (normalized_email,),
            )
            user = cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()

    if (
        user is None
        or not user["is_active"]
        or not check_password_hash(user["password_hash"], password)
    ):
        return api_error(401, "invalid_credentials", "Email or password is incorrect.")

    session.clear()
    session["user_id"] = user["id"]
    session.permanent = True
    csrf_token_value = get_csrf_token()
    dashboard_endpoint = f"{user['role']}_dashboard"

    return jsonify(
        user=_safe_user(user),
        csrf_token=csrf_token_value,
        redirect_url=url_for(dashboard_endpoint),
    )


@auth_bp.post("/logout")
@login_required
def logout():
    session.clear()
    return jsonify(message="Signed out successfully.")


@auth_bp.get("/me")
@login_required
def current_user():
    return jsonify(user=_safe_user(g.current_user))
