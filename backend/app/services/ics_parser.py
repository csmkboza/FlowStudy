import httpx
from icalendar import Calendar
from datetime import datetime, timezone
import uuid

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
        
        days_map = {0: "Monday", 1: "Tuesday", 2: "Wednesday", 3: "Thursday", 4: "Friday", 5: "Saturday", 6: "Sunday"}
        
        for component in cal.walk('vevent'):
            summary = str(component.get('summary', 'Class'))
            location = str(component.get('location', 'TBD'))
            
            dtstart = component.get('dtstart')
            dtend = component.get('dtend')
            
            if not dtstart or not dtend:
                continue
                
            start_dt = dtstart.dt
            end_dt = dtend.dt
            
            if not hasattr(start_dt, 'hour'):
                continue
                
            events.append({
                "id": str(uuid.uuid4()),
                "title": summary,
                "type": "Lecture",
                "day": days_map[start_dt.weekday()],
                "startTime": start_dt.strftime("%H:%M"),
                "endTime": end_dt.strftime("%H:%M"),
                "location": location,
                "professor": "University Staff"
            })
            
        return events