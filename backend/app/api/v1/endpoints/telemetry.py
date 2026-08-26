import json
import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.exc import SQLAlchemyError

from app.api import deps
from app.db.database import SessionLocal
from app.models.telemetry import TelemetryEvent
from app.models.user import User

router = APIRouter()
limiter = Limiter(key_func=get_remote_address)

MAX_EVENTS_PER_BATCH = 50
MAX_EVENT_DATA_BYTES = 4 * 1024
MAX_EVENT_DATA_DEPTH = 4
TELEMETRY_RETENTION_DAYS = 90

logger = logging.getLogger(__name__)


def _validate_json_value(value: object, depth: int = 0) -> None:
    if depth > MAX_EVENT_DATA_DEPTH:
        raise ValueError("event_data exceeds the maximum nesting depth")
    if value is None or isinstance(value, bool | int | float):
        return
    if isinstance(value, str):
        if len(value) > 2_000:
            raise ValueError("event_data strings must be at most 2000 characters")
        return
    if isinstance(value, list):
        for item in value:
            _validate_json_value(item, depth + 1)
        return
    if isinstance(value, dict):
        for key, item in value.items():
            if not isinstance(key, str) or len(key) > 64:
                raise ValueError("event_data keys must be strings of at most 64 characters")
            _validate_json_value(item, depth + 1)
        return
    raise ValueError("event_data must contain JSON-compatible values only")


class EventItem(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    event_type: str = Field(
        min_length=1,
        max_length=64,
        pattern=r"^[a-z][a-z0-9_]*$",
    )
    event_data: dict[str, Any] = Field(default_factory=dict)
    timestamp: datetime


    @field_validator("event_data")
    @classmethod
    def validate_event_data(cls, value: dict[str, Any]) -> dict[str, Any]:
        _validate_json_value(value)
        try:
            encoded = json.dumps(
                value,
                allow_nan=False,
                separators=(",", ":"),
            ).encode()
        except (TypeError, ValueError) as error:
            raise ValueError("event_data must be valid JSON") from error
        if len(encoded) > MAX_EVENT_DATA_BYTES:
            raise ValueError(
                f"event_data must be at most {MAX_EVENT_DATA_BYTES} bytes"
            )
        return value

    @field_validator("timestamp")
    @classmethod
    def validate_timestamp(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("timestamp must include a timezone")

        normalized = value.astimezone(UTC)
        now = datetime.now(UTC)
        if normalized < now - timedelta(days=31):
            raise ValueError("timestamp is too old")
        if normalized > now + timedelta(minutes=5):
            raise ValueError("timestamp is in the future")
        return normalized


class BatchTelemetryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    events: list[EventItem] = Field(max_length=MAX_EVENTS_PER_BATCH)


@dataclass(frozen=True)
class TelemetryRecord:
    event_type: str
    event_data: dict[str, Any]
    timestamp: datetime


def persist_telemetry_events(
    user_id: int,
    events: tuple[TelemetryRecord, ...],
) -> None:
    with SessionLocal() as db:
        try:
            retention_cutoff = datetime.now(UTC) - timedelta(
                days=TELEMETRY_RETENTION_DAYS
            )
            db.query(TelemetryEvent).filter(
                TelemetryEvent.user_id == user_id,
                TelemetryEvent.timestamp < retention_cutoff,
            ).delete(synchronize_session=False)

            db.add_all(
                [
                    TelemetryEvent(
                        user_id=user_id,
                        event_type=event.event_type,
                        event_data=event.event_data,
                        timestamp=event.timestamp,
                    )
                    for event in events
                ]
            )
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Telemetry background persistence failed")


@router.post("/batch", status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("12/minute")
async def log_telemetry_batch(
    request: Request,
    payload: BatchTelemetryRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(deps.get_current_user),
):
    if not payload.events:
        return {"status": "empty"}

    records = tuple(
        TelemetryRecord(
            event_type=event.event_type,
            event_data=event.event_data,
            timestamp=event.timestamp,
        )
        for event in payload.events
    )
    background_tasks.add_task(
        persist_telemetry_events,
        current_user.id,
        records,
    )

    return {"status": "accepted", "processed": len(records)}
