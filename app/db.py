import mysql.connector
from flask import current_app


def get_db_connection():
    settings = {
        "host": current_app.config["MYSQL_HOST"],
        "port": current_app.config["MYSQL_PORT"],
        "database": current_app.config["MYSQL_DATABASE"],
        "user": current_app.config["MYSQL_USER"],
        "password": current_app.config["MYSQL_PASSWORD"],
    }
    missing = [key for key, value in settings.items() if value is None or value == ""]
    if missing:
        names = ", ".join(f"MYSQL_{name.upper()}" for name in missing)
        raise RuntimeError(f"Missing required MySQL configuration: {names}")

    return mysql.connector.connect(
        **settings,
        connection_timeout=current_app.config["MYSQL_CONNECTION_TIMEOUT"],
        charset="utf8mb4",
    )
