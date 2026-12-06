from app import create_app
from app.config import Config


def production_errors():
    errors = []
    if Config.DEBUG:
        errors.append("FLASK_DEBUG must be 0.")
    if not Config.SECRET_KEY or len(Config.SECRET_KEY) < 32:
        errors.append("SECRET_KEY must contain at least 32 characters.")
    if Config.SECRET_KEY and Config.SECRET_KEY.startswith("replace-with-"):
        errors.append("SECRET_KEY must not use the example placeholder.")
    if not Config.SESSION_COOKIE_SECURE:
        errors.append("SESSION_COOKIE_SECURE must be 1 when served over HTTPS.")
    if not Config.MYSQL_DATABASE or not Config.MYSQL_USER:
        errors.append("MySQL database and application-user configuration are required.")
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
