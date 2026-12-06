from flask import Flask, current_app, g, make_response, redirect, render_template, request, url_for
from werkzeug.exceptions import HTTPException

from app.api import api_bp
from app.api.appointments import appointments_bp
from app.api.admin_doctors import admin_doctors_bp
from app.api.auth import auth_bp
from app.api.doctors import doctors_bp
from app.api.responses import api_error
from app.auth import login_required, roles_required
from app.config import Config
from app.password_reset import read_reset_token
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

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/doctors/<int:doctor_id>")
    def doctor_profile_page(doctor_id):
        return render_template(
            "doctor_profile.html",
            doctor_id=doctor_id,
            clinic_timezone=app.config["CLINIC_TIMEZONE"],
        )

    @app.get("/login")
    def login_page():
        return render_template("login.html", registered=request.args.get("registered") == "1")

    @app.get("/forgot-password")
    def forgot_password_page():
        return render_template("forgot_password.html")

    @app.get("/reset-password/<token>")
    def reset_password_page(token):
        response = make_response(
            render_template(
                "reset_password.html",
                token=token,
                token_valid=bool(read_reset_token(token)),
            )
        )
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.get("/register")
    def register_page():
        return render_template("register.html")

    @app.get("/dashboard")
    @login_required
    def dashboard():
        return redirect(url_for(f"{g.current_user['role']}_dashboard"))

    @app.get("/dashboard/patient")
    @roles_required("patient")
    def patient_dashboard():
        return render_template(
            "patient_appointments.html",
            user=g.current_user,
            clinic_timezone=app.config["CLINIC_TIMEZONE"],
        )

    @app.get("/dashboard/doctor")
    @roles_required("doctor")
    def doctor_dashboard():
        return render_template(
            "doctor_dashboard.html",
            user=g.current_user,
            clinic_timezone=app.config["CLINIC_TIMEZONE"],
        )

    @app.get("/dashboard/admin")
    @roles_required("admin")
    def admin_dashboard():
        return render_template(
            "admin_dashboard.html",
            user=g.current_user,
            clinic_timezone=app.config["CLINIC_TIMEZONE"],
        )

    @app.get("/dashboard/admin/appointments")
    @roles_required("admin")
    def admin_appointments_page():
        return render_template(
            "admin_appointments.html",
            user=g.current_user,
            clinic_timezone=app.config["CLINIC_TIMEZONE"],
        )

    @app.get("/dashboard/admin/doctors")
    @roles_required("admin")
    def admin_doctors_page():
        return render_template("admin_doctors.html")

    @app.get("/dashboard/admin/doctors/<int:doctor_id>/availability")
    @roles_required("admin")
    def doctor_availability_page(doctor_id):
        return render_template(
            "doctor_availability.html",
            doctor_id=doctor_id,
            clinic_timezone=app.config["CLINIC_TIMEZONE"],
        )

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
        return render_template("500.html"), 500

    return app


def _render_dashboard(role_name):
    return render_template(
        "dashboard.html",
        role_name=role_name,
        user=g.current_user,
    )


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
