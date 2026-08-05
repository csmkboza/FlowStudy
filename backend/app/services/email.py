import random
from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session
from app.models.otp import OTPCode

class EmailService:
    @staticmethod
    def generate_otp() -> str:
        return str(random.randint(100000, 999999))

    @staticmethod
    def create_and_send_otp(db: Session, email: str, purpose: str) -> None:
        
        db.query(OTPCode).filter(
            OTPCode.email == email,
            OTPCode.purpose == purpose
        ).delete()

        code = EmailService.generate_otp()
        expires = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=10)
        
        new_otp = OTPCode(
            email=email,
            code=code,
            purpose=purpose,
            expires_at=expires
        )
        db.add(new_otp)
        db.commit()

        EmailService._mock_send_email(email, code, purpose)

    @staticmethod
    def _mock_send_email(email: str, code: str, purpose: str):
        print("\n" + "="*50)
        print(f"📧 MOCK EMAIL SENT TO: {email}")
        print(f"🎯 PURPOSE: {purpose.replace('_', ' ').title()}")
        print(f"🔑 OTP CODE: \033[92m{code}\033[0m")
        print("="*50 + "\n")