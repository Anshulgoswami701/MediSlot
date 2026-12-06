import os
import unittest
from concurrent.futures import ThreadPoolExecutor

import mysql.connector

from app.config import Config


RUN_LIVE_DB_TESTS = os.getenv("MEDISLOT_RUN_LIVE_DB_TESTS", "0").lower() in {
    "1",
    "true",
    "yes",
}


@unittest.skipUnless(
    RUN_LIVE_DB_TESTS,
    "Set MEDISLOT_RUN_LIVE_DB_TESTS=1 to run live MySQL integration tests.",
)
class LiveMySqlIntegrationTests(unittest.TestCase):
    def _connect(self):
        return mysql.connector.connect(
            host=Config.MYSQL_HOST,
            port=Config.MYSQL_PORT,
            database=Config.MYSQL_DATABASE,
            user=Config.MYSQL_USER,
            password=Config.MYSQL_PASSWORD,
            connection_timeout=Config.MYSQL_CONNECTION_TIMEOUT,
            charset="utf8mb4",
        )

    def test_required_schema_tables_exist(self):
        connection = self._connect()
        try:
            cursor = connection.cursor()
            try:
                cursor.execute(
                    """
                    SELECT COUNT(*)
                    FROM information_schema.tables
                    WHERE table_schema = %s
                      AND table_name IN (
                          'users', 'specialties', 'doctors',
                          'doctor_availability', 'doctor_unavailable_dates',
                          'appointments'
                      )
                    """,
                    (Config.MYSQL_DATABASE,),
                )
                self.assertEqual(cursor.fetchone()[0], 6)
            finally:
                cursor.close()
        finally:
            connection.close()

    def test_transaction_can_lock_a_doctor_row(self):
        connection = self._connect()
        try:
            connection.start_transaction()
            cursor = connection.cursor(dictionary=True)
            try:
                cursor.execute("SELECT id FROM doctors LIMIT 1 FOR UPDATE")
                row = cursor.fetchone()
                self.assertIsNotNone(row)
            finally:
                cursor.close()
            connection.rollback()
        finally:
            connection.close()

    def test_database_accepts_concurrent_connections(self):
        def execute_select(_):
            connection = self._connect()
            try:
                cursor = connection.cursor()
                try:
                    cursor.execute("SELECT 1")
                    return cursor.fetchone()[0]
                finally:
                    cursor.close()
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=20) as executor:
            results = list(executor.map(execute_select, range(20)))

        self.assertEqual(results, [1] * 20)
