import unittest
from datetime import date, datetime
from decimal import Decimal
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

from app import create_app
from app.api.appointments import (
    _active_doctor,
    _lock_booked_appointments_for_day,
    _parse_start_at,
    _validate_booking,
    _validate_reschedule,
)
from app.notifications import build_appointment_receipt_pdf, send_appointment_confirmation


class AppointmentApiTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-secret-key-for-appointment-tests",
                "CLINIC_TIMEZONE": "Asia/Kolkata",
            }
        )
        self.client = self.app.test_client()

    def _set_patient_session(self, client=None):
        target = client or self.client
        with target.session_transaction() as session:
            session["user_id"] = 42
            session["_csrf_token"] = "appointment-test-csrf"

    def _mock_patient_auth(self):
        user = {
            "id": 42,
            "full_name": "Test Patient",
            "email": "patient@example.com",
            "role": "patient",
            "phone": None,
            "is_active": 1,
        }
        auth_connection = Mock()
        auth_connection.cursor.return_value.fetchone.return_value = user
        return patch(
            "app.auth.get_db_connection",
            return_value=auth_connection,
        )

    def test_booking_requires_explicit_offset_and_minute_precision(self):
        self.assertIsNone(_parse_start_at("2026-12-08T09:00"))
        self.assertIsNone(_parse_start_at("2026-12-08T09:00:01+05:30"))
        self.assertIsNotNone(_parse_start_at("2026-12-08T09:00+05:30"))
        self.assertIsNotNone(_parse_start_at("2026-12-08T03:30Z"))

    def test_booking_payload_is_validated_and_normalized(self):
        booking, errors = _validate_booking(
            {
                "doctor_id": 3,
                "start_at": "2026-12-08T09:00+05:30",
                "reason": "  Consultation  ",
            }
        )

        self.assertEqual(errors, {})
        self.assertEqual(booking["doctor_id"], 3)
        self.assertEqual(booking["reason"], "Consultation")
        self.assertEqual(
            booking["start_at"],
            datetime.fromisoformat("2026-12-08T09:00+05:30"),
        )

    def test_reschedule_rejects_fields_other_than_start_time(self):
        reschedule, errors = _validate_reschedule(
            {"doctor_id": 3, "start_at": "2026-12-08T09:00+05:30"}
        )

        self.assertIsNone(reschedule)
        self.assertIn("fields", errors)

    def test_doctor_lookup_uses_row_lock_when_requested(self):
        cursor = Mock()
        cursor.fetchone.return_value = {
            "id": 3,
            "doctor_active": 1,
            "user_active": 1,
            "appointment_duration_minutes": 30,
        }

        doctor = _active_doctor(cursor, 3, lock=True)

        self.assertEqual(doctor["id"], 3)
        query, parameters = cursor.execute.call_args.args
        self.assertIn("FOR UPDATE", query)
        self.assertEqual(parameters, (3,))

    def test_booked_appointments_are_locked_for_the_selected_day(self):
        cursor = Mock()
        cursor.fetchall.return_value = []
        clinic_timezone = ZoneInfo("Asia/Kolkata")

        _lock_booked_appointments_for_day(
            cursor,
            3,
            date(2026, 12, 8),
            clinic_timezone,
            exclude_id=19,
        )

        query, parameters = cursor.execute.call_args.args
        self.assertIn("status = 'booked'", query)
        self.assertIn("id <> %s", query)
        self.assertIn("FOR UPDATE", query)
        self.assertEqual(parameters[0], 3)
        self.assertEqual(parameters[-1], 19)

    def test_booking_rejects_invalid_time_before_database_access(self):
        self._set_patient_session()
        with self._mock_patient_auth(), patch(
            "app.api.appointments.get_db_connection"
        ) as get_appointment_connection:
            response = self.client.post(
                "/api/v1/appointments",
                json={"doctor_id": 3, "start_at": "2026-12-08T09:00"},
                headers={"X-CSRF-Token": "appointment-test-csrf"},
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("start_at", response.get_json()["error"]["fields"])
        get_appointment_connection.assert_not_called()

    def test_patient_appointment_list_is_paginated_and_timezone_aware(self):
        self._set_patient_session()
        connection = Mock()
        cursor = Mock()
        connection.cursor.return_value = cursor
        cursor.fetchone.return_value = {"total": 1}
        cursor.fetchall.return_value = [
            {
                "id": 19,
                "patient_id": 42,
                "doctor_id": 3,
                "doctor_name": "Dr. Asha",
                "specialty_name": "General Practice",
                "start_at": datetime(2026, 12, 8, 3, 30),
                "end_at": datetime(2026, 12, 8, 4, 0),
                "status": "booked",
                "reason": None,
                "appointment_duration_minutes": 30,
                "consultation_fee": Decimal("500.00"),
            }
        ]

        with self._mock_patient_auth(), patch(
            "app.api.appointments.get_db_connection",
            return_value=connection,
        ):
            response = self.client.get("/api/v1/appointments?period=upcoming")

        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["appointments"][0]["id"], 19)
        self.assertEqual(
            payload["appointments"][0]["start_at"],
            "2026-12-08T09:00+05:30",
        )
        self.assertEqual(payload["pagination"]["total"], 1)
        self.assertEqual(
            cursor.execute.call_args_list[0].args[1],
            [42],
        )
        connection.close.assert_called_once()

    def test_appointment_detail_is_scoped_to_the_signed_in_patient(self):
        self._set_patient_session()
        connection = Mock()
        cursor = Mock()
        connection.cursor.return_value = cursor
        cursor.fetchone.return_value = None

        with self._mock_patient_auth(), patch(
            "app.api.appointments.get_db_connection",
            return_value=connection,
        ):
            response = self.client.get("/api/v1/appointments/19")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.get_json()["error"]["code"], "not_found")
        self.assertIn("a.patient_id = %s", cursor.execute.call_args.args[0])
        self.assertEqual(cursor.execute.call_args.args[1], [19, 42])

    def test_disabled_email_returns_safe_notification_result(self):
        self.app.config["EMAIL_ENABLED"] = False
        serialized = {
            "id": 19,
            "doctor_name": "Dr. Asha",
            "specialty_name": "General Practice",
            "start_at": "2026-12-08T09:00+05:30",
            "status": "booked",
        }
        with self.app.app_context():
            result = send_appointment_confirmation(
                serialized,
                "patient@example.com",
                "Test Patient",
            )
        self.assertEqual(result, {"enabled": False, "sent": False})

    def test_pdf_receipt_contains_a_pdf_header(self):
        serialized = {
            "id": 19,
            "doctor_name": "Dr. Asha",
            "specialty_name": "General Practice",
            "start_at": "2026-12-08T09:00+05:30",
            "status": "booked",
            "duration_minutes": 30,
            "consultation_fee": "500.00",
        }
        pdf = build_appointment_receipt_pdf(serialized, "Test Patient")
        self.assertTrue(pdf.startswith(b"%PDF"))

    def test_patient_receipt_download_is_ownership_scoped(self):
        self._set_patient_session()
        connection = Mock()
        cursor = Mock()
        connection.cursor.return_value = cursor
        cursor.fetchone.return_value = None

        with self._mock_patient_auth(), patch(
            "app.api.appointments.get_db_connection",
            return_value=connection,
        ):
            response = self.client.get("/api/v1/appointments/19/receipt.pdf")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.get_json()["error"]["code"], "not_found")

    def _set_doctor_session(self, client=None):
        target = client or self.client
        with target.session_transaction() as session:
            session["user_id"] = 8
            session["_csrf_token"] = "appointment-test-csrf"

    def _mock_doctor_auth(self):
        user = {
            "id": 8,
            "full_name": "MediSlot Demo Doctor",
            "email": "demo.doctor@medislot.local",
            "role": "doctor",
            "phone": None,
            "is_active": 1,
        }
        connection = Mock()
        connection.cursor.return_value.fetchone.return_value = user
        return patch("app.auth.get_db_connection", return_value=connection)

    def test_doctor_appointment_list_is_scoped_to_signed_in_doctor(self):
        self._set_doctor_session()
        connection = Mock()
        cursor = Mock()
        connection.cursor.return_value = cursor
        cursor.fetchone.return_value = {"total": 1}
        cursor.fetchall.return_value = [
            {
                "id": 21,
                "patient_id": 42,
                "doctor_id": 3,
                "patient_name": "Test Patient",
                "patient_phone": "+910000000001",
                "start_at": datetime(2026, 12, 8, 3, 30),
                "end_at": datetime(2026, 12, 8, 4, 0),
                "status": "booked",
                "reason": "Checkup",
                "appointment_duration_minutes": 30,
                "consultation_fee": Decimal("500.00"),
            }
        ]

        with self._mock_doctor_auth(), patch(
            "app.api.appointments.get_db_connection",
            return_value=connection,
        ):
            response = self.client.get(
                "/api/v1/doctor/appointments?date=2026-12-08&status=booked"
            )

        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["appointments"][0]["patient_name"], "Test Patient")
        self.assertEqual(payload["appointments"][0]["start_at"], "2026-12-08T09:00+05:30")
        count_query = cursor.execute.call_args_list[0].args
        self.assertIn("d.user_id = %s", count_query[0])
        self.assertEqual(count_query[1][0], 8)
        connection.close.assert_called_once()

    def test_doctor_status_update_requires_completed_or_no_show(self):
        self._set_doctor_session()
        with self._mock_doctor_auth(), patch(
            "app.api.appointments.get_db_connection"
        ) as get_connection:
            response = self.client.patch(
                "/api/v1/doctor/appointments/21/status",
                json={"status": "cancelled"},
                headers={"X-CSRF-Token": "appointment-test-csrf"},
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("status", response.get_json()["error"]["fields"])
        get_connection.assert_not_called()


if __name__ == "__main__":
    unittest.main()
