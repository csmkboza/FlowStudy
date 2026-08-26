import logging
from dataclasses import asdict, dataclass
from datetime import date, datetime

import httpx
from icalendar import Calendar
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.assignment import Assignment
from app.models.user import User
from app.schemas.assignment import PriorityEnum, StatusEnum
from app.services.safe_ics_fetch import UnsafeICSURLError, fetch_ics

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class CanvasAssignmentRecord:
    canvas_id: str
    title: str
    description: str
    module: str
    deadline: date


def _calendar_date(value: object) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return None


def parse_canvas_assignment_records(
    ics_data: bytes | str,
) -> list[CanvasAssignmentRecord]:
    calendar = Calendar.from_ical(ics_data)
    records: dict[str, CanvasAssignmentRecord] = {}

    for component in calendar.walk("vevent"):
        uid_property = component.get("uid")
        if uid_property is None:
            continue

        canvas_id = str(uid_property).strip()
        if not canvas_id:
            continue

        due_property = component.get("dtstart") or component.get("dtend")
        if due_property is None or not hasattr(due_property, "dt"):
            continue

        deadline = _calendar_date(due_property.dt)
        if deadline is None:
            continue

        category_property = component.get("categories")
        categories = getattr(category_property, "cats", None)
        module = str(categories[0]).strip() if categories else "Canvas"
        title = str(component.get("summary") or "Untitled assignment").strip()
        description = str(
            component.get("description") or "Synced from Canvas feed"
        ).strip()

        records[canvas_id] = CanvasAssignmentRecord(
            canvas_id=canvas_id,
            title=title,
            description=description,
            module=module,
            deadline=deadline,
        )

    return list(records.values())


def _stored_assignments(user_id: int, db: Session) -> list[Assignment]:
    return (
        db.query(Assignment)
        .filter(Assignment.user_id == user_id)
        .order_by(Assignment.deadline.asc(), Assignment.id.asc())
        .all()
    )


def assignment_board_items(
    assignments: list[Assignment],
) -> list[dict[str, str]]:
    return [
        {
            "id": str(assignment.id),
            "course": assignment.module or "Canvas",
            "title": assignment.title or "Untitled assignment",
            "dueDate": assignment.deadline.isoformat(),
            "status": assignment.status.value,
            "priority": assignment.priority.value,
        }
        for assignment in assignments
        if assignment.deadline is not None
    ]


def _upsert_records(
    user_id: int,
    records: list[CanvasAssignmentRecord],
    db: Session,
) -> None:
    if not records:
        return

    rows = [
        {
            **asdict(record),
            "user_id": user_id,
            "status": StatusEnum.PENDING,
            "priority": PriorityEnum.MEDIUM,
        }
        for record in records
    ]
    dialect = db.get_bind().dialect.name

    if dialect == "postgresql":
        postgresql_statement = postgresql_insert(Assignment).values(rows)
        postgresql_statement = postgresql_statement.on_conflict_do_update(
            constraint="uq_assignments_user_canvas_id",
            set_={
                "title": postgresql_statement.excluded.title,
                "description": postgresql_statement.excluded.description,
                "module": postgresql_statement.excluded.module,
                "deadline": postgresql_statement.excluded.deadline,
            },
        )
        db.execute(postgresql_statement)
        return

    if dialect == "sqlite":
        sqlite_statement = sqlite_insert(Assignment).values(rows)
        sqlite_statement = sqlite_statement.on_conflict_do_update(
            index_elements=[Assignment.user_id, Assignment.canvas_id],
            set_={
                "title": sqlite_statement.excluded.title,
                "description": sqlite_statement.excluded.description,
                "module": sqlite_statement.excluded.module,
                "deadline": sqlite_statement.excluded.deadline,
            },
        )
        db.execute(sqlite_statement)
        return

    for row in rows:
        existing = (
            db.query(Assignment)
            .filter(
                Assignment.user_id == user_id,
                Assignment.canvas_id == row["canvas_id"],
            )
            .first()
        )
        if existing is None:
            db.add(Assignment(**row))
            continue

        existing.title = row["title"]
        existing.description = row["description"]
        existing.module = row["module"]
        existing.deadline = row["deadline"]


async def fetch_canvas_assignments(user: User, db: Session) -> list[Assignment]:
    user_id = user.id
    canvas_ics_url = user.canvas_ics_url
    if not canvas_ics_url:
        return _stored_assignments(user_id, db)

    try:
        ics_data = await fetch_ics(canvas_ics_url)
        records = parse_canvas_assignment_records(ics_data)
        _upsert_records(user_id, records, db)
        db.commit()
    except (httpx.HTTPError, UnsafeICSURLError):
        logger.warning("Canvas calendar feed could not be fetched safely")
    except (SQLAlchemyError, TypeError, ValueError):
        logger.exception("Canvas calendar parsing or persistence failed")
        db.rollback()

    return _stored_assignments(user_id, db)
