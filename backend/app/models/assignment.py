from sqlalchemy import Column, ForeignKey, Integer, String, Date, Enum as SQLEnum
from sqlalchemy.orm import relationship
from app.db.database import Base
from app.schemas.assignment import StatusEnum, PriorityEnum

class Assignment(Base):
    __tablename__ = "assignments"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, index=True)
    description = Column(String)
    module = Column(String, index=True)
    deadline = Column(Date)
    status = Column(SQLEnum(StatusEnum), default=StatusEnum.PENDING)
    priority = Column(SQLEnum(PriorityEnum), default=PriorityEnum.MEDIUM)
    user_id = Column(Integer, ForeignKey("users.id"))
    owner = relationship("User", back_populates="assignments")
    canvas_id = Column(Integer, nullable=True, index=True)