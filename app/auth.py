from functools import wraps

from flask import g, make_response, redirect, request, session, url_for

from app.api.responses import api_error
from app.db import get_db_connection


def _get_user_by_id(user_id):
    connection = get_db_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, full_name, email, role, phone, is_active
                FROM users
                WHERE id = %s
                """,
                (user_id,),
            )
            return cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()


def _load_current_user():
    user_id = session.get("user_id")
    if not isinstance(user_id, int) or user_id < 1:
        return None

    user = _get_user_by_id(user_id)
    if user is None or not user["is_active"]:
        session.clear()
        return None
    return user


def _unauthorized_response():
    if request.path.startswith("/api/"):
        return api_error(401, "unauthorized", "Sign in to access this resource.")
    return redirect(url_for("login_page"))


def _forbidden_response():
    if request.path.startswith("/api/"):
        return api_error(403, "forbidden", "You do not have permission to access this resource.")
    response = make_response(
        "This page isn't available to your account.",
        403,
    )
    response.mimetype = "text/plain"
    return response


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        user = _load_current_user()
        if user is None:
            return _unauthorized_response()
        g.current_user = user
        return view(*args, **kwargs)

    return wrapped


def roles_required(*roles):
    if not roles:
        raise ValueError("At least one role is required.")

    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            user = _load_current_user()
            if user is None:
                return _unauthorized_response()
            if user["role"] not in roles:
                return _forbidden_response()
            g.current_user = user
            return view(*args, **kwargs)

        return wrapped

    return decorator
