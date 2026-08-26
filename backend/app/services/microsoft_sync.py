import logging
from datetime import UTC, date, datetime

import httpx
from icalendar import Calendar
from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.event import CalendarEvent
from app.services.safe_ics_fetch import UnsafeICSURLError, fetch_ics

logger = logging.getLogger(__name__)


async def fetch_calendar_events(
    user: User,
    db: Session,
) -> list[CalendarEvent]:
    timetable_ics_url = user.timetable_ics_url
    if not timetable_ics_url:
        return []

    try:
        ics_data = await fetch_ics(timetable_ics_url)
    except (httpx.HTTPError, UnsafeICSURLError):
        logger.warning("Timetable calendar feed could not be fetched safely")
        return []

    try:
        cal = Calendar.from_ical(ics_data)
        now = datetime.now(UTC)
        events: list[CalendarEvent] = []
        
        for component in cal.walk('vevent'):
            start_prop = component.get('dtstart')
            end_prop = component.get('dtend')
            
            if not start_prop or not hasattr(start_prop, 'dt'):
                continue

            start_time = start_prop.dt
            end_time = end_prop.dt if end_prop and hasattr(end_prop, 'dt') else None

            if type(start_time) is date:
                start_time = datetime.combine(start_time, datetime.min.time()).replace(tzinfo=UTC)
            if type(end_time) is date:
                end_time = datetime.combine(end_time, datetime.min.time()).replace(
                    tzinfo=UTC
                )

            if start_time.tzinfo is None:
                start_time = start_time.replace(tzinfo=UTC)
            if end_time is not None and end_time.tzinfo is None:
                end_time = end_time.replace(tzinfo=UTC)

            if start_time >= now:
                events.append(
                    CalendarEvent(
                        title=str(component.get("summary", "Class")),
                        location=str(component.get("location", "TBD")),
                        start_time=start_time,
                        end_time=end_time,
                    )
                )

        events.sort(key=lambda event: event.start_time)
        
        return events[:10]
        
    except (TypeError, ValueError):
        logger.exception("Timetable calendar parsing failed")
        return []
