import httpx
from sqlalchemy.orm import Session
from icalendar import Calendar
from app.models.user import User
from app.models.assignment import Assignment


async def fetch_canvas_assignments(user: User, db: Session):
    if not user.canvas_ics_url:
        return []

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(user.canvas_ics_url)
        response.raise_for_status()
    except Exception as e:
        print(f"Failed to fetch Canvas Feed: {e}")
        return []

    try:
        cal = Calendar.from_ical(response.content)
        
        for component in cal.walk('vevent'):
            uid = str(component.get('uid'))
            
            existing = db.query(Assignment).filter(
                Assignment.user_id == user.id, 
                Assignment.canvas_id == uid
            ).first()
            
            if existing:
                continue
            
            title = str(component.get('summary'))
            description = str(component.get('description', 'Synced from Canvas Feed'))
            end_time_prop = component.get('dtend')
            
            if end_time_prop and hasattr(end_time_prop, 'dt'):
                deadline = end_time_prop.dt
                
                new_assignment = Assignment(
                    user_id=user.id,
                    canvas_id=uid,
                    title=title,
                    description=description,
                    module="LJMU Canvas Sync",
                    deadline=deadline
                )
                db.add(new_assignment)
        
        db.commit()
        
    except Exception as e:
        print(f"ICS Parsing or DB Error: {repr(e)}")
        db.rollback()