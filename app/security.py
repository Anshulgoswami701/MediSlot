import hmac
import secrets
import time

from flask import current_app, request, session

from app.api.responses import api_error


_AUTH_RATE_LIMIT_PATHS = {
    "/api/v1/auth/login",
    "/api/v1/auth/register",
    "/api/v1/auth/password-reset",
    "/api/v1/auth/password-reset/confirm",
}
_auth_attempt_windows = {}


def reset_auth_rate_limits():
    _auth_attempt_windows.clear()


def get_csrf_token():
    token = session.get("_csrf_token")
    if token is None:
        token = secrets.token_urlsafe(32)
        session["_csrf_token"] = token
    return token


def protect_api_mutations():
    if (
        request.path in _AUTH_RATE_LIMIT_PATHS
        and request.method == "POST"
    ):
        limit = max(1, int(current_app.config["AUTH_RATE_LIMIT_REQUESTS"]))
        window_seconds = max(
            1,
            int(current_app.config["AUTH_RATE_LIMIT_WINDOW_SECONDS"]),
        )
        key = (request.remote_addr or "unknown", request.path)
        now = time.monotonic()
        for tracked_key, timestamps in list(_auth_attempt_windows.items()):
            timestamps[:] = [
                timestamp
                for timestamp in timestamps
                if now - timestamp < window_seconds
            ]
            if not timestamps:
                del _auth_attempt_windows[tracked_key]
        window = _auth_attempt_windows.setdefault(key, [])
        window[:] = [
            timestamp
            for timestamp in window
            if now - timestamp < window_seconds
        ]
        if len(window) >= limit:
            response = api_error(
                429,
                "too_many_requests",
                "Too many authentication attempts. Try again later.",
            )
            response[0].headers["Retry-After"] = str(window_seconds)
            return response
        window.append(now)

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
