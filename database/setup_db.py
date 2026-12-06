import argparse
import re
from pathlib import Path

import mysql.connector
from werkzeug.security import generate_password_hash

from app.config import Config
from app.password_policy import generate_password

ROOT = Path(__file__).resolve().parents[1]
DATABASE_DIR = ROOT / "database"


def _validate_database_name(database_name):
    if not re.fullmatch(r"[A-Za-z0-9_]+", database_name):
        raise ValueError("MYSQL_DATABASE must contain only letters, numbers, and underscores.")
    return database_name


def _execute_sql_file(cursor, sql_path, replacements=None):
    sql = sql_path.read_text(encoding="utf-8")
    for placeholder, value in (replacements or {}).items():
        sql = sql.replace(placeholder, value)
    statements = [
        statement.strip()
        for statement in sql.split(";")
        if statement.strip()
    ]
    for statement in statements:
        cursor.execute(statement)


def setup_database(include_seed=True):
    database_name = _validate_database_name(Config.MYSQL_DATABASE)
    demo_password = generate_password() if include_seed else None
    connection = mysql.connector.connect(
        host=Config.MYSQL_HOST,
        port=Config.MYSQL_PORT,
        user=Config.MYSQL_USER,
        password=Config.MYSQL_PASSWORD,
        connection_timeout=Config.MYSQL_CONNECTION_TIMEOUT,
        charset="utf8mb4",
    )
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS `{database_name}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
            cursor.execute(f"USE `{database_name}`")
            _execute_sql_file(cursor, DATABASE_DIR / "schema.sql")
            if include_seed:
                password_hash = generate_password_hash(demo_password)
                _execute_sql_file(
                    cursor,
                    DATABASE_DIR / "seed.sql",
                    {"{{DEMO_PASSWORD_HASH}}": password_hash},
                )
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    return demo_password


def main():
    parser = argparse.ArgumentParser(
        description="Create the MediSlot MySQL schema and optionally load local demo data."
    )
    parser.add_argument(
        "--schema-only",
        action="store_true",
        help="Create the schema without loading development sample data.",
    )
    args = parser.parse_args()

    if not args.schema_only:
        print("Loading development-only demo records. Do not use this seed on production data.")
    demo_password = setup_database(include_seed=not args.schema_only)
    print(f"MySQL database '{Config.MYSQL_DATABASE}' is ready.")
    if demo_password:
        print("Development-only demo accounts:")
        print("  Patient: demo.patient@medislot.local")
        print("  Doctor:  demo.doctor@medislot.local")
        print("  Admin:   demo.admin@medislot.local")
        print(f"  Password (generated for this setup): {demo_password}")
        print("Store it securely. Running setup again rotates the demo password.")


if __name__ == "__main__":
    main()
