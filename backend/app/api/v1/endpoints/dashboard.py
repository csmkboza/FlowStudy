from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.schemas.assignment import StatusEnum
from app.schemas.dashboard import DashboardSummary
from app.api.deps import get_current_user
from app.models.user import User
from app.models.assignment import Assignment
from datetime import date, timedelta

router = APIRouter()

@router.get("/dashboard", response_model=DashboardSummary)
def get_dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    today: date = date.today(),
    next_week: date = date.today() + timedelta(days=7)
):
    total_pending = db.query(Assignment).filter(
        Assignment.user_id == current_user.id,
        Assignment.status != StatusEnum.COMPLETED.value
    ).count()

    urgent_assignments = db.query(Assignment).filter(
        Assignment.user_id == current_user.id,
        Assignment.status != StatusEnum.COMPLETED.value,
        Assignment.deadline >= today,
        Assignment.deadline <= next_week
    ).order_by(Assignment.deadline.asc()).all()

    overdue_assignments = db.query(Assignment).filter(
        Assignment.user_id == current_user.id,
        Assignment.status != StatusEnum.COMPLETED.value,
        Assignment.deadline < today
    ).order_by(Assignment.deadline.asc()).all()

    return DashboardSummary(
        total_pending=total_pending,
        urgent_assignments=urgent_assignments,
        overdue_assignments=overdue_assignments
    )