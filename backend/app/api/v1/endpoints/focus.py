from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.focus_session import FocusSession
from app.models.user import User
from app.services.xp import apply_xp

router = APIRouter()

FOCUS_DURATION_SECONDS = 25 * 60
FOCUS_XP = 15


class FocusSessionStarted(BaseModel):
    session_id: UUID
    duration_seconds: int
    started_at: datetime


class FocusSessionCompleted(BaseModel):
    xp_awarded: int
    level: int
    xp: int
    title: str


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


@router.post("/sessions", response_model=FocusSessionStarted, status_code=201)
def start_focus_session(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(User).filter(User.id == current_user.id).with_for_update().one()
    db.query(FocusSession).filter(
        FocusSession.user_id == current_user.id,
        FocusSession.status == "active",
    ).update({FocusSession.status: "abandoned"}, synchronize_session=False)

    focus_session = FocusSession(
        id=str(uuid4()),
        user_id=current_user.id,
        duration_seconds=FOCUS_DURATION_SECONDS,
    )
    db.add(focus_session)
    db.commit()
    db.refresh(focus_session)
    return FocusSessionStarted(
        session_id=UUID(focus_session.id),
        duration_seconds=focus_session.duration_seconds,
        started_at=focus_session.started_at,
    )


@router.post(
    "/sessions/{session_id}/complete",
    response_model=FocusSessionCompleted,
)
def complete_focus_session(
    session_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    focus_session = (
        db.query(FocusSession)
        .filter(
            FocusSession.id == str(session_id),
            FocusSession.user_id == current_user.id,
        )
        .with_for_update()
        .first()
    )
    if not focus_session:
        raise HTTPException(status_code=404, detail="Focus session not found")

    locked_user = (
        db.query(User).filter(User.id == current_user.id).with_for_update().one()
    )
    if focus_session.status == "completed":
        xp_state = apply_xp(locked_user, 0)
        return FocusSessionCompleted(
            xp_awarded=focus_session.xp_awarded,
            level=xp_state.level,
            xp=xp_state.xp,
            title=xp_state.title,
        )
    if focus_session.status != "active":
        raise HTTPException(status_code=409, detail="Focus session is not active")

    elapsed = (datetime.now(UTC) - _as_utc(focus_session.started_at)).total_seconds()
    if elapsed < focus_session.duration_seconds:
        remaining = max(1, int(focus_session.duration_seconds - elapsed))
        raise HTTPException(
            status_code=409,
            detail=f"Focus session has {remaining} seconds remaining",
        )

    xp_state = apply_xp(locked_user, FOCUS_XP)
    focus_session.status = "completed"
    focus_session.completed_at = datetime.now(UTC)
    focus_session.xp_awarded = FOCUS_XP
    db.commit()
    return FocusSessionCompleted(
        xp_awarded=FOCUS_XP,
        level=xp_state.level,
        xp=xp_state.xp,
        title=xp_state.title,
    )


@router.delete("/sessions/{session_id}", status_code=204)
def abandon_focus_session(
    session_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    focus_session = (
        db.query(FocusSession)
        .filter(
            FocusSession.id == str(session_id),
            FocusSession.user_id == current_user.id,
        )
        .with_for_update()
        .first()
    )
    if not focus_session:
        raise HTTPException(status_code=404, detail="Focus session not found")
    if focus_session.status == "active":
        focus_session.status = "abandoned"
        db.commit()
