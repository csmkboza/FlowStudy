import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.user import User
from app.services.canvas_sync import assignment_board_items, fetch_canvas_assignments
from app.services.ics_parser import ICSParserService
from app.services.safe_ics_fetch import UnsafeICSURLError

router = APIRouter()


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
