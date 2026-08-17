from typing import List, Optional
from pydantic import BaseModel
from app.schemas.assignment import AssignmentResponse
from app.schemas.event import CalendarEvent

class HealthStats(BaseModel):
    focus_stamina: int = 0
    weak_topics: List[str] = []
    task_velocity: str = "Analyzing..."
    current_streak: int = 0
    active_days_this_week: int = 0

class DashboardSummary(BaseModel):
    total_pending: int
    urgent_assignments: List[AssignmentResponse] # Due in the next 7 days
    overdue_assignments: List[AssignmentResponse]

class DashboardResponse(BaseModel):
    active_assignments: int
    completed_assignments: int
    upcoming_deadlines: List[AssignmentResponse]
    calendar_events: List[CalendarEvent]
    triage_prompt: Optional[str] = None
    ui_settings: Optional[dict] = None
    university_name: Optional[str] = None
    user_name: Optional[str] = None
    user_email: Optional[str] = None
    canvas_linked: bool = False
    timetable_linked: bool = False
    health_stats: Optional[HealthStats] = None

    class Config:
        from_attributes = True