import httpx
from icalendar import Calendar
from datetime import datetime, timezone, date
from app.models.user import User
from sqlalchemy.orm import Session

TIMETABLE_ICS_URL = "https://mytimetable.ljmu.ac.uk/api/calendar/feed?pn=1181039&md=5fa538dcf68e2b336730e7b2699d8cd94e736074"

async def fetch_calendar_events(user: User, db: Session):
    """
    Bypasses Microsoft Graph API and fetches classes directly from the LJMU timetable.
    """
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(TIMETABLE_ICS_URL)
        response.raise_for_status()
    except Exception as e:
        print(f"Failed to fetch Timetable Feed: {e}")
        return []

    events = []
    now = datetime.now(timezone.utc)

    try:
        cal = Calendar.from_ical(response.content)
        
        for component in cal.walk('vevent'):
            start_prop = component.get('dtstart')
            end_prop = component.get('dtend')
            
            if not start_prop or not hasattr(start_prop, 'dt'):
                continue

            start_time = start_prop.dt
            end_time = end_prop.dt if end_prop and hasattr(end_prop, 'dt') else None

            if type(start_time) is date:
                start_time = datetime.combine(start_time, datetime.min.time()).replace(tzinfo=timezone.utc)
            
            if start_time.tzinfo is None:
                start_time = start_time.replace(tzinfo=timezone.utc)
            
            if start_time >= now:
                events.append({
                    "title": str(component.get('summary', 'Class')),
                    "location": str(component.get('location', 'TBD')),
                    "start_time": start_time.isoformat(),
                    "end_time": end_time.isoformat() if end_time else None,
                })
        
        events.sort(key=lambda x: x["start_time"])
        
        return events[:10]
        
    except Exception as e:
        print(f"Timetable Parsing Error: {repr(e)}")
        return []