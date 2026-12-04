from flask import Flask, current_app, jsonify, render_template, request
from werkzeug.exceptions import HTTPException

from app.api import api_bp
from app.config import Config


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    app.register_blueprint(api_bp)

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.errorhandler(HTTPException)
    def handle_http_error(error):
        if request.path.startswith("/api/"):
            status_code = error.code or 500
            return _json_error(status_code, _error_code(status_code), error.description)
        return error

    @app.errorhandler(Exception)
    def handle_unexpected_error(error):
        current_app.logger.exception("Unhandled application error")
        if request.path.startswith("/api/"):
            return _json_error(500, "internal_server_error", "An unexpected error occurred.")
        return render_template("500.html"), 500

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


def _json_error(status_code, code, message):
    return jsonify(error={"code": code, "message": message}), status_code
