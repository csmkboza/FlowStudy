import hashlib
import hmac
import logging
import os
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from html import escape

import resend
from resend.exceptions import ResendError
from sqlalchemy.orm import Session

from app.core.security import SECRET_KEY
from app.models.otp import OTPCode

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class FeedbackEmailData:
    name: str
    email: str
    feedback_type: str
    message: str
    course: str
    level: int
    university_name: str


class EmailService:
    @staticmethod
    def generate_otp() -> str:
        """Generates a secure 6-digit OTP."""
        return f"{secrets.randbelow(1_000_000):06d}"

    @staticmethod
    def _otp_digest(email: str, purpose: str, code: str) -> str:
        message = f"{email.lower()}:{purpose}:{code}".encode()
        return hmac.new(SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()

    @staticmethod
    def create_and_send_otp(db: Session, email: str, purpose: str) -> None:
        code = EmailService.create_otp(db, email, purpose)
        EmailService._send_api_email(email, code, purpose)

    @staticmethod
    def create_otp(db: Session, email: str, purpose: str) -> str:
        db.query(OTPCode).filter(
            OTPCode.email == email, OTPCode.purpose == purpose
        ).delete()
        code = EmailService.generate_otp()
        expires = datetime.now(UTC).replace(tzinfo=None) + timedelta(minutes=15)

        new_otp = OTPCode(
            email=email,
            code=EmailService._otp_digest(email, purpose, code),
            purpose=purpose,
            expires_at=expires,
        )
        db.add(new_otp)
        db.commit()
        return code

    @staticmethod
    def send_otp_safely(email: str, code: str, purpose: str) -> None:
        try:
            EmailService._send_api_email(email, code, purpose)
        except ResendError:
            logger.error("OTP email delivery failed")

    @staticmethod
    def consume_otp(db: Session, email: str, purpose: str, code: str) -> bool:
        """Validate and consume an OTP, allowing at most five failed attempts."""
        otp_record = (
            db.query(OTPCode)
            .filter(OTPCode.email == email, OTPCode.purpose == purpose)
            .with_for_update()
            .first()
        )

        if not otp_record:
            return False

        if not otp_record.is_valid() or otp_record.failed_attempts >= 5:
            db.delete(otp_record)
            db.commit()
            return False

        supplied_digest = EmailService._otp_digest(email, purpose, code)
        if not hmac.compare_digest(otp_record.code, supplied_digest):
            otp_record.failed_attempts += 1
            if otp_record.failed_attempts >= 5:
                db.delete(otp_record)
            db.commit()
            return False

        db.delete(otp_record)
        db.flush()
        return True

    @staticmethod
    def _send_api_email(to_email: str, otp: str, purpose: str):
        resend.api_key = os.getenv("RESEND_API_KEY")

        if purpose == "reset":
            subject = "FlowStudy: Password Reset Code"
        elif purpose.startswith("edit_account:"):
            subject = "FlowStudy: Account Change Code"
        elif purpose == "delete_account":
            subject = "FlowStudy: Account Deletion Code"
        else:
            subject = "FlowStudy: Registration Code"

        html_content = f"""
        <html>
            <body style="font-family: sans-serif; background-color: #0f172a; color: #f8fafc; padding: 40px 20px; text-align: center;">
                <div style="max-width: 500px; margin: 0 auto; background-color: #1e293b; padding: 30px; border-radius: 16px; border: 1px solid #334155;">
                    <h2 style="color: #60a5fa; margin-bottom: 10px;">FlowStudy</h2>
                    <p style="color: #94a3b8; font-size: 16px;">Your secure one-time passcode is:</p>
                    <div style="background-color: #0f172a; padding: 15px; border-radius: 8px; margin: 20px 0; border: 1px dashed #475569;">
                        <span style="font-size: 32px; font-weight: bold; color: #f472b6; letter-spacing: 4px;">{otp}</span>
                    </div>
                    <p style="color: #64748b; font-size: 12px; margin-top: 30px;">This code expires in 15 minutes. If you did not request this, please ignore this email.</p>
                    <div style="margin-top: 24px; padding-top: 24px; border-top: 1px solid rgba(255,255,255,0.08);">
                        <div style="font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:1px; text-align:center; font-weight:700;">
                            © 2026 FlowStudy.
                        </div>
                        <div style="font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:1px; text-align:center; font-weight:700;">
                            All rights reserved.
                        </div>
                    </div>
                </div>
            </body>
        </html>
        """

        response = resend.Emails.send(
            {
                "from": "FlowStudy Security <no-reply@flowstudy.co.uk>",
                "to": to_email,
                "subject": subject,
                "html": html_content,
            }
        )
        logger.info("OTP email accepted by provider: %s", response.get("id"))

    @staticmethod
    def build_feedback_email_payload(
        feedback: FeedbackEmailData,
    ) -> resend.Emails.SendParams:
        safe_name = escape(feedback.name, quote=True)
        safe_email = escape(feedback.email, quote=True)
        safe_type = escape(feedback.feedback_type, quote=True)
        safe_message = escape(feedback.message, quote=True)
        safe_course = escape(feedback.course, quote=True)
        safe_university = escape(feedback.university_name, quote=True)

        subject_type = " ".join(feedback.feedback_type.split())[:64]
        subject = f"FlowStudy Feedback: {subject_type}"
        receiver_email = "user-feedback@flowstudy.co.uk"

        html_content = f"""
        <html>
            <body style="font-family: sans-serif; background-color: #0f172a; color: #f8fafc; padding: 40px 20px;">
                <div style="max-width: 600px; margin: 0 auto; background-color: #1e293b; padding: 30px; border-radius: 16px; border: 1px solid #334155;">
                    <h2 style="color: #60a5fa; border-bottom: 1px solid #334155; padding-bottom: 10px;">New Developer Feedback</h2>

                    <h3 style="color: #f472b6; margin-top: 20px;">Student Profile</h3>
                    <ul style="color: #cbd5e1; line-height: 1.6;">
                        <li><strong>Name:</strong> {safe_name}</li>
                        <li><strong>Email:</strong> {safe_email}</li>
                        <li><strong>University:</strong> {safe_university}</li>
                        <li><strong>Course:</strong> {safe_course}</li>
                        <li><strong>Level:</strong> {feedback.level}</li>
                    </ul>

                    <h3 style="color: #f472b6; margin-top: 20px;">Feedback Details</h3>
                    <p style="color: #cbd5e1;"><strong>Type:</strong> {safe_type}</p>
                    <div style="background-color: #0f172a; padding: 15px; border-radius: 8px; margin-top: 10px; border: 1px solid #475569; color: #f8fafc; white-space: pre-wrap;">
                        {safe_message}
                    </div>
                </div>
            </body>
        </html>
        """

        return {
            "from": "FlowStudy System <no-reply@flowstudy.co.uk>",
            "to": receiver_email,
            "reply_to": feedback.email,
            "subject": subject,
            "html": html_content,
        }

    @staticmethod
    def send_feedback_email(feedback: FeedbackEmailData) -> None:
        """Sends developer feedback containing the user's academic profile."""
        resend.api_key = os.getenv("RESEND_API_KEY")

        try:
            response = resend.Emails.send(
                EmailService.build_feedback_email_payload(feedback)
            )
            logger.info("Feedback email accepted by provider: %s", response.get("id"))
        except Exception:
            logger.exception("Feedback email delivery failed")
