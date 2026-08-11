import httpx
from icalendar import Calendar
import uuid
import re

class ICSParserService:

    @staticmethod
    def _clean_person_name(value: object) -> str | None:
        name = str(value).replace("\\,", ",").replace("\\;", ";").strip()
        if name.lower().startswith("mailto:"):
            return None
        if not name or name.lower() in {"staff", "university staff", "tba", "tbc"}:
            return None
        return name

    @staticmethod
    def _extract_professor_name(component: object, description: str) -> str:
        # Staff details are commonly stored as CN parameters on ORGANIZER,
        # ATTENDEE, or provider-specific X-* properties.
        properties = component.items() if hasattr(component, "items") else []
        for _, property_value in properties:
            values = property_value if isinstance(property_value, list) else [property_value]
            for value in values:
                params = getattr(value, "params", {})
                name = next(
                    (param_value for param_name, param_value in params.items() if str(param_name).lower() == "cn"),
                    None,
                )
                cleaned_name = ICSParserService._clean_person_name(name) if name else None
                if cleaned_name:
                    return cleaned_name

        # Some university feeds put the staff label in DESCRIPTION, with escaped
        # line breaks or a separator other than a colon.
        text_values = [description]
        for property_name, property_value in properties:
            if str(property_name).upper() in {"DESCRIPTION", "COMMENT", "CONTACT", "RESOURCES", "X-ALT-DESC"}:
                text_values.append(str(property_value))
        searchable_text = "\n".join(text_values).replace("\\n", "\n").replace("\\N", "\n")
        staff_match = re.search(
            r"(?im)(?:^|[\n;])\s*(?:staff(?:\s+member)?|instructor|teacher|lecturer|professor|tutor)"
            r"\s*(?::|=|-)\s*(.+?)\s*$",
            searchable_text,
        )
        if staff_match:
            cleaned_name = ICSParserService._clean_person_name(staff_match.group(1))
            if cleaned_name:
                return cleaned_name

        return "University Staff"
    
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
            
            professor_name = ICSParserService._extract_professor_name(component, description)
            
            events.append({
                "id": str(uuid.uuid4()),
                "title": clean_title, 
                "type": event_type,
                "date": event_date,
                "day": start_dt.strftime("%A"),
                "startTime": start_dt.strftime("%H:%M"),
                "endTime": end_dt.strftime("%H:%M"),
                "location": location,
                "professor": professor_name
            })
            
        return events