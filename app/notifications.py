import smtplib
from email.message import EmailMessage
from io import BytesIO

from flask import current_app
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib import colors


def build_appointment_receipt_pdf(appointment, patient_name):
    buffer = BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
    )
    styles = getSampleStyleSheet()
    title = ParagraphStyle(
        "MediSlotTitle",
        parent=styles["Heading1"],
        alignment=TA_CENTER,
        textColor=colors.HexColor("#172554"),
    )
    story = [
        Paragraph("MediSlot Appointment Receipt", title),
        Spacer(1, 8 * mm),
        Table(
            [
                ["Appointment", str(appointment["id"])],
                ["Patient", patient_name],
                ["Doctor", appointment["doctor_name"]],
                ["Specialty", appointment["specialty_name"]],
                ["Date and time", appointment["start_at"]],
                ["Status", appointment["status"].replace("_", " ").title()],
                ["Duration", "{} minutes".format(appointment["duration_minutes"])],
                ["Consultation fee", "₹{}".format(appointment["consultation_fee"]) if appointment["consultation_fee"] else "Not specified"],
            ],
            colWidths=[42 * mm, 120 * mm],
            style=TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f0fdfa")),
                    ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#172554")),
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 7),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                    ("TOPPADDING", (0, 0), (-1, -1), 7),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ]
            ),
        ),
        Spacer(1, 8 * mm),
        Paragraph("Keep this receipt for your clinic visit.", styles["BodyText"]),
    ]
    document.build(story)
    return buffer.getvalue()


def send_appointment_confirmation(appointment, patient_email, patient_name):
    if not current_app.config["EMAIL_ENABLED"]:
        return {"enabled": False, "sent": False}
    if not patient_email:
        return {"enabled": True, "sent": False}

    message = EmailMessage()
    message["Subject"] = "MediSlot appointment confirmation"
    message["From"] = current_app.config["SMTP_FROM"] or current_app.config["SMTP_USER"]
    message["To"] = patient_email
    message.set_content(
        "Hello {},\n\n"
        "Your appointment is confirmed.\n"
        "Appointment: #{}\n"
        "Doctor: {} ({})\n"
        "Date/time: {}\n"
        "Status: {}\n\n"
        "Thank you for using MediSlot.".format(
            patient_name,
            appointment["id"],
            appointment["doctor_name"],
            appointment["specialty_name"],
            appointment["start_at"],
            appointment["status"].replace("_", " "),
        )
    )
    try:
        host = current_app.config["SMTP_HOST"]
        port = current_app.config["SMTP_PORT"]
        if not host:
            return {"enabled": True, "sent": False}
        if current_app.config["SMTP_USE_TLS"]:
            smtp = smtplib.SMTP(host, port, timeout=10)
            smtp.starttls()
        else:
            smtp = smtplib.SMTP(host, port, timeout=10)
        with smtp:
            if current_app.config["SMTP_USER"]:
                smtp.login(
                    current_app.config["SMTP_USER"],
                    current_app.config["SMTP_PASSWORD"],
                )
            smtp.send_message(message)
        return {"enabled": True, "sent": True}
    except Exception:
        current_app.logger.exception("Appointment confirmation email failed")
        return {"enabled": True, "sent": False}


def send_password_reset_email(recipient, reset_url):
    if not current_app.config["EMAIL_ENABLED"]:
        return False

    host = current_app.config["SMTP_HOST"]
    if not host:
        current_app.logger.error("Password reset email failed: SMTP_HOST is not configured.")
        return False

    message = EmailMessage()
    message["Subject"] = "Reset your MediSlot password"
    message["From"] = current_app.config["SMTP_FROM"] or current_app.config["SMTP_USER"]
    message["To"] = recipient
    message.set_content(
        "A password reset was requested for your MediSlot account.\n\n"
        "Use this link within the next hour to choose a new password:\n"
        "{}\n\n"
        "If you did not request this, you can ignore this email.".format(reset_url)
    )

    try:
        port = current_app.config["SMTP_PORT"]
        if current_app.config["SMTP_USE_TLS"]:
            smtp = smtplib.SMTP(host, port, timeout=10)
        else:
            smtp = smtplib.SMTP(host, port, timeout=10)
        with smtp:
            if current_app.config["SMTP_USE_TLS"]:
                smtp.starttls()
            if current_app.config["SMTP_USER"]:
                smtp.login(
                    current_app.config["SMTP_USER"],
                    current_app.config["SMTP_PASSWORD"],
                )
            smtp.send_message(message)
        return True
    except (OSError, smtplib.SMTPException):
        current_app.logger.exception("Password reset email delivery failed")
        return False
