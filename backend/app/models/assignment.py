from datetime import date

from sqlalchemy import Date, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base
from app.schemas.assignment import PriorityEnum, StatusEnum


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "canvas_id",
            name="uq_assignments_user_canvas_id",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str | None] = mapped_column(String, index=True)
    description: Mapped[str | None] = mapped_column(String)
    module: Mapped[str | None] = mapped_column(String, index=True)
    deadline: Mapped[date | None] = mapped_column(Date)
    status: Mapped[StatusEnum] = mapped_column(
        SQLEnum(StatusEnum, name="statusenum"),
        default=StatusEnum.PENDING,
        nullable=False,
    )
    priority: Mapped[PriorityEnum] = mapped_column(
        SQLEnum(PriorityEnum, name="priorityenum"),
        default=PriorityEnum.MEDIUM,
        nullable=False,
    )
    user_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"))
    owner = relationship("User", back_populates="assignments")
    canvas_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
