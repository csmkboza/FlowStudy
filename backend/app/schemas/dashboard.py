from pydantic import BaseModel
from typing import List
from app.schemas.assignment import AssignmentResponse

class DashboardSummary(BaseModel):
    total_pending: int
    urgent_assignments: List[AssignmentResponse] # Due in the next 7 days
    overdue_assignments: List[AssignmentResponse]