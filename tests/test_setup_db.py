import unittest
from pathlib import Path
from unittest.mock import patch

from app.password_policy import is_valid_password
from database.setup_db import setup_database
from scripts.check_production import production_errors


class DatabaseSetupTests(unittest.TestCase):
    def test_production_preflight_rejects_missing_react_build(self):
        missing_build = Path(__file__).resolve().parent / "missing-react-build"
        with patch("scripts.check_production.Config.REACT_BUILD_DIR", missing_build):
            errors = production_errors()

        self.assertTrue(any("React production build is missing" in error for error in errors))

    @patch("database.setup_db.Config.MYSQL_DATABASE", "medislot_test")
    @patch("database.setup_db.mysql.connector.connect")
    def test_setup_executes_schema_then_seed_and_closes_connection(self, connect):
        connection = connect.return_value
        cursor = connection.cursor.return_value

        demo_password = setup_database()

        self.assertTrue(is_valid_password(demo_password))
        statements = [call.args[0] for call in cursor.execute.call_args_list]
        self.assertTrue(statements[0].startswith("CREATE DATABASE IF NOT EXISTS"))
        self.assertEqual(statements[1], "USE `medislot_test`")
        self.assertEqual(
            sum(statement.startswith("CREATE TABLE IF NOT EXISTS") for statement in statements),
            6,
        )
        self.assertTrue(any("demo.patient@medislot.local" in statement for statement in statements))
        connection.commit.assert_called_once_with()
        cursor.close.assert_called_once_with()
        connection.close.assert_called_once_with()

    @patch("database.setup_db.Config.MYSQL_DATABASE", "medislot_test")
    @patch("database.setup_db.mysql.connector.connect")
    def test_schema_only_skips_seed_data(self, connect):
        cursor = connect.return_value.cursor.return_value

        setup_database(include_seed=False)

        statements = [call.args[0] for call in cursor.execute.call_args_list]
        self.assertEqual(
            sum(statement.startswith("CREATE TABLE IF NOT EXISTS") for statement in statements),
            6,
        )
        self.assertFalse(any("demo.patient@medislot.local" in statement for statement in statements))

    @patch("database.setup_db.mysql.connector.connect")
    def test_unsafe_database_name_is_rejected(self, connect):
        with patch("database.setup_db.Config.MYSQL_DATABASE", "clinic; DROP DATABASE"):
            with self.assertRaisesRegex(ValueError, "MYSQL_DATABASE"):
                setup_database()

        connect.assert_not_called()

    def test_production_preflight_rejects_debug_placeholder_and_plain_http(self):
        with patch("scripts.check_production.Config.DEBUG", True), \
             patch("scripts.check_production.Config.SECRET_KEY", "replace-with-a-private-key-that-is-long-enough"), \
             patch("scripts.check_production.Config.SESSION_COOKIE_SECURE", False):
            errors = production_errors()

        self.assertTrue(any("FLASK_DEBUG" in error for error in errors))
        self.assertTrue(any("SECRET_KEY" in error for error in errors))
        self.assertTrue(any("SESSION_COOKIE_SECURE" in error for error in errors))

    def test_production_preflight_rejects_root_mysql_and_placeholder_password(self):
        with patch("scripts.check_production.Config.MYSQL_USER", "root"), \
             patch("scripts.check_production.Config.MYSQL_PASSWORD", "replace-with-production-password"):
            errors = production_errors()

        self.assertTrue(any("MYSQL_USER" in error for error in errors))
        self.assertTrue(any("MYSQL_PASSWORD" in error for error in errors))

    def test_production_preflight_rejects_incomplete_smtp_configuration(self):
        with patch("scripts.check_production.Config.EMAIL_ENABLED", True), \
             patch("scripts.check_production.Config.SMTP_HOST", ""), \
             patch("scripts.check_production.Config.SMTP_FROM", ""):
            errors = production_errors()

        self.assertTrue(any("SMTP_HOST" in error for error in errors))
        self.assertTrue(any("SMTP_FROM" in error for error in errors))

    def test_production_preflight_requires_email_and_https_reset_url(self):
        with patch("scripts.check_production.Config.EMAIL_ENABLED", False):
            errors = production_errors()

        self.assertTrue(any("EMAIL_ENABLED" in error for error in errors))

        with patch("scripts.check_production.Config.EMAIL_ENABLED", True), \
             patch("scripts.check_production.Config.SMTP_HOST", "smtp.medislot.test"), \
             patch("scripts.check_production.Config.SMTP_FROM", "mailer@medislot.test"), \
             patch("scripts.check_production.Config.PUBLIC_BASE_URL", "http://medislot.test"):
            errors = production_errors()

        self.assertTrue(any("PUBLIC_BASE_URL" in error for error in errors))
