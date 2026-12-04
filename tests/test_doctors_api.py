import unittest
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

from app import create_app
from app.api.doctors import _calculate_open_slots


class PublicDoctorApiTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-secret-key-for-doctor-api",
                "CLINIC_TIMEZONE": "Asia/Kolkata",
            }
        )
        self.client = self.app.test_client()

    def test_search_rejects_invalid_filters_without_database_access(self):
        with patch("app.api.doctors.get_db_connection") as get_connection:
            response = self.client.get("/api/v1/doctors?specialty_id=0")
            oversized = self.client.get(
                "/api/v1/doctors?specialty_id=999999999999999999999999999999999"
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(oversized.status_code, 400)
        self.assertEqual(
            response.get_json()["error"]["fields"]["specialty_id"],
            "Select a valid specialty.",
        )
        get_connection.assert_not_called()

    def test_search_returns_public_doctor_data_and_pagination(self):
        connection = Mock()
        cursor = Mock()
        connection.cursor.return_value = cursor
        cursor.fetchone.return_value = {"total": 1}
        cursor.fetchall.return_value = [
            {
                "id": 7,
                "full_name": "Dr. Asha",
                "specialty_id": 2,
                "specialty_name": "General Medicine",
                "bio": "Primary care",
                "consultation_fee": Decimal("500.00"),
                "appointment_duration_minutes": 30,
            }
        ]

        with patch("app.api.doctors.get_db_connection", return_value=connection):
            response = self.client.get(
                "/api/v1/doctors?q=Dr.%20Asha&specialty_id=2&page=2"
            )

        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["doctors"][0]["id"], 7)
        self.assertEqual(payload["doctors"][0]["consultation_fee"], "500.00")
        self.assertNotIn("email", payload["doctors"][0])
        self.assertEqual(
            payload["pagination"],
            {
                "page": 2,
                "per_page": 12,
                "total": 1,
                "pages": 1,
                "has_next": False,
            },
        )
        self.assertEqual(
            cursor.execute.call_args_list[0].args[1],
            ["%Dr. Asha%", "%Dr. Asha%", 2],
        )
        connection.close.assert_called_once()

    def test_availability_requires_a_valid_date(self):
        with patch("app.api.doctors.get_db_connection") as get_connection:
            missing = self.client.get("/api/v1/doctors/7/availability")
            invalid = self.client.get(
                "/api/v1/doctors/7/availability?date=2026-02-30"
            )

        self.assertEqual(missing.status_code, 400)
        self.assertEqual(invalid.status_code, 400)
        get_connection.assert_not_called()

    def test_slot_calculation_excludes_breaks_bookings_and_past_times(self):
        clinic_timezone = ZoneInfo("Asia/Kolkata")
        selected_date = datetime.now(clinic_timezone).date() + timedelta(days=3)
        booked_start = datetime.combine(
            selected_date, time(10, 0), tzinfo=clinic_timezone
        ).astimezone(timezone.utc)
        booked_end = booked_start + timedelta(minutes=30)
        now = datetime.combine(
            selected_date, time(8, 0), tzinfo=clinic_timezone
        ).astimezone(timezone.utc)

        slots = _calculate_open_slots(
            selected_date,
            [
                {
                    "start_time": "09:00",
                    "end_time": "11:00",
                    "break_start": "09:15",
                    "break_end": "09:45",
                }
            ],
            [
                {
                    "start_at": booked_start.replace(tzinfo=None),
                    "end_at": booked_end.replace(tzinfo=None),
                }
            ],
            30,
            clinic_timezone,
            now,
        )

        self.assertEqual([slot["start_time"] for slot in slots], ["10:30"])
        self.assertTrue(slots[0]["start_at"].endswith("+05:30"))

    def test_slot_calculation_does_not_offer_elapsed_times(self):
        clinic_timezone = ZoneInfo("Asia/Kolkata")
        selected_date = datetime.now(clinic_timezone).date()
        now = datetime.combine(
            selected_date, time(10, 15), tzinfo=clinic_timezone
        ).astimezone(timezone.utc)

        slots = _calculate_open_slots(
            selected_date,
            [
                {
                    "start_time": "09:00",
                    "end_time": "11:00",
                    "break_start": None,
                    "break_end": None,
                }
            ],
            [],
            30,
            clinic_timezone,
            now,
        )

        self.assertEqual([slot["start_time"] for slot in slots], ["10:30"])


if __name__ == "__main__":
    unittest.main()
