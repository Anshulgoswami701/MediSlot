from flask import (
    Flask,
    current_app,
    g,
    make_response,
    redirect,
    request,
    send_from_directory,
    url_for,
)
from werkzeug.exceptions import HTTPException

from app.api import api_bp
from app.api.appointments import appointments_bp
from app.api.admin_doctors import admin_doctors_bp
from app.api.auth import auth_bp
from app.api.doctors import doctors_bp
from app.api.responses import api_error
from app.auth import login_required, roles_required
from app.config import Config
from app.security import protect_api_mutations


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    if not app.config["TESTING"] and (
        not app.config["SECRET_KEY"]
        or len(app.config["SECRET_KEY"]) < 32
        or app.config["SECRET_KEY"].startswith("replace-with-")
    ):
        raise RuntimeError(
            "Set a random SECRET_KEY of at least 32 characters in .env before running MediSlot."
        )

    app.register_blueprint(api_bp)
    app.register_blueprint(doctors_bp)
    app.register_blueprint(appointments_bp)
    app.register_blueprint(auth_bp, url_prefix="/api/v1/auth")
    app.register_blueprint(admin_doctors_bp, url_prefix="/api/v1/admin")
    app.before_request(protect_api_mutations)

    @app.after_request
    def add_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=(), payment=()",
        )
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            "base-uri 'self'; frame-ancestors 'none'; object-src 'none'",
        )
        return response

    def react_app_response():
        response = make_response(
            send_from_directory(app.config["REACT_BUILD_DIR"], "index.html")
        )
        response.headers["Cache-Control"] = "no-cache"
        return response

    @app.get("/")
    def index():
        return react_app_response()

    @app.get("/doctors/<int:doctor_id>")
    def doctor_profile_page(doctor_id):
        return react_app_response()

    @app.get("/login")
    def login_page():
        return react_app_response()

    @app.get("/forgot-password")
    def forgot_password_page():
        return react_app_response()

    @app.get("/reset-password/<token>")
    def reset_password_page(token):
        response = react_app_response()
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.get("/register")
    def register_page():
        return react_app_response()

    @app.get("/dashboard")
    @login_required
    def dashboard():
        return redirect(url_for(f"{g.current_user['role']}_dashboard"))

    @app.get("/dashboard/patient")
    @roles_required("patient")
    def patient_dashboard():
        return react_app_response()

    @app.get("/dashboard/doctor")
    @roles_required("doctor")
    def doctor_dashboard():
        return react_app_response()

    @app.get("/dashboard/admin")
    @roles_required("admin")
    def admin_dashboard():
        return react_app_response()

    @app.get("/dashboard/admin/appointments")
    @roles_required("admin")
    def admin_appointments_page():
        return react_app_response()

    @app.get("/dashboard/admin/doctors")
    @roles_required("admin")
    def admin_doctors_page():
        return react_app_response()

    @app.get("/dashboard/admin/doctors/<int:doctor_id>/availability")
    @roles_required("admin")
    def doctor_availability_page(doctor_id):
        return react_app_response()

    @app.get("/<path:unmatched_path>")
    def react_router_fallback(unmatched_path):
        if unmatched_path == "api" or unmatched_path.startswith("api/"):
            return api_error(404, "not_found", "API endpoint not found.")
        if unmatched_path == "static" or unmatched_path.startswith("static/"):
            return "", 404
        if "." in unmatched_path.rsplit("/", 1)[-1]:
            return "", 404
        return react_app_response()

    @app.errorhandler(HTTPException)
    def handle_http_error(error):
        if request.path.startswith("/api/"):
            status_code = error.code or 500
            return api_error(status_code, _error_code(status_code), error.description)
        return error

    @app.errorhandler(Exception)
    def handle_unexpected_error(error):
        current_app.logger.exception("Unhandled application error")
        if request.path.startswith("/api/"):
            return api_error(500, "internal_server_error", "An unexpected error occurred.")
        response = make_response(
            "Something went wrong. Please try again later.",
            500,
        )
        response.mimetype = "text/plain"
        return response

    return app


def _error_code(status_code):
    return {
        400: "bad_request",
        401: "unauthorized",
        403: "forbidden",
        404: "not_found",
        405: "method_not_allowed",
        409: "conflict",
        422: "unprocessable_entity",
        429: "too_many_requests",
    }.get(status_code, "http_error")
