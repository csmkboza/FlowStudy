from datetime import datetime

from pydantic import BaseModel, ConfigDict


class CalendarEvent(BaseModel):
    id: str | None = None
    title: str
    start_time: datetime
    end_time: datetime | None = None
    location: str | None = None
    description: str | None = None
    model_config = ConfigDict(from_attributes=True)
