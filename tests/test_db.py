import unittest
from unittest.mock import patch

from app import create_app
from app.db import get_db_connection


class DatabaseConnectionTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-secret-key-for-database-tests",
                "MYSQL_HOST": "db.example",
                "MYSQL_PORT": 3307,
                "MYSQL_DATABASE": "clinic_test",
                "MYSQL_USER": "clinic_user",
                "MYSQL_PASSWORD": "clinic_password",
                "MYSQL_CONNECTION_TIMEOUT": 8,
            }
        )

    @patch("app.db.mysql.connector.connect")
    def test_connection_uses_app_configuration(self, connect):
        with self.app.app_context():
            get_db_connection()

        connect.assert_called_once_with(
            host="db.example",
            port=3307,
            database="clinic_test",
            user="clinic_user",
            password="clinic_password",
            connection_timeout=8,
            charset="utf8mb4",
        )

    def test_missing_credentials_raise_actionable_error(self):
        self.app.config["MYSQL_PASSWORD"] = ""

        with self.app.app_context():
            with self.assertRaisesRegex(RuntimeError, "MYSQL_PASSWORD"):
                get_db_connection()
