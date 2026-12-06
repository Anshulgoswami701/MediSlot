import unittest
from unittest.mock import patch

from werkzeug.security import check_password_hash, generate_password_hash

from app import create_app


class AuthenticationTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-secret-key-for-authentication-tests",
            }
        )
        self.client = self.app.test_client()

    def test_application_requires_a_private_secret_outside_tests(self):
        with self.assertRaisesRegex(RuntimeError, "SECRET_KEY"):
            create_app({"SECRET_KEY": "too-short"})

    def _csrf_token(self):
        response = self.client.get("/api/v1/auth/csrf")
        self.assertEqual(response.status_code, 200)
        return response.get_json()["csrf_token"]

    def test_registration_creates_patient_and_hashes_password(self):
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            cursor = get_connection.return_value.cursor.return_value
            cursor.lastrowid = 42
            response = self.client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "  Asha Patient ",
                    "email": " ASHA@example.com ",
                    "password": "Asha1234",
                    "role": "admin",
                },
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 201)
        user = response.get_json()["user"]
        self.assertEqual(user["role"], "patient")
        self.assertEqual(user["email"], "asha@example.com")
        self.assertNotIn("password_hash", user)
        self.assertNotIn("password", user)
        query, parameters = cursor.execute.call_args.args
        self.assertIn("'patient'", query)
        self.assertEqual(parameters[0:2], ("Asha Patient", "asha@example.com"))
        self.assertTrue(check_password_hash(parameters[2], "Asha1234"))
        self.assertNotEqual(parameters[2], "Asha1234")
        get_connection.return_value.commit.assert_called_once_with()
        get_connection.return_value.close.assert_called_once_with()

    def test_registration_rejects_weak_password_before_database_access(self):
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            response = self.client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Asha Patient",
                    "email": "asha@example.com",
                    "password": "short",
                },
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.get_json()["error"]["fields"])
        get_connection.assert_not_called()

    def test_registration_rejects_password_longer_than_ten_characters(self):
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            response = self.client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Asha Patient",
                    "email": "asha@example.com",
                    "password": "elevenchars",
                },
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.get_json()["error"]["fields"])
        get_connection.assert_not_called()

    def test_registration_accepts_passwords_at_both_length_limits(self):
        csrf_token = self._csrf_token()

        for password in ("Abc123", "Abcdef1234"):
            with self.subTest(length=len(password)):
                with patch("app.api.auth.get_db_connection") as get_connection:
                    get_connection.return_value.cursor.return_value.lastrowid = 42
                    response = self.client.post(
                        "/api/v1/auth/register",
                        json={
                            "full_name": "Asha Patient",
                            "email": "asha{}@example.com".format(len(password)),
                            "password": password,
                        },
                        headers={"X-CSRF-Token": csrf_token},
                    )

                self.assertEqual(response.status_code, 201)

    def test_registration_rejects_password_missing_a_required_character_type(self):
        csrf_token = self._csrf_token()

        for password in ("abcdef1", "ABCDEF1", "Abcdefg"):
            with self.subTest(password=password):
                with patch("app.api.auth.get_db_connection") as get_connection:
                    response = self.client.post(
                        "/api/v1/auth/register",
                        json={
                            "full_name": "Asha Patient",
                            "email": "asha@example.com",
                            "password": password,
                        },
                        headers={"X-CSRF-Token": csrf_token},
                    )

                self.assertEqual(response.status_code, 400)
                self.assertIn("password", response.get_json()["error"]["fields"])
                get_connection.assert_not_called()

    def test_mutating_auth_request_requires_csrf_token(self):
        with patch("app.api.auth.get_db_connection") as get_connection:
            response = self.client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Asha Patient",
                    "email": "asha@example.com",
                    "password": "Asha1234",
                },
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"]["code"], "csrf_failed")
        get_connection.assert_not_called()

    def test_mutating_auth_request_rejects_mismatched_csrf_token(self):
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            response = self.client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Asha Patient",
                    "email": "asha@example.com",
                    "password": "Asha1234",
                },
                headers={"X-CSRF-Token": csrf_token + "wrong"},
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"]["code"], "csrf_failed")
        get_connection.assert_not_called()

    def test_login_accepts_existing_password_longer_than_ten_characters(self):
        csrf_token = self._csrf_token()
        password = "legacy-password-123"
        database_user = {
            "id": 8,
            "full_name": "Asha Patient",
            "email": "asha@example.com",
            "password_hash": generate_password_hash(password),
            "role": "patient",
            "phone": None,
            "is_active": 1,
        }

        with patch("app.api.auth.get_db_connection") as get_connection:
            get_connection.return_value.cursor.return_value.fetchone.return_value = database_user
            response = self.client.post(
                "/api/v1/auth/login",
                json={"email": "ASHA@example.com", "password": password},
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 200)
        result = response.get_json()
        self.assertEqual(result["user"]["role"], "patient")
        self.assertEqual(result["redirect_url"], "/dashboard/patient")
        self.assertNotEqual(result["csrf_token"], csrf_token)
        self.assertNotIn("password_hash", result["user"])
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertIn("SameSite=Lax", response.headers["Set-Cookie"])

    def test_login_failure_does_not_reveal_if_email_exists(self):
        csrf_token = self._csrf_token()
        with patch("app.api.auth.get_db_connection") as get_connection:
            get_connection.return_value.cursor.return_value.fetchone.return_value = None
            response = self.client.post(
                "/api/v1/auth/login",
                json={"email": "missing@example.com", "password": "wrongpw"},
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 401)
        self.assertEqual(
            response.get_json()["error"]["message"],
            "Email or password is incorrect.",
        )

    def test_login_rejects_password_longer_than_legacy_limit(self):
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            response = self.client.post(
                "/api/v1/auth/login",
                json={"email": "asha@example.com", "password": "a" * 129},
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"]["code"], "validation_error")
        get_connection.assert_not_called()

    def test_each_role_can_open_only_its_own_dashboard(self):
        dashboard_roles = ("patient", "doctor", "admin")
        for user_id, role in enumerate(dashboard_roles, start=1):
            with self.subTest(role=role):
                client = self.app.test_client()
                with client.session_transaction() as session:
                    session["user_id"] = user_id
                user = {
                    "id": user_id,
                    "full_name": "MediSlot Test User",
                    "email": "test@example.com",
                    "role": role,
                    "phone": None,
                    "is_active": 1,
                }

                with patch("app.auth.get_db_connection") as get_connection:
                    get_connection.return_value.cursor.return_value.fetchone.return_value = user
                    allowed = client.get("/dashboard/{}".format(role))
                    self.assertEqual(allowed.status_code, 200)
                    if role == "patient":
                        self.assertIn(b"data-patient-appointments", allowed.data)
                    for other_role in dashboard_roles:
                        if other_role != role:
                            denied = client.get("/dashboard/{}".format(other_role))
                            self.assertEqual(denied.status_code, 403)

    def test_logout_clears_session(self):
        with self.client.session_transaction() as session:
            session["user_id"] = 8
            session["_csrf_token"] = "csrf-for-test"
        patient = {
            "id": 8,
            "full_name": "Asha Patient",
            "email": "asha@example.com",
            "role": "patient",
            "phone": None,
            "is_active": 1,
        }

        with patch("app.auth.get_db_connection") as get_connection:
            get_connection.return_value.cursor.return_value.fetchone.return_value = patient
            response = self.client.post(
                "/api/v1/auth/logout",
                headers={"X-CSRF-Token": "csrf-for-test"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["message"], "Signed out successfully.")
        with self.client.session_transaction() as session:
            self.assertNotIn("user_id", session)
