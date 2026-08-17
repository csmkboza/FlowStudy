from fastapi import APIRouter, Depends, BackgroundTasks
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from datetime import datetime
from app.api import deps
from app.models.telemetry import TelemetryEvent

router = APIRouter()

class EventItem(BaseModel):
    event_type: str
    event_data: Optional[Dict[str, Any]] = {}
    timestamp: datetime

class BatchTelemetryRequest(BaseModel):
    events: List[EventItem]

def bulk_insert_events(db: Session, user_id: int, events: List[EventItem]):
    db_events = [
        TelemetryEvent(
            user_id=user_id,
            event_type=e.event_type,
            event_data=e.event_data,
            timestamp=e.timestamp
        )
        for e in events
    ]
    if db_events:
        db.add_all(db_events)
        db.commit()

@router.post("/batch")
async def log_telemetry_batch(
    payload: BatchTelemetryRequest,
    background_tasks: BackgroundTasks,
    current_user = Depends(deps.get_current_user),
    db: Session = Depends(deps.get_db)
):
    if not payload.events:
        return {"status": "empty"}

    background_tasks.add_task(bulk_insert_events, db, current_user.id, payload.events)
    
    return {"status": "success", "processed": len(payload.events)}