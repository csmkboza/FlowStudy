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
                        <div style="margin-top:12px; display:flex; gap:8px; justify-content:center;">
                            <a href="https://github.com/csmkboza/" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:8px; padding:8px 12px; color:#cbd5e1; text-decoration:none; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.06); border-radius:12px;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.388.6.113.82-.26.82-.577 0-.285-.01-1.04-.015-2.04-3.338.725-4.042-1.61-4.042-1.61-.546-1.387-1.336-1.757-1.336-1.757-1.09-.745.084-.729.084-.729 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.306 3.495.999.109-.776.417-1.305.76-1.605-2.665-.3-5.467-1.333-5.467-5.93 0-1.31.468-2.382 1.236-3.222-.124-.3-.536-1.52.117-3.176 0 0 1.008-.322 3.3 1.23a11.43 11.43 0 0 1 6.004 0c2.29-1.552 3.296-1.23 3.296-1.23.655 1.656.243 2.876.12 3.176.77.84 1.235 1.912 1.235 3.222 0 4.608-2.807 5.628-5.479 5.922.43.372.823 1.102.823 2.222 0 1.606-.014 2.898-.014 3.292 0 .318.216.69.825.576C20.565 21.797 24 17.298 24 12c0-6.63-5.37-12-12-12z"/></svg>
                                <span style="font-weight:600; font-size:14px; color:#cbd5e1;">GitHub</span>
                            </a>
                            <a href="https://www.linkedin.com/in/kgbozan" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:8px; padding:8px 12px; color:#cbd5e1; text-decoration:none; background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.06); border-radius:12px;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.447 20.452H16.88v-5.569c0-1.328-.024-3.037-1.853-3.037-1.853 0-2.136 1.447-2.136 2.94v5.666H9.326V9h3.425v1.561h.049c.477-.9 1.637-1.85 3.368-1.85 3.602 0 4.266 2.37 4.266 5.456v6.285ZM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125ZM7.116 20.452H3.558V9h3.558v11.452ZM22.225 0H1.771C.792 0 0 .771 0 1.724v20.553C0 23.228.792 24 1.771 24h20.451C23.206 24 24 23.228 24 22.277V1.724C24 .771 23.206 0 22.225 0Z"/></svg>
                                <span style="font-weight:600; font-size:14px; color:#cbd5e1;">LinkedIn</span>
                            </a>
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