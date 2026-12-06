import unittest
from pathlib import Path
from unittest.mock import patch

from app import create_app


class AppRouteTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app({"TESTING": True, "SECRET_KEY": "test-secret-key-for-app-tests"})

        @self.app.get("/api/v1/test-error")
        def unexpected_api_error():
            raise RuntimeError("private diagnostic detail")

        self.client = self.app.test_client()

    def test_homepage_renders_html(self):
        response = self.client.get("/")

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"MediSlot", response.data)
        self.assertIn(b'href="/login"', response.data)
        self.assertIn(b'href="/register"', response.data)
        self.assertIn(b"data-doctor-search", response.data)
        self.assertIn(b"data-search-form", response.data)
        self.assertIn(b'href="#main-content"', response.data)
        self.assertNotIn(b"coming in the next project phase", response.data)
        self.assertIn("text/html", response.content_type)
        self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(response.headers["X-Frame-Options"], "DENY")
        self.assertIn("frame-ancestors 'none'", response.headers["Content-Security-Policy"])
        self.assertIn("script-src 'self'", response.headers["Content-Security-Policy"])
        self.assertIn("style-src 'self'", response.headers["Content-Security-Policy"])
        self.assertEqual(
            response.headers["Cross-Origin-Opener-Policy"],
            "same-origin",
        )
        self.assertIn("camera=()", response.headers["Permissions-Policy"])

    def test_admin_dashboard_does_not_use_dynamic_inner_html(self):
        script_path = (
            Path(__file__).resolve().parents[1]
            / "app"
            / "static"
            / "js"
            / "admin-dashboard.js"
        )
        script = script_path.read_text(encoding="utf-8")

        self.assertNotIn("innerHTML", script)
        self.assertNotIn("insertAdjacentHTML", script)
        self.assertIn("textContent", script)

    def test_public_doctor_profile_page_renders(self):
        response = self.client.get("/doctors/1")

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"data-doctor-profile", response.data)
        self.assertIn(b"data-date-form", response.data)
        self.assertIn(b"data-slot-list", response.data)
        self.assertIn(b"data-book-appointment", response.data)

    def test_doctor_dashboard_template_renders(self):
        with self.client.session_transaction() as session:
            session["user_id"] = 8
        doctor = {
            "id": 8,
            "full_name": "MediSlot Demo Doctor",
            "email": "demo.doctor@medislot.local",
            "role": "doctor",
            "phone": None,
            "is_active": 1,
        }
        with patch("app.auth.get_db_connection") as get_connection:
            get_connection.return_value.cursor.return_value.fetchone.return_value = doctor
            response = self.client.get("/dashboard/doctor")

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"data-doctor-dashboard", response.data)
        self.assertIn(b"data-doctor-appointment-list", response.data)

    def test_authentication_pages_render(self):
        for path in ("/login", "/register", "/forgot-password"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn(b"data-auth-form", response.data)

    def test_login_links_to_password_recovery(self):
        response = self.client.get("/login")

        self.assertIn(b'href="/forgot-password"', response.data)

    def test_reset_password_page_does_not_cache_reset_tokens(self):
        from app.password_reset import create_reset_token

        with self.app.app_context():
            token = create_reset_token(1, "current-password-hash")

        response = self.client.get("/reset-password/{}".format(token))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.headers["Referrer-Policy"], "no-referrer")
        self.assertIn(b"data-auth-form=\"password-reset-confirm\"", response.data)

    def test_expired_or_invalid_reset_link_is_not_shown_as_usable(self):
        response = self.client.get("/reset-password/not-a-valid-token")

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"This reset link is invalid or expired.", response.data)
        self.assertNotIn(b"data-auth-form=\"password-reset-confirm\"", response.data)

    def test_dashboard_redirects_unauthenticated_user_to_login(self):
        response = self.client.get("/dashboard")

        self.assertEqual(response.status_code, 302)
        self.assertEqual(response.headers["Location"], "/login")

    def test_admin_dashboard_and_appointment_pages_render(self):
        admin = {
            "id": 9,
            "full_name": "MediSlot Demo Admin",
            "email": "demo.admin@medislot.local",
            "role": "admin",
            "phone": None,
            "is_active": 1,
        }
        for path, marker in (
            ("/dashboard/admin", b"data-admin-dashboard"),
            ("/dashboard/admin/appointments", b"data-admin-appointments"),
        ):
            with self.subTest(path=path):
                client = self.app.test_client()
                with client.session_transaction() as session:
                    session["user_id"] = 9
                with patch("app.auth.get_db_connection") as get_connection:
                    get_connection.return_value.cursor.return_value.fetchone.return_value = admin
                    response = client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn(marker, response.data)

    def test_health_endpoint_returns_json(self):
        response = self.client.get("/api/v1/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"status": "ok"})

    def test_current_user_endpoint_requires_authentication(self):
        response = self.client.get("/api/v1/auth/me")

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.get_json()["error"]["code"], "unauthorized")

    def test_admin_and_doctor_appointment_routes_reject_wrong_roles(self):
        routes = (
            ("patient", "/api/v1/doctor/appointments"),
            ("doctor", "/api/v1/admin/appointments"),
            ("patient", "/api/v1/admin/reports/appointments"),
        )
        for role, path in routes:
            with self.subTest(role=role, path=path):
                client = self.app.test_client()
                with client.session_transaction() as session:
                    session["user_id"] = 12
                user = {
                    "id": 12,
                    "full_name": "Wrong Role User",
                    "email": "wrong-role@example.test",
                    "role": role,
                    "phone": None,
                    "is_active": 1,
                }
                with patch("app.auth.get_db_connection") as get_connection:
                    get_connection.return_value.cursor.return_value.fetchone.return_value = user
                    response = client.get(path)
                self.assertEqual(response.status_code, 403)

    def test_unknown_api_route_returns_standard_json_error(self):
        response = self.client.get("/api/v1/missing")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.get_json()["error"]["code"], "not_found")
        self.assertEqual(set(response.get_json()["error"]), {"code", "message"})

    def test_wrong_api_method_returns_standard_json_error(self):
        response = self.client.post("/api/v1/health")

        self.assertEqual(response.status_code, 405)
        self.assertEqual(response.get_json()["error"]["code"], "method_not_allowed")

    def test_unexpected_api_error_is_logged_and_returns_safe_json(self):
        response = self.client.get("/api/v1/test-error")

        self.assertEqual(response.status_code, 500)
        self.assertEqual(
            response.get_json(),
            {
                "error": {
                    "code": "internal_server_error",
                    "message": "An unexpected error occurred.",
                }
            },
        )
        self.assertNotIn(b"private diagnostic detail", response.data)
