from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.api.deps import get_current_user, get_db
from app.models.user import User
from app.services.ics_parser import ICSParserService

router = APIRouter()

@router.get("/assignments/live")
async def get_live_assignments(current_user: User = Depends(get_current_user)):
    if not current_user.canvas_ics_url:
        return []
        
    try:
        raw_ics = await ICSParserService.fetch_ics_data(current_user.canvas_ics_url)
        parsed_data = ICSParserService.parse_canvas_assignments(raw_ics)
        return parsed_data
    except Exception as e:
        print(f"Error fetching Canvas ICS: {e}")
        raise HTTPException(status_code=500, detail="Failed to sync with Canvas")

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