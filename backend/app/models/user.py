from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.assignment import Assignment
    from app.models.auth_session import AuthSession


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str | None] = mapped_column(String, nullable=True)
    email: Mapped[str] = mapped_column(String, unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    assignments: Mapped[list["Assignment"]] = relationship(
        "Assignment", back_populates="owner"
    )
    canvas_ics_url: Mapped[str | None] = mapped_column(String, nullable=True)
    timetable_ics_url: Mapped[str | None] = mapped_column(String, nullable=True)
    university_name: Mapped[str | None] = mapped_column(String, nullable=True)
    reset_otp: Mapped[str | None] = mapped_column(String, nullable=True)
    reset_otp_expiry: Mapped[int | None] = mapped_column(Integer, nullable=True)
    level: Mapped[int] = mapped_column(
        Integer,
        default=1,
        server_default="1",
        nullable=False,
    )
    xp: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )
    theme: Mapped[str] = mapped_column(
        String,
        default="default",
        server_default="default",
        nullable=False,
    )
    course: Mapped[str | None] = mapped_column(String, nullable=True)
    focus_notes: Mapped[str | None] = mapped_column(Text, nullable=True, default="")
    auth_sessions: Mapped[list["AuthSession"]] = relationship(
        "AuthSession", back_populates="user", cascade="all, delete-orphan"
    )
