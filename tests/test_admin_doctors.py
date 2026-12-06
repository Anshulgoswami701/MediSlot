import unittest
from datetime import date, datetime, time
from decimal import Decimal
from unittest.mock import Mock, patch

from app import create_app
from app.api.admin_doctors import (
    _appointments_fit_schedule,
    _validate_doctor,
    _validate_schedule,
)


class DoctorValidationTests(unittest.TestCase):
    def test_valid_doctor_profile_is_normalized(self):
        values, errors = _validate_doctor(
            {
                "full_name": "  Dr. Asha  ",
                "email": " ASHA@example.com ",
                "password": "Doctor123456789",
                "specialty_id": 2,
                "consultation_fee": "500.00",
            }
        )

        self.assertEqual(errors, {})
        self.assertEqual(values["full_name"], "Dr. Asha")
        self.assertEqual(values["email"], "asha@example.com")
        self.assertEqual(values["consultation_fee"], Decimal("500.00"))
        self.assertEqual(values["appointment_duration_minutes"], 30)

    def test_doctor_password_must_meet_length_and_character_requirements(self):
        for password, is_valid in (
            ("Abc12", False),
            ("Abcdef123456", True),
            ("Abcdef123456" + "X" * 116, True),
            ("Abcdef123456" + "X" * 117, False),
            ("abcdef1", False),
            ("ABCDEF1", False),
            ("Abcdefg", False),
        ):
            with self.subTest(length=len(password)):
                values, errors = _validate_doctor(
                    {
                        "full_name": "Dr. Asha",
                        "email": "asha@example.com",
                        "password": password,
                        "specialty_id": 2,
                    }
                )

                self.assertEqual("password" not in errors, is_valid)
                if is_valid:
                    self.assertEqual(values["password"], password)

    def test_profile_update_rejects_password_change_and_invalid_duration(self):
        values, errors = _validate_doctor(
            {"password": "Doctor123", "appointment_duration_minutes": 2},
            partial=True,
        )

        self.assertEqual(values, {})
        self.assertIn("fields", errors)
        self.assertIn("appointment_duration_minutes", errors)

    def test_schedule_rejects_bad_break_and_overlapping_windows(self):
        windows, unavailable, errors = _validate_schedule(
            {
                "weekly_hours": [
                    {
                        "weekday": 0,
                        "start_time": "09:00",
                        "end_time": "17:00",
                        "break_start": "not-a-time",
                        "break_end": None,
                    },
                    {
                        "weekday": 1,
                        "start_time": "09:00",
                        "end_time": "13:00",
                    },
                    {
                        "weekday": 1,
                        "start_time": "12:00",
                        "end_time": "17:00",
                    },
                ],
                "unavailable_dates": [],
            }
        )

        self.assertEqual(windows[0]["start_time"], time(9, 0))
        self.assertEqual(unavailable, [])
        self.assertIn("weekly_hours.0", errors)
        self.assertIn("weekly_hours", errors)

    def test_schedule_rejects_duplicate_unavailable_dates_and_unknown_fields(self):
        _, _, errors = _validate_schedule(
            {
                "weekly_hours": [],
                "unavailable_dates": [
                    {"date": "2027-01-01"},
                    {"date": "2027-01-01"},
                ],
                "unexpected": True,
            }
        )

        self.assertIn("fields", errors)
        self.assertIn("unavailable_dates.1", errors)

    def test_schedule_rejects_unavailable_date_with_upcoming_booking(self):
        cursor = Mock()
        cursor.fetchall.return_value = [
            {
                "start_at": datetime(2026, 12, 7, 4, 30),
                "end_at": datetime(2026, 12, 7, 5, 0),
            }
        ]
        weekly_hours = [
            {
                "weekday": 0,
                "start_time": time(9, 0),
                "end_time": time(17, 0),
                "break_start": time(12, 0),
                "break_end": time(13, 0),
            }
        ]
        unavailable_dates = [{"date": date(2026, 12, 7), "reason": "Clinic closed"}]
        app = create_app({"TESTING": True, "CLINIC_TIMEZONE": "Asia/Kolkata"})

        with app.app_context():
            self.assertFalse(
                _appointments_fit_schedule(cursor, 1, weekly_hours, unavailable_dates)
            )


class AdminAppointmentApiTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-secret-key-for-admin-appointment-tests",
                "CLINIC_TIMEZONE": "Asia/Kolkata",
            }
        )
        self.client = self.app.test_client()
        with self.client.session_transaction() as session:
            session["user_id"] = 9
            session["_csrf_token"] = "admin-test-csrf"

    def _mock_admin_auth(self):
        user = {
            "id": 9,
            "full_name": "MediSlot Demo Admin",
            "email": "demo.admin@medislot.local",
            "role": "admin",
            "phone": None,
            "is_active": 1,
        }
        connection = Mock()
        connection.cursor.return_value.fetchone.return_value = user
        return patch("app.auth.get_db_connection", return_value=connection)

    def test_admin_appointment_report_returns_totals_and_doctor_breakdown(self):
        connection = Mock()
        cursor = Mock()
        connection.cursor.return_value = cursor
        cursor.fetchall.side_effect = [
            [
                {"status": "booked", "total": 2},
                {"status": "completed", "total": 1},
            ],
            [
                {
                    "start_at": datetime(2026, 12, 7, 4, 30),
                    "status": "booked",
                }
            ],
            [
                {
                    "doctor_id": 3,
                    "doctor_name": "Dr. Asha",
                    "status": "booked",
                    "total": 2,
                }
            ],
        ]

        with self._mock_admin_auth(), patch(
            "app.api.admin_doctors.get_db_connection",
            return_value=connection,
        ):
            response = self.client.get(
                "/api/v1/admin/reports/appointments"
                "?from=2026-12-01&to=2026-12-31"
            )

        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["totals"]["total"], 3)
        self.assertEqual(payload["totals"]["booked"], 2)
        self.assertEqual(payload["by_doctor"][0]["doctor_name"], "Dr. Asha")
        connection.close.assert_called_once()

    def test_admin_appointment_search_uses_q_as_a_parameter(self):
        connection = Mock()
        cursor = Mock()
        connection.cursor.return_value = cursor
        cursor.fetchone.return_value = {"total": 0}
        cursor.fetchall.return_value = []

        with self._mock_admin_auth(), patch(
            "app.api.admin_doctors.get_db_connection",
            return_value=connection,
        ):
            response = self.client.get(
                "/api/v1/admin/appointments"
                "?from=2026-12-01&to=2026-12-31&q=Robert%27%20OR%201%3D1"
            )

        self.assertEqual(response.status_code, 200)
        count_query = cursor.execute.call_args_list[0]
        self.assertIn("pu.full_name LIKE %s", count_query.args[0])
        self.assertIn("%Robert' OR 1=1%", count_query.args[1])
