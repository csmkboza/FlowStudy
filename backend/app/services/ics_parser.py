import httpx
from icalendar import Calendar
import uuid
import re

class ICSParserService:
    
    @staticmethod
    async def fetch_ics_data(url: str) -> str:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(url)
            response.raise_for_status()
            return response.text

    @staticmethod
    def parse_canvas_assignments(ics_string: str) -> list:
        cal = Calendar.from_ical(ics_string)
        assignments = []
        
        for component in cal.walk('vevent'):
            summary = str(component.get('summary', 'Untitled Assignment'))
            dtstart = component.get('dtstart')
            due_date_str = "2026-08-01"
            if dtstart:
                dt = dtstart.dt
                if hasattr(dt, 'date'):
                    due_date_str = dt.date().isoformat()
                else:
                    due_date_str = dt.isoformat()

            assignments.append({
                "id": str(uuid.uuid4()),
                "title": summary.replace("Assignment: ", "").strip(),
                "course": "University Course", 
                "dueDate": due_date_str,
                "status": "todo",
                "priority": "medium"
            })
            
        return assignments

    @staticmethod
    def parse_timetable_events(ics_string: str) -> list:
        cal = Calendar.from_ical(ics_string)
        events = []
        
        for component in cal.walk('vevent'):
            summary = str(component.get('summary', 'Class'))
            description = str(component.get('description', ''))
            location = str(component.get('location', 'TBD'))
            raw_title = summary.lower()
            raw_location = location.lower()
            raw_description = description.lower()
            
            search_text = raw_title + " " + raw_location + " " + raw_description
            
            if any(kw in search_text for kw in ["seminar", "tutorial", "workshop", "group"]):
                event_type = "Seminar"
                
            elif any(kw in search_text for kw in ["lecture", "theatre", "hall", "auditorium"]):
                event_type = "Lecture"
                
            else:
                event_type = "Lab"
            
            dtstart = component.get('dtstart')
            dtend = component.get('dtend')
            
            if not dtstart or not dtend:
                continue
                
            start_dt = dtstart.dt
            end_dt = dtend.dt
            
            if not hasattr(start_dt, 'hour'):
                continue
                
            event_date = start_dt.date().isoformat() if hasattr(start_dt, 'date') else start_dt.isoformat()[:10]
            clean_title = re.sub(r'^[A-Z0-9-]+\s*-\s*', '', summary)
            
            events.append({
                "id": str(uuid.uuid4()),
                "title": clean_title, 
                "type": event_type,
                "date": event_date,
                "day": start_dt.strftime("%A"),
                "startTime": start_dt.strftime("%H:%M"),
                "endTime": end_dt.strftime("%H:%M"),
                "location": location,
                "professor": "University Staff"
            })
            
        return events