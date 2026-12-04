import unittest
from unittest.mock import patch

from scripts.setup_db import setup_database


class DatabaseSetupTests(unittest.TestCase):
    @patch("scripts.setup_db.Config.MYSQL_DATABASE", "medislot_test")
    @patch("scripts.setup_db.mysql.connector.connect")
    def test_setup_executes_schema_then_seed_and_closes_connection(self, connect):
        connection = connect.return_value
        cursor = connection.cursor.return_value

        setup_database()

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

    @patch("scripts.setup_db.Config.MYSQL_DATABASE", "medislot_test")
    @patch("scripts.setup_db.mysql.connector.connect")
    def test_schema_only_skips_seed_data(self, connect):
        cursor = connect.return_value.cursor.return_value

        setup_database(include_seed=False)

        statements = [call.args[0] for call in cursor.execute.call_args_list]
        self.assertEqual(
            sum(statement.startswith("CREATE TABLE IF NOT EXISTS") for statement in statements),
            6,
        )
        self.assertFalse(any("demo.patient@medislot.local" in statement for statement in statements))

    @patch("scripts.setup_db.mysql.connector.connect")
    def test_unsafe_database_name_is_rejected(self, connect):
        with patch("scripts.setup_db.Config.MYSQL_DATABASE", "clinic; DROP DATABASE"):
            with self.assertRaisesRegex(ValueError, "MYSQL_DATABASE"):
                setup_database()

        connect.assert_not_called()
