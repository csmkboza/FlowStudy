from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy import String, cast
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.universities import UK_UNIVERSITIES
from app.db.database import get_db
from app.models.assignment import Assignment
from app.models.database import ChatMessage
from app.models.user import User
from app.schemas.assignment import StatusEnum
from app.schemas.dashboard import DashboardResponse, DashboardSummary
from app.services.ai_context import build_triage_prompt
from app.services.ai_service import AIService
from app.services.canvas_sync import fetch_canvas_assignments
from app.services.ics_parser import ICSParserService
from app.services.microsoft_sync import fetch_calendar_events
from app.services.telemetry_service import calculate_user_health_stats

class ChatRequest(BaseModel):
    message: str
    context: str

router = APIRouter()
limiter = Limiter(key_func=get_remote_address)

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

@router.get("/", response_model=DashboardResponse)
async def get_dashboard_response(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    x_client_has_triage: str = Header("false")
):
    await fetch_canvas_assignments(current_user, db)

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

    uni_data = next((u for u in UK_UNIVERSITIES if u["name"] == current_user.university_name), None)
    
    ui_settings = {
        "lms_name": uni_data["lms_name"] if uni_data and "lms_name" in uni_data else "LMS",
        "lms_placeholder": uni_data["lms_placeholder"] if uni_data and "lms_placeholder" in uni_data else "https://your-uni.instructure.com/feeds/...",
        "timetable_placeholder": uni_data["timetable_placeholder"] if uni_data and "timetable_placeholder" in uni_data else "https://timetable.your-uni.ac.uk/api/..."
    }

    health_stats = calculate_user_health_stats(current_user.id, db)

    response_data = DashboardResponse(
        active_assignments=active_assignments,
        completed_assignments=completed_assignments,
        upcoming_deadlines=upcoming_deadlines,
        calendar_events=calendar_events,
        ui_settings=ui_settings,
        university_name=current_user.university_name,
        user_name=current_user.name,
        user_email=current_user.email,
        canvas_linked=bool(current_user.canvas_ics_url),
        timetable_linked=bool(current_user.timetable_ics_url),
        health_stats=health_stats
    )
    
    raw_prompt = build_triage_prompt(response_data)
    
    last_ai_message = db.query(ChatMessage).filter(
        ChatMessage.user_id == current_user.id,
        ChatMessage.role == "ai"
    ).order_by(ChatMessage.created_at.desc()).first()

    needs_new_briefing = False
    is_workload_empty = (active_assignments == 0 and len(calendar_events) == 0)

    if x_client_has_triage.lower() == "false":
        if not last_ai_message:
            needs_new_briefing = True
        else:
            days_since_last = (date.today() - last_ai_message.created_at.date()).days
            
            if days_since_last >= 3:
                if is_workload_empty:
                    # FIX: Fallback to "" to prevent a 500 server crash if content is null
                    if "<!-- EMPTY_STATE -->" not in (last_ai_message.content or ""):
                        needs_new_briefing = True
                else:
                    needs_new_briefing = True

    if not needs_new_briefing:
        response_data.triage_prompt = None
    else:
        ai_response = await AIService.generate_study_plan(raw_prompt)
        
        if is_workload_empty:
            ai_response += "\n<!-- EMPTY_STATE -->"
            
        response_data.triage_prompt = ai_response
        
        new_msg = ChatMessage(user_id=current_user.id, role="ai", content=ai_response)
        db.add(new_msg)
        db.commit()
    
    return response_data

@router.get("/assignments/live")
async def get_live_assignments(current_user: User = Depends(get_current_user)):
    if not current_user.canvas_ics_url:
        return []
        
    try:
        raw_ics = await ICSParserService.fetch_ics_data(current_user.canvas_ics_url)
        parsed_data = ICSParserService.parse_canvas_assignments(raw_ics)
        return parsed_data
    except Exception as e:
        print(f"Error fetching Assignments ICS: {e}")
        raise HTTPException(status_code=500, detail="Failed to sync with Assignments Feed")

@router.get("/timetable/live")
async def get_live_timetable(current_user: User = Depends(get_current_user)):
    if not current_user.timetable_ics_url:
        return []
        
    try:
        raw_ics = await ICSParserService.fetch_ics_data(current_user.timetable_ics_url)
        parsed_data = ICSParserService.parse_timetable_events(raw_ics)
        return parsed_data
    except Exception as e:
        print(f"Error fetching Timetable ICS: {e}")
        raise HTTPException(status_code=500, detail="Failed to sync with University Timetable")

@router.post("/chat/")
@limiter.limit("10/minute")
async def send_chat_message(
    request: Request,
    chat_request: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    user_msg = ChatMessage(user_id=current_user.id, role="user", content=chat_request.message)
    db.add(user_msg)
    db.commit()

    recent_history = db.query(ChatMessage).filter(
        ChatMessage.user_id == current_user.id
    ).order_by(ChatMessage.created_at.desc()).limit(6).all()
    
    recent_history.reverse()
    
    transcript = "RECENT CONVERSATION HISTORY:\n"
    for msg in recent_history:
        if msg.id != user_msg.id:
            transcript += f"{msg.role.upper()}: {msg.content}\n\n"
            
    full_prompt = f"{transcript}\n\nCURRENT USER MESSAGE: {chat_request.message}"
    if len(recent_history) <= 1:
        full_prompt = chat_request.message
    
    payload = await AIService.generate_chat_response(current_user, db, full_prompt)

    if payload.get("mutations"):
        for mutation in payload["mutations"]:
            if mutation["type"] == "UPDATE_TASK":
                task_id = mutation["task_id"]
                new_status = mutation["new_status"]
                
                assignment = db.query(Assignment).filter(
                    cast(Assignment.id, String) == str(task_id),
                    Assignment.user_id == current_user.id
                ).first()
                
                if assignment:
                    assignment.status = new_status
                    db.commit()

    ai_msg = ChatMessage(user_id=current_user.id, role="ai", content=payload["reply"])
    db.add(ai_msg)
    db.commit()
    
    return payload

@router.get("/chat/history")
def get_chat_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    messages = db.query(ChatMessage).filter(
        ChatMessage.user_id == current_user.id
    ).order_by(ChatMessage.created_at.asc()).all()
    
    return [{"role": msg.role, "content": msg.content} for msg in messages]

@router.patch("/assignments/{assignment_id}/complete")
def complete_assignment(
    assignment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    assignment = db.query(Assignment).filter(
        Assignment.id == assignment_id,
        Assignment.user_id == current_user.id
    ).first()

    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")

    assignment.status = StatusEnum.COMPLETED.value
    db.commit()
    
    return {"message": "Success"}

@router.delete("/chat/history")
def clear_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> Any:
    try:
        db.query(ChatMessage).filter(ChatMessage.user_id == current_user.id).delete()
        db.commit()
        
        return {"detail": "Chat history cleared successfully."}
        
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=500, 
            detail="An error occurred while clearing chat history."
        )