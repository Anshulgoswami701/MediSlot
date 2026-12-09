import re

import mysql.connector
from flask import Blueprint, current_app, g, jsonify, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from app.api.responses import api_error
from app.auth import login_required
from app.db import get_db_connection
from app.api.requests import json_object
from app.notifications import send_password_reset_email
from app.password_policy import (
    LOGIN_PASSWORD_MAX_LENGTH,
    PASSWORD_REQUIREMENT,
    is_valid_password,
)
from app.password_reset import (
    create_reset_token,
    read_reset_token,
    reset_token_matches_password,
)
from app.security import get_csrf_token


auth_bp = Blueprint("auth", __name__)
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
RESET_LINK_MESSAGE = (
    "If an active account uses that email, a password reset link will be sent."
)
INVALID_RESET_MESSAGE = "This reset link is invalid or expired. Request a new one."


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

    if not is_valid_password(password):
        errors["password"] = PASSWORD_REQUIREMENT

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
    data, error_response = json_object()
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
    data, error_response = json_object()
    if error_response:
        return error_response

    email = data.get("email")
    password = data.get("password")
    if (
        not isinstance(email, str)
        or len(email) > 254
        or not isinstance(password, str)
        or len(password) > LOGIN_PASSWORD_MAX_LENGTH
    ):
        return api_error(
            400,
            "validation_error",
            "Email must be valid and password must not exceed "
            f"{LOGIN_PASSWORD_MAX_LENGTH} characters.",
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


@auth_bp.post("/password-reset")
def request_password_reset():
    data, error_response = json_object()
    if error_response:
        return error_response

    email = data.get("email")
    if not isinstance(email, str):
        return api_error(400, "validation_error", "Enter a valid email address.")
    normalized_email = email.strip().casefold()
    if len(normalized_email) > 254 or not EMAIL_PATTERN.fullmatch(normalized_email):
        return api_error(400, "validation_error", "Enter a valid email address.")

    if not current_app.config["EMAIL_ENABLED"]:
        response, status_code = api_error(
            503,
            "password_reset_unavailable",
            "Password reset email is not configured. Contact the clinic for help.",
        )
        response.headers["Cache-Control"] = "no-store"
        return response, status_code

    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, email, password_hash
                FROM users
                WHERE email = %s AND is_active = TRUE
                """,
                (normalized_email,),
            )
            user = cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()

    if user is not None:
        token = create_reset_token(user["id"], user["password_hash"])
        reset_url = "{}{}".format(
            current_app.config["PUBLIC_BASE_URL"].rstrip("/"),
            url_for("reset_password_page", token=token),
        )
        send_password_reset_email(user["email"], reset_url)

    response = jsonify(message=RESET_LINK_MESSAGE)
    response.headers["Cache-Control"] = "no-store"
    return response


@auth_bp.get("/password-reset/validate")
def validate_password_reset():
    token_values = request.args.getlist("token")
    token = token_values[0] if len(token_values) == 1 else None
    valid = (
        set(request.args) == {"token"}
        and isinstance(token, str)
        and len(token) <= 2048
        and read_reset_token(token) is not None
    )
    response = jsonify(valid=valid)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@auth_bp.post("/password-reset/confirm")
def confirm_password_reset():
    data, error_response = json_object()
    if error_response:
        return error_response

    token = data.get("token")
    password = data.get("password")
    if not isinstance(token, str) or len(token) > 2048:
        return api_error(400, "invalid_reset_link", INVALID_RESET_MESSAGE)
    if not is_valid_password(password):
        return api_error(
            400,
            "validation_error",
            "Choose a stronger password.",
            fields={"password": PASSWORD_REQUIREMENT},
        )

    payload = read_reset_token(token)
    if payload is None:
        return api_error(400, "invalid_reset_link", INVALID_RESET_MESSAGE)

    connection = get_db_connection()
    try:
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, password_hash
                FROM users
                WHERE id = %s AND is_active = TRUE
                FOR UPDATE
                """,
                (payload["user_id"],),
            )
            user = cursor.fetchone()
            if user is None or not reset_token_matches_password(
                payload,
                user["password_hash"],
            ):
                connection.rollback()
                return api_error(400, "invalid_reset_link", INVALID_RESET_MESSAGE)

            cursor.execute(
                "UPDATE users SET password_hash = %s WHERE id = %s",
                (generate_password_hash(password), user["id"]),
            )
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()

    session.clear()
    response = jsonify(message="Password updated. You can now sign in.")
    response.headers["Cache-Control"] = "no-store"
    return response


@auth_bp.post("/logout")
@login_required
def logout():
    session.clear()
    return jsonify(message="Signed out successfully.")


@auth_bp.get("/me")
@login_required
def current_user():
    return jsonify(user=_safe_user(g.current_user))
