from datetime import date
from enum import Enum
from pydantic import BaseModel

class StatusEnum(str, Enum):
    PENDING = "PENDING"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"

class PriorityEnum(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"

class AssignmentBase(BaseModel):
    title: str
    description: str
    module: str
    deadline: date
    status: StatusEnum
    priority: PriorityEnum

class AssignmentCreate(AssignmentBase):
    pass

class AssignmentUpdate(AssignmentBase):
    title: str | None = None
    description: str | None = None
    module: str | None = None
    deadline: date | None = None
    status: StatusEnum | None = None
    priority: PriorityEnum | None = None

class AssignmentResponse(AssignmentBase):
    id: int

    class Config:
        from_attributes = True