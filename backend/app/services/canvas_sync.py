from fastapi import HTTPException
import httpx
from sqlalchemy.orm import Session
from icalendar import Calendar
from datetime import datetime
from app.models.user import User
from app.models.assignment import Assignment

# Your private, read-only Canvas feed!
CANVAS_ICS_URL = "https://canvas.ljmu.ac.uk/feeds/calendars/user_PPsTNfe0Yr6LOBbhSBJkW3m9s10mYs7tsXWhRRwV.ics"

async def fetch_canvas_assignments(user: User, db: Session):
    # 1. Fetch the ICS file
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(CANVAS_ICS_URL)
        response.raise_for_status()
    except Exception as e:
        print(f"Failed to fetch Canvas Feed: {e}")
        return # Fail gracefully, don't crash the dashboard

    # 2. Parse the calendar and sync to Database
    try:
        cal = Calendar.from_ical(response.content)
        
        for component in cal.walk('vevent'):
            # The ICS feed provides a unique ID (UID) we can use as the canvas_id
            uid = str(component.get('uid'))
            
            # Check if we already synced this assignment
            existing = db.query(Assignment).filter(
                Assignment.user_id == user.id, 
                Assignment.canvas_id == uid
            ).first()
            
            if existing:
                continue # We already have it, skip to the next one
            
            title = str(component.get('summary'))
            description = str(component.get('description', 'Synced from Canvas Feed'))
            end_time_prop = component.get('dtend')
            
            # Ensure it has a deadline before saving
            if end_time_prop and hasattr(end_time_prop, 'dt'):
                deadline = end_time_prop.dt
                
                new_assignment = Assignment(
                    user_id=user.id,
                    canvas_id=uid,
                    title=title,
                    description=description,
                    module="LJMU Canvas Sync", # ICS doesn't cleanly separate module names
                    deadline=deadline
                )
                db.add(new_assignment)
        
        db.commit()
        
    except Exception as e:
        print(f"ICS Parsing or DB Error: {repr(e)}")
        db.rollback()