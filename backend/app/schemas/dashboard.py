from pydantic import BaseModel
from typing import List
from app.schemas.assignment import AssignmentResponse

class DashboardSummary(BaseModel):
    total_pending: int
    urgent_assignments: List[AssignmentResponse] # Due in the next 7 days
    overdue_assignments: List[AssignmentResponse]

class DashboardResponse(BaseModel):
    active_assignments: int
    completed_assignments: int
    upcoming_deadlines: list
    calendar_events: list
    triage_prompt: str = ""