from urllib.parse import urlparse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app import create_app
from app.config import Config


PLACEHOLDER_MARKERS = ("replace-with-", "replace-", "example", "changeme")


def _is_placeholder(value):
    if not value:
        return True
    normalized = str(value).strip().casefold()
    return any(marker in normalized for marker in PLACEHOLDER_MARKERS)


def production_errors():
    errors = []
    if Config.DEBUG:
        errors.append("FLASK_DEBUG must be 0.")
    if not Config.SECRET_KEY or len(Config.SECRET_KEY) < 32:
        errors.append("SECRET_KEY must contain at least 32 characters.")
    if Config.SECRET_KEY and _is_placeholder(Config.SECRET_KEY):
        errors.append("SECRET_KEY must not use the example placeholder.")
    if not Config.SESSION_COOKIE_SECURE:
        errors.append("SESSION_COOKIE_SECURE must be 1 when served over HTTPS.")
    if not Config.MYSQL_DATABASE or not Config.MYSQL_USER or not Config.MYSQL_PASSWORD:
        errors.append("MySQL database and application-user configuration are required.")
    if _is_placeholder(Config.MYSQL_PASSWORD):
        errors.append("MYSQL_PASSWORD must be replaced with a private password.")
    if Config.MYSQL_USER and Config.MYSQL_USER.strip().casefold() == "root":
        errors.append("MYSQL_USER must not be root in production.")
    if Config.MYSQL_PORT < 1 or Config.MYSQL_PORT > 65535:
        errors.append("MYSQL_PORT must be between 1 and 65535.")
    if Config.MYSQL_CONNECTION_TIMEOUT < 1:
        errors.append("MYSQL_CONNECTION_TIMEOUT must be at least 1 second.")
    if Config.AUTH_RATE_LIMIT_REQUESTS < 1:
        errors.append("AUTH_RATE_LIMIT_REQUESTS must be at least 1.")
    if Config.AUTH_RATE_LIMIT_WINDOW_SECONDS < 1:
        errors.append("AUTH_RATE_LIMIT_WINDOW_SECONDS must be at least 1 second.")
    try:
        ZoneInfo(Config.CLINIC_TIMEZONE)
    except (ZoneInfoNotFoundError, TypeError):
        errors.append("CLINIC_TIMEZONE must be a valid IANA timezone.")
    if not Config.EMAIL_ENABLED:
        errors.append("EMAIL_ENABLED must be 1 to support password reset emails.")
    if Config.EMAIL_ENABLED:
        if not Config.SMTP_HOST or _is_placeholder(Config.SMTP_HOST):
            errors.append("SMTP_HOST is required when EMAIL_ENABLED=1.")
        if Config.SMTP_PORT < 1 or Config.SMTP_PORT > 65535:
            errors.append("SMTP_PORT must be between 1 and 65535.")
        if not Config.SMTP_FROM or _is_placeholder(Config.SMTP_FROM):
            errors.append("SMTP_FROM is required when EMAIL_ENABLED=1.")
        try:
            public_url = urlparse(Config.PUBLIC_BASE_URL)
            if (
                public_url.scheme != "https"
                or not public_url.netloc
                or public_url.username
                or public_url.password
                or public_url.query
                or public_url.fragment
                or _is_placeholder(Config.PUBLIC_BASE_URL)
            ):
                raise ValueError
        except ValueError:
            errors.append(
                "PUBLIC_BASE_URL must be the real HTTPS site URL without credentials, query, or fragment."
            )
    return errors


def main():
    errors = production_errors()
    if errors:
        print("MediSlot production preflight failed:")
        for error in errors:
            print("- " + error)
        raise SystemExit(1)

    app = create_app()
    print("MediSlot production preflight passed.")
    print("App: {}".format(app.import_name))


if __name__ == "__main__":
    main()
