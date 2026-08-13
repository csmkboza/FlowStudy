from sqlalchemy import Column, Integer, String, Boolean, Text
from sqlalchemy.orm import relationship
from app.db.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    assignments = relationship("Assignment", back_populates="owner")
    canvas_ics_url = Column(String, nullable=True)
    timetable_ics_url = Column(String, nullable=True)
    university_name = Column(String, nullable=True)
    reset_otp = Column(String, nullable=True)
    reset_otp_expiry = Column(Integer, nullable=True)
    level = Column(Integer, default=1)
    xp = Column(Integer, default=0)
    theme = Column(String, default="default")
    course = Column(String, nullable=True)
    focus_notes = Column(Text, nullable=True, default="")