import argparse
import getpass
import re

import mysql.connector
from werkzeug.security import generate_password_hash

from app.config import Config
from app.password_policy import (
    PASSWORD_MAX_LENGTH,
    PASSWORD_MIN_LENGTH,
    PASSWORD_REQUIREMENT,
    generate_password,
    is_valid_password,
)


EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def create_admin(full_name, email, password):
    if not full_name.strip() or len(full_name.strip()) > 120:
        raise ValueError("Full name must be between 1 and 120 characters.")
    email = email.strip().casefold()
    if len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
        raise ValueError("Enter a valid admin email address.")
    if not is_valid_password(password):
        raise ValueError(PASSWORD_REQUIREMENT)

    connection = mysql.connector.connect(
        host=Config.MYSQL_HOST,
        port=Config.MYSQL_PORT,
        database=Config.MYSQL_DATABASE,
        user=Config.MYSQL_USER,
        password=Config.MYSQL_PASSWORD,
        connection_timeout=Config.MYSQL_CONNECTION_TIMEOUT,
        charset="utf8mb4",
    )
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO users
                    (full_name, email, password_hash, role, is_active)
                VALUES (%s, %s, %s, 'admin', TRUE)
                ON DUPLICATE KEY UPDATE
                    full_name = VALUES(full_name),
                    password_hash = VALUES(password_hash),
                    role = 'admin',
                    is_active = TRUE
                """,
                (full_name.strip(), email, generate_password_hash(password)),
            )
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    return email


def main():
    parser = argparse.ArgumentParser(
        description="Create or rotate a MediSlot administrator account.",
    )
    parser.add_argument("--full-name", help="Admin display name.")
    parser.add_argument("--email", help="Admin email address.")
    parser.add_argument(
        "--generate-password",
        action="store_true",
        help="Generate a strong random password and print it once.",
    )
    args = parser.parse_args()

    full_name = args.full_name or input("Full name: ").strip()
    email = args.email or input("Admin email: ").strip()
    if args.generate_password:
        password = generate_password()
    else:
        password = getpass.getpass(
            "Admin password ({}-{} characters; uppercase, lowercase, and number): ".format(
                PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH
            )
        )

    try:
        created_email = create_admin(full_name, email, password)
    except (ValueError, mysql.connector.Error) as error:
        print("Could not create the admin account: {}".format(error))
        raise SystemExit(1)

    print("Admin account ready: {}".format(created_email))
    if args.generate_password:
        print("Generated password (store it securely): {}".format(password))
        print("This password is not stored in plaintext or printed again.")


if __name__ == "__main__":
    main()
