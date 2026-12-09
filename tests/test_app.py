import re
import unittest
from unittest.mock import patch

from app import create_app


class AppRouteTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app({"TESTING": True, "SECRET_KEY": "test-secret-key-for-app-tests"})

        @self.app.get("/api/v1/test-error")
        def unexpected_api_error():
            raise RuntimeError("private diagnostic detail")

        @self.app.get("/test-page-error")
        def unexpected_page_error():
            raise RuntimeError("private page diagnostic detail")

        self.client = self.app.test_client()

    def test_homepage_serves_react_shell_with_security_headers(self):
        response = self.client.get("/", buffered=True)

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"MediSlot", response.data)
        self.assertIn(b'<div id="root"></div>', response.data)
        self.assertIn(b"/static/react/assets/", response.data)
        self.assertEqual(response.headers["Cache-Control"], "no-cache")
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

    def test_public_doctor_profile_and_client_routes_serve_react_shell(self):
        response = self.client.get("/doctors/1", buffered=True)
        fallback_response = self.client.get(
            "/doctors/example/availability",
            buffered=True,
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(b'<div id="root"></div>', response.data)
        self.assertEqual(fallback_response.status_code, 200)
        self.assertIn(b'<div id="root"></div>', fallback_response.data)

    def test_react_assets_are_served_from_flask_static_with_security_headers(self):
        response = self.client.get("/", buffered=True)
        assets = re.findall(
            rb'(?:src|href)="(/static/react/assets/[^"]+)"',
            response.data,
        )

        self.assertTrue(any(asset.endswith(b".js") for asset in assets))
        self.assertTrue(any(asset.endswith(b".css") for asset in assets))
        for asset_path in assets:
            with self.subTest(asset=asset_path.decode("utf-8")):
                asset_response = self.client.get(
                    asset_path.decode("utf-8"),
                    buffered=True,
                )
                self.assertEqual(asset_response.status_code, 200)
                self.assertNotIn("text/html", asset_response.content_type)
                self.assertEqual(
                    asset_response.headers["X-Content-Type-Options"],
                    "nosniff",
                )

    def test_unknown_static_assets_do_not_fall_back_to_react_shell(self):
        for path in (
            "/static/react/assets/missing.js",
            "/assets/missing.js",
            "/favicon.ico",
            "/static/css/style.css",
            "/static/js/auth.js",
        ):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 404)
                self.assertNotIn(b'<div id="root"></div>', response.data)

    def test_doctor_dashboard_route_serves_react_shell(self):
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
            response = self.client.get("/dashboard/doctor", buffered=True)

        self.assertEqual(response.status_code, 200)
        self.assertIn(b'<div id="root"></div>', response.data)

    def test_authentication_pages_render(self):
        for path in ("/login", "/register", "/forgot-password"):
            with self.subTest(path=path):
                response = self.client.get(path, buffered=True)
                self.assertEqual(response.status_code, 200)
                self.assertIn(b'<div id="root"></div>', response.data)

    def test_reset_password_page_does_not_cache_reset_tokens(self):
        token = "private-reset-token"
        response = self.client.get(
            "/reset-password/{}".format(token),
            buffered=True,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.headers["Referrer-Policy"], "no-referrer")
        self.assertIn(b'<div id="root"></div>', response.data)
        self.assertNotIn(token.encode("utf-8"), response.data)

    def test_invalid_reset_link_uses_react_shell_for_client_validation(self):
        response = self.client.get(
            "/reset-password/not-a-valid-token",
            buffered=True,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertIn(b'<div id="root"></div>', response.data)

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
        for path in (
            "/dashboard/admin",
            "/dashboard/admin/appointments",
            "/dashboard/admin/doctors",
            "/dashboard/admin/doctors/1/availability",
        ):
            with self.subTest(path=path):
                client = self.app.test_client()
                with client.session_transaction() as session:
                    session["user_id"] = 9
                with patch("app.auth.get_db_connection") as get_connection:
                    get_connection.return_value.cursor.return_value.fetchone.return_value = admin
                    response = client.get(path, buffered=True)
                self.assertEqual(response.status_code, 200)
                self.assertIn(b'<div id="root"></div>', response.data)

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

    def test_unexpected_page_error_returns_safe_plain_text(self):
        response = self.client.get("/test-page-error")

        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.mimetype, "text/plain")
        self.assertEqual(
            response.get_data(as_text=True),
            "Something went wrong. Please try again later.",
        )
        self.assertNotIn(b"private page diagnostic detail", response.data)
