from sqlalchemy import Column, Integer, String, DateTime
from app.db.database import Base
from datetime import datetime, timezone, timedelta

class OTPCode(Base):
    __tablename__ = "otp_codes"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, index=True, nullable=False)
    code = Column(String, nullable=False)
    purpose = Column(String, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)

    def is_valid(self):
        now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
        db_time = self.expires_at.replace(tzinfo=None)

        return now_utc < db_time