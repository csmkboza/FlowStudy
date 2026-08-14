import os
import random
from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session
from app.models.otp import OTPCode
import resend

class EmailService:
    @staticmethod
    def generate_otp() -> str:
        """Generates a secure 6-digit OTP."""
        return str(random.randint(100000, 999999))

    @staticmethod
    def create_and_send_otp(db: Session, email: str, purpose: str) -> None:
        db.query(OTPCode).filter(
            OTPCode.email == email,
            OTPCode.purpose == purpose
        ).delete()
        code = EmailService.generate_otp()
        expires = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=15)
        
        new_otp = OTPCode(
            email=email,
            code=code,
            purpose=purpose,
            expires_at=expires
        )
        db.add(new_otp)
        db.commit()
        EmailService._send_api_email(email, code, purpose)

    @staticmethod
    def _send_api_email(to_email: str, otp: str, purpose: str):
        resend.api_key = os.getenv("RESEND_API_KEY")
        
        subject = "FlowStudy: Password Reset Code" if purpose == "reset" else "FlowStudy: Registration Code"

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

        try:
            response = resend.Emails.send({
                "from": "FlowStudy Security <no-reply@flowstudy.co.uk>",
                "to": to_email,
                "subject": subject,
                "html": html_content
            })
            print(f"Email sent successfully! API ID: {response.get('id')}")
        except Exception as e:
            print(f"Failed to send email via Resend: {e}")
            raise e

    @staticmethod
    def send_feedback_email(feedback) -> None:
        """Sends developer feedback containing the user's academic profile."""
        resend.api_key = os.getenv("RESEND_API_KEY")
        
        subject = f"FlowStudy Feedback: {feedback.type}"
        receiver_email = "user-feedback@flowstudy.co.uk"
        
        html_content = f"""
        <html>
            <body style="font-family: sans-serif; background-color: #0f172a; color: #f8fafc; padding: 40px 20px;">
                <div style="max-width: 600px; margin: 0 auto; background-color: #1e293b; padding: 30px; border-radius: 16px; border: 1px solid #334155;">
                    <h2 style="color: #60a5fa; border-bottom: 1px solid #334155; padding-bottom: 10px;">New Developer Feedback</h2>
                    
                    <h3 style="color: #f472b6; margin-top: 20px;">Student Profile</h3>
                    <ul style="color: #cbd5e1; line-height: 1.6;">
                        <li><strong>Name:</strong> {feedback.name}</li>
                        <li><strong>Email:</strong> {feedback.email}</li>
                        <li><strong>University:</strong> {feedback.university_name}</li>
                        <li><strong>Course:</strong> {feedback.course}</li>
                        <li><strong>Level:</strong> {feedback.level}</li>
                    </ul>

                    <h3 style="color: #f472b6; margin-top: 20px;">Feedback Details</h3>
                    <p style="color: #cbd5e1;"><strong>Type:</strong> {feedback.type}</p>
                    <div style="background-color: #0f172a; padding: 15px; border-radius: 8px; margin-top: 10px; border: 1px solid #475569; color: #f8fafc; white-space: pre-wrap;">
                        {feedback.message}
                    </div>
                </div>
            </body>
        </html>
        """

        try:
            response = resend.Emails.send({
                "from": "FlowStudy System <no-reply@flowstudy.co.uk>",
                "to": receiver_email,
                "reply_to": f"{feedback.name} <{feedback.email}>",
                "subject": subject,
                "html": html_content
            })
            print(f"Feedback email sent successfully! API ID: {response.get('id')}")
        except Exception as e:
            print(f"Failed to send feedback email via Resend: {e}")
            raise e