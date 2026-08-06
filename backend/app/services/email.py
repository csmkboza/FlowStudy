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
        """Internal method to handle Resend API delivery (Bypasses Port 465/587 blocks)."""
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