import os

from flask import Flask


def create_app():
    app = Flask(__name__)
    app.config.from_mapping(
        SECRET_KEY=os.getenv("SECRET_KEY"),
        DEBUG=os.getenv("FLASK_DEBUG", "0").lower() in {"1", "true", "yes"},
    )

    @app.get("/")
    def index():
        return "MediSlot Clinic Appointment System - setup complete"

    @app.get("/health")
    def health():
        return {"status": "ok"}

    return app
