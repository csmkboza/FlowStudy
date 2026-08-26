from pydantic import BaseModel, ConfigDict, Field

from app.schemas.assignment import AssignmentResponse
from app.schemas.event import CalendarEvent


class HealthStats(BaseModel):
    focus_stamina: int = 0
    weak_topics: list[str] = Field(default_factory=list)
    task_velocity: str = "Analyzing..."
    current_streak: int = 0
    active_days_this_week: int = 0


class DashboardSummary(BaseModel):
    total_pending: int
    urgent_assignments: list[AssignmentResponse]  # Due in the next 7 days
    overdue_assignments: list[AssignmentResponse]


class DashboardResponse(BaseModel):
    active_assignments: int
    completed_assignments: int
    upcoming_deadlines: list[AssignmentResponse]
    calendar_events: list[CalendarEvent]
    triage_prompt: str | None = None
    ui_settings: dict | None = None
    university_name: str | None = None
    user_name: str | None = None
    user_email: str | None = None
    canvas_linked: bool = False
    timetable_linked: bool = False
    health_stats: HealthStats | None = None
    model_config = ConfigDict(from_attributes=True)
