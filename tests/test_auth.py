import unittest
from unittest.mock import patch

from werkzeug.security import check_password_hash, generate_password_hash

from app import create_app
from app.notifications import send_password_reset_email
from app.password_reset import create_reset_token
from app.security import reset_auth_rate_limits


class AuthenticationTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-secret-key-for-authentication-tests",
                "EMAIL_ENABLED": False,
            }
        )
        self.client = self.app.test_client()
        reset_auth_rate_limits()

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
                    "password": "Asha123456789",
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
        self.assertTrue(check_password_hash(parameters[2], "Asha123456789"))
        self.assertNotEqual(parameters[2], "Asha123456789")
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

    def test_registration_rejects_password_longer_than_maximum_characters(self):
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            response = self.client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Asha Patient",
                    "email": "asha@example.com",
                    "password": "A" * 129,
                },
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.get_json()["error"]["fields"])
        get_connection.assert_not_called()

    def test_registration_accepts_passwords_at_both_length_limits(self):
        csrf_token = self._csrf_token()

        for password in ("Abcdef123456", "Abcdef123456" + "X" * 116):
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
                    "password": "Asha123456789",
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
                    "password": "Asha123456789",
                },
                headers={"X-CSRF-Token": csrf_token + "wrong"},
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"]["code"], "csrf_failed")
        get_connection.assert_not_called()

    def test_login_accepts_existing_legacy_password(self):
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

    def test_login_endpoint_is_rate_limited(self):
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            get_connection.return_value.cursor.return_value.fetchone.return_value = None
            for attempt in range(11):
                response = self.client.post(
                    "/api/v1/auth/login",
                    json={"email": "missing@example.com", "password": "wrong-password"},
                    headers={"X-CSRF-Token": csrf_token},
                )

        self.assertEqual(response.status_code, 429)
        self.assertEqual(
            response.get_json()["error"]["code"],
            "too_many_requests",
        )
        self.assertIn("Retry-After", response.headers)

    def test_password_reset_request_is_generic_and_emails_existing_account(self):
        self.app.config.update(
            EMAIL_ENABLED=True,
            PUBLIC_BASE_URL="https://medislot.test",
        )
        csrf_token = self._csrf_token()
        existing_user = {
            "id": 8,
            "email": "asha@example.com",
            "password_hash": generate_password_hash("old-password"),
        }

        with patch("app.api.auth.get_db_connection") as get_connection, patch(
            "app.api.auth.send_password_reset_email"
        ) as send_email:
            cursor = get_connection.return_value.cursor.return_value
            cursor.fetchone.side_effect = [None, existing_user]
            missing_response = self.client.post(
                "/api/v1/auth/password-reset",
                json={"email": "missing@example.com"},
                headers={"X-CSRF-Token": csrf_token},
            )
            existing_response = self.client.post(
                "/api/v1/auth/password-reset",
                json={"email": "ASHA@example.com"},
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(missing_response.status_code, 200)
        self.assertEqual(existing_response.status_code, 200)
        self.assertEqual(missing_response.get_json(), existing_response.get_json())
        self.assertNotIn(b"asha@example.com", existing_response.data)
        send_email.assert_called_once()
        recipient, reset_url = send_email.call_args.args
        self.assertEqual(recipient, "asha@example.com")
        self.assertTrue(reset_url.startswith("https://medislot.test/reset-password/"))
        self.assertEqual(existing_response.headers["Cache-Control"], "no-store")

    def test_password_reset_request_requires_email_configuration(self):
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            response = self.client.post(
                "/api/v1/auth/password-reset",
                json={"email": "asha@example.com"},
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.get_json()["error"]["code"],
            "password_reset_unavailable",
        )
        get_connection.assert_not_called()

    def test_password_reset_validation_reports_token_status_without_caching(self):
        with self.app.app_context():
            token = create_reset_token(8, "current-password-hash")

        valid_response = self.client.get(
            "/api/v1/auth/password-reset/validate",
            query_string={"token": token},
        )
        invalid_response = self.client.get(
            "/api/v1/auth/password-reset/validate",
            query_string={"token": "invalid-token"},
        )

        self.assertEqual(valid_response.status_code, 200)
        self.assertEqual(valid_response.get_json(), {"valid": True})
        self.assertEqual(valid_response.headers["Cache-Control"], "no-store")
        self.assertEqual(valid_response.headers["Referrer-Policy"], "no-referrer")
        self.assertEqual(invalid_response.status_code, 200)
        self.assertEqual(invalid_response.get_json(), {"valid": False})

    def test_password_reset_changes_password_and_invalidates_link(self):
        old_hash = generate_password_hash("old-password")
        with self.app.app_context():
            token = create_reset_token(8, old_hash)
        user = {"id": 8, "password_hash": old_hash}
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            connection = get_connection.return_value
            cursor = connection.cursor.return_value
            cursor.fetchone.return_value = user
            response = self.client.post(
                "/api/v1/auth/password-reset/confirm",
                json={"token": token, "password": "NewSecure12345"},
                headers={"X-CSRF-Token": csrf_token},
            )

            self.assertEqual(response.status_code, 200)
            self.assertTrue(
                check_password_hash(
                    cursor.execute.call_args.args[1][0],
                    "NewSecure12345",
                )
            )
            connection.commit.assert_called_once_with()
            connection.start_transaction.assert_called_once_with()

            new_hash = cursor.execute.call_args.args[1][0]
            cursor.fetchone.return_value = {"id": 8, "password_hash": new_hash}
            next_csrf_token = self._csrf_token()
            reused_response = self.client.post(
                "/api/v1/auth/password-reset/confirm",
                json={"token": token, "password": "AnotherSecure123"},
                headers={"X-CSRF-Token": next_csrf_token},
            )

        self.assertEqual(reused_response.status_code, 400)
        self.assertEqual(
            reused_response.get_json()["error"]["code"],
            "invalid_reset_link",
        )
        self.assertEqual(cursor.execute.call_count, 3)

    def test_password_reset_rejects_weak_password_without_database_access(self):
        with self.app.app_context():
            token = create_reset_token(8, "current-password-hash")
        csrf_token = self._csrf_token()

        with patch("app.api.auth.get_db_connection") as get_connection:
            response = self.client.post(
                "/api/v1/auth/password-reset/confirm",
                json={"token": token, "password": "weak"},
                headers={"X-CSRF-Token": csrf_token},
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.get_json()["error"]["fields"])
        get_connection.assert_not_called()

    def test_password_reset_email_uses_configured_smtp(self):
        self.app.config.update(
            EMAIL_ENABLED=True,
            SMTP_HOST="smtp.example.test",
            SMTP_PORT=587,
            SMTP_USER="mailer@example.test",
            SMTP_PASSWORD="mail-password",
            SMTP_FROM="MediSlot <mailer@example.test>",
            SMTP_USE_TLS=True,
        )
        with patch("app.notifications.smtplib.SMTP") as smtp_factory:
            smtp = smtp_factory.return_value
            smtp.__enter__.return_value = smtp

            with self.app.app_context():
                sent = send_password_reset_email(
                    "asha@example.test",
                    "https://medislot.test/reset-password/token",
                )

        self.assertTrue(sent)
        smtp.starttls.assert_called_once_with()
        smtp.login.assert_called_once_with("mailer@example.test", "mail-password")
        smtp.send_message.assert_called_once()
        message = smtp.send_message.call_args.args[0]
        self.assertEqual(message["To"], "asha@example.test")
        self.assertIn("https://medislot.test/reset-password/token", message.get_content())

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
                    allowed = client.get(
                        "/dashboard/{}".format(role),
                        buffered=True,
                    )
                    self.assertEqual(allowed.status_code, 200)
                    self.assertIn(b'<div id="root"></div>', allowed.data)
                    for other_role in dashboard_roles:
                        if other_role != role:
                            denied = client.get("/dashboard/{}".format(other_role))
                            self.assertEqual(denied.status_code, 403)
                            self.assertEqual(denied.mimetype, "text/plain")
                            self.assertEqual(
                                denied.get_data(as_text=True),
                                "This page isn't available to your account.",
                            )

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
