from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.universities import UK_UNIVERSITIES
from app.db.database import get_db
from app.models.assignment import Assignment
from app.models.database import ChatMessage
from app.models.user import User
from app.schemas.assignment import AssignmentResponse, StatusEnum
from app.schemas.dashboard import DashboardResponse, DashboardSummary
from app.services.ai_context import build_triage_prompt
from app.services.ai_service import AIService
from app.services.canvas_sync import assignment_board_items, fetch_canvas_assignments
from app.services.ics_parser import ICSParserService
from app.services.microsoft_sync import fetch_calendar_events
from app.services.safe_ics_fetch import UnsafeICSURLError
from app.services.telemetry_service import calculate_user_health_stats


class ChatRequest(BaseModel):
    message: str
    context: str


class AssignmentStatusUpdate(BaseModel):
    status: StatusEnum


router = APIRouter()
limiter = Limiter(key_func=get_remote_address)


def _request_today() -> date:
    return datetime.now(UTC).date()


def _assignment_responses(
    assignments: list[Assignment],
) -> list[AssignmentResponse]:
    return [AssignmentResponse.model_validate(assignment) for assignment in assignments]


def _validated_task_mutations(
    mutations: object,
    db: Session,
    user_id: int,
) -> list[dict[str, str]]:
    if not isinstance(mutations, list):
        return []

    proposals = []
    for mutation in mutations:
        if not isinstance(mutation, dict) or mutation.get("type") != "UPDATE_TASK":
            continue

        try:
            task_id = int(mutation["task_id"])
            status = StatusEnum(mutation["new_status"])
        except (KeyError, TypeError, ValueError):
            continue

        assignment = (
            db.query(Assignment)
            .filter(
                Assignment.id == task_id,
                Assignment.user_id == user_id,
            )
            .first()
        )
        if assignment is None:
            continue

        proposals.append(
            {
                "type": "UPDATE_TASK",
                "task_id": str(task_id),
                "task_title": assignment.title or "Untitled assignment",
                "new_status": status.value,
            }
        )

    return proposals


@router.get("/dashboard", response_model=DashboardSummary)
def get_dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    today = _request_today()
    next_week = today + timedelta(days=7)
    total_pending = db.query(Assignment).filter(
        Assignment.user_id == current_user.id,
        Assignment.status != StatusEnum.COMPLETED,
    ).count()

    urgent_assignments = db.query(Assignment).filter(
        Assignment.user_id == current_user.id,
        Assignment.status != StatusEnum.COMPLETED,
        Assignment.deadline >= today,
        Assignment.deadline <= next_week
    ).order_by(Assignment.deadline.asc()).all()

    overdue_assignments = db.query(Assignment).filter(
        Assignment.user_id == current_user.id,
        Assignment.status != StatusEnum.COMPLETED,
        Assignment.deadline < today
    ).order_by(Assignment.deadline.asc()).all()

    return DashboardSummary(
        total_pending=total_pending,
        urgent_assignments=_assignment_responses(urgent_assignments),
        overdue_assignments=_assignment_responses(overdue_assignments),
    )

@router.get("/", response_model=DashboardResponse)
async def get_dashboard_response(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    x_client_has_triage: str = Header("false")
):
    today = _request_today()
    await fetch_canvas_assignments(current_user, db)

    try:
        calendar_events = await fetch_calendar_events(current_user, db)
    except HTTPException:
        calendar_events = []

    active_assignments = db.query(Assignment).filter(
        Assignment.user_id == current_user.id, 
        Assignment.status != StatusEnum.COMPLETED,
    ).count()
    
    completed_assignments = db.query(Assignment).filter(
        Assignment.user_id == current_user.id, 
        Assignment.status == StatusEnum.COMPLETED,
    ).count()
    
    upcoming_deadlines = db.query(Assignment).filter(
        Assignment.user_id == current_user.id,
        Assignment.status != StatusEnum.COMPLETED,
        Assignment.deadline >= today,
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
        upcoming_deadlines=_assignment_responses(upcoming_deadlines),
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
        if not last_ai_message or last_ai_message.created_at is None:
            needs_new_briefing = True
        else:
            days_since_last = (today - last_ai_message.created_at.date()).days
            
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
async def get_live_assignments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    assignments = await fetch_canvas_assignments(current_user, db)
    return assignment_board_items(assignments)

@router.get("/timetable/live")
async def get_live_timetable(current_user: User = Depends(get_current_user)):
    if not current_user.timetable_ics_url:
        return []
        
    try:
        raw_ics = await ICSParserService.fetch_ics_data(current_user.timetable_ics_url)
        parsed_data = ICSParserService.parse_timetable_events(raw_ics)
        return parsed_data
    except (httpx.HTTPError, UnsafeICSURLError, TypeError, ValueError) as error:
        raise HTTPException(
            status_code=500,
            detail="Failed to sync with University Timetable",
        ) from error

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
            transcript += f"{(msg.role or 'unknown').upper()}: {msg.content or ''}\n\n"
            
    full_prompt = f"{transcript}\n\nCURRENT USER MESSAGE: {chat_request.message}"
    if len(recent_history) <= 1:
        full_prompt = chat_request.message
    
    payload = await AIService.generate_chat_response(current_user, db, full_prompt)

    payload["mutations"] = _validated_task_mutations(
        payload.get("mutations"),
        db,
        current_user.id,
    )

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

    assignment.status = StatusEnum.COMPLETED
    db.commit()
    
    return {"message": "Success"}


@router.patch("/assignments/{assignment_id}/status")
def update_assignment_status(
    assignment_id: int,
    update: AssignmentStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    assignment = (
        db.query(Assignment)
        .filter(
            Assignment.id == assignment_id,
            Assignment.user_id == current_user.id,
        )
        .first()
    )
    if assignment is None:
        raise HTTPException(status_code=404, detail="Assignment not found")

    assignment.status = update.status
    db.commit()
    db.refresh(assignment)
    return {
        "id": assignment.id,
        "status": assignment.status.value,
    }

@router.delete("/chat/history")
def clear_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> Any:
    try:
        db.query(ChatMessage).filter(ChatMessage.user_id == current_user.id).delete()
        db.commit()
        
        return {"detail": "Chat history cleared successfully."}
        
    except SQLAlchemyError as error:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="An error occurred while clearing chat history.",
        ) from error
