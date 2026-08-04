from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.schemas.assignment import StatusEnum
from app.schemas.dashboard import DashboardSummary, DashboardResponse
from app.api.deps import get_current_user
from app.models.user import User
from app.models.assignment import Assignment
from datetime import date, timedelta
from app.services.microsoft_sync import fetch_calendar_events
from app.services.ai_service import chat_with_ai, generate_study_plan
from pydantic import BaseModel

class ChatRequest(BaseModel):
    message: str
    context: str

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

from app.services.ai_context import build_triage_prompt

@router.get("/", response_model=DashboardResponse)
async def get_dashboard_response(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    try:
        calendar_events = await fetch_calendar_events(current_user, db)
    except HTTPException:
        calendar_events = []

    active_assignments = db.query(Assignment).filter(
        Assignment.user_id == current_user.id, 
        Assignment.status != StatusEnum.COMPLETED.value
    ).count()
    
    completed_assignments = db.query(Assignment).filter(
        Assignment.user_id == current_user.id, 
        Assignment.status == StatusEnum.COMPLETED.value
    ).count()
    
    upcoming_deadlines = db.query(Assignment).filter(
        Assignment.user_id == current_user.id,
        Assignment.status != StatusEnum.COMPLETED.value,
        Assignment.deadline >= date.today()
    ).all()

    response_data = DashboardResponse(
        active_assignments=active_assignments,
        completed_assignments=completed_assignments,
        upcoming_deadlines=upcoming_deadlines,
        calendar_events=calendar_events
    )
    
    raw_prompt = build_triage_prompt(response_data)
    
    ai_response = await generate_study_plan(raw_prompt)
    
    response_data.triage_prompt = ai_response
    
    return response_data

@router.post("/chat/")
async def send_chat_message(request: ChatRequest):
    ai_response = await chat_with_ai(request.message, request.context)
    
    return {"reply": ai_response}