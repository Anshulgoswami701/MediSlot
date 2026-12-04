import hmac
import secrets

from flask import request, session

from app.api.responses import api_error


def get_csrf_token():
    token = session.get("_csrf_token")
    if token is None:
        token = secrets.token_urlsafe(32)
        session["_csrf_token"] = token
    return token


def protect_api_mutations():
    if (
        not request.path.startswith("/api/")
        or request.method not in {"POST", "PUT", "PATCH", "DELETE"}
        or request.url_rule is None
    ):
        return None

    expected = session.get("_csrf_token")
    provided = request.headers.get("X-CSRF-Token", "")
    if not expected or not hmac.compare_digest(expected, provided):
        return api_error(400, "csrf_failed", "A valid CSRF token is required.")
    return None
