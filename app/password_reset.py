import hashlib
import hmac

from flask import current_app
from itsdangerous import BadSignature, URLSafeTimedSerializer


RESET_TOKEN_MAX_AGE = 3600


def _serializer():
    return URLSafeTimedSerializer(
        current_app.config["SECRET_KEY"],
        salt="medislot-password-reset-v1",
    )


def _password_fingerprint(password_hash):
    secret = current_app.config["SECRET_KEY"].encode("utf-8")
    return hmac.new(secret, password_hash.encode("utf-8"), hashlib.sha256).hexdigest()


def create_reset_token(user_id, password_hash):
    return _serializer().dumps(
        {
            "user_id": user_id,
            "password_fingerprint": _password_fingerprint(password_hash),
        }
    )


def read_reset_token(token):
    try:
        payload = _serializer().loads(token, max_age=RESET_TOKEN_MAX_AGE)
    except BadSignature:
        return None

    if (
        not isinstance(payload, dict)
        or not isinstance(payload.get("user_id"), int)
        or isinstance(payload.get("user_id"), bool)
        or payload["user_id"] < 1
        or not isinstance(payload.get("password_fingerprint"), str)
    ):
        return None
    return payload


def reset_token_matches_password(payload, password_hash):
    expected = _password_fingerprint(password_hash)
    return hmac.compare_digest(payload["password_fingerprint"], expected)
