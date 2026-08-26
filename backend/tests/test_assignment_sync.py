import asyncio
from collections.abc import Generator
from datetime import UTC, date, datetime

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1.endpoints import dashboard
from app.api.v1.endpoints.dashboard import (
    AssignmentStatusUpdate,
    _validated_task_mutations,
    get_dashboard_summary,
    get_live_assignments,
    update_assignment_status,
)
from app.models.assignment import Assignment
from app.models.user import User
from app.schemas.assignment import PriorityEnum, StatusEnum
from app.schemas.dashboard import DashboardResponse
from app.schemas.event import CalendarEvent
from app.services import canvas_sync
from app.services.ai_context import build_triage_prompt
from app.services.ai_service import AIService


def canvas_calendar(
    *,
    summary: str = "Assignment: Secure Systems Report",
    due_date: str = "20260921",
) -> bytes:
    return (
        "BEGIN:VCALENDAR\r\n"
        "VERSION:2.0\r\n"
        "BEGIN:VEVENT\r\n"
        "UID:assignment-84219@canvas.ljmu.ac.uk\r\n"
        f"DTSTART;VALUE=DATE:{due_date}\r\n"
        f"SUMMARY:{summary}\r\n"
        "DESCRIPTION:Submit through Canvas\r\n"
        "CATEGORIES:COMP3020\r\n"
        "END:VEVENT\r\n"
        "END:VCALENDAR\r\n"
    ).encode()


@pytest.fixture
def db_and_users() -> Generator[tuple[Session, User, User]]:
    engine = create_engine("sqlite://")
    User.__table__.create(engine)
    Assignment.__table__.create(engine)
    db = Session(engine)
    owner = User(
        name="Sync Student",
        email="sync.student@example.ac.uk",
        hashed_password="not-used",
        canvas_ics_url="https://canvas.example/student.ics",
    )
    other_user = User(
        name="Other Student",
        email="other.student@example.ac.uk",
        hashed_password="not-used",
    )
    db.add_all([owner, other_user])
    db.commit()
    db.refresh(owner)
    db.refresh(other_user)

    try:
        yield db, owner, other_user
    finally:
        db.close()
        engine.dispose()


def test_canvas_sync_upserts_string_uid_and_preserves_user_state(
    monkeypatch: pytest.MonkeyPatch,
    db_and_users: tuple[Session, User, User],
) -> None:
    db, owner, _ = db_and_users
    current_calendar = canvas_calendar()

    async def fake_fetch(_url: str) -> bytes:
        return current_calendar

    monkeypatch.setattr(canvas_sync, "fetch_ics", fake_fetch)
    first_sync = asyncio.run(canvas_sync.fetch_canvas_assignments(owner, db))

    assert len(first_sync) == 1
    assignment = first_sync[0]
    assert assignment.canvas_id == "assignment-84219@canvas.ljmu.ac.uk"
    assert assignment.module == "COMP3020"
    assert assignment.deadline == date(2026, 9, 21)

    assignment.status = StatusEnum.IN_PROGRESS
    assignment.priority = PriorityEnum.HIGH
    db.commit()
    current_calendar = canvas_calendar(
        summary="Assignment: Revised Secure Systems Report",
        due_date="20260928",
    )

    second_sync = asyncio.run(canvas_sync.fetch_canvas_assignments(owner, db))

    assert db.query(Assignment).count() == 1
    assert second_sync[0].title == "Assignment: Revised Secure Systems Report"
    assert second_sync[0].deadline == date(2026, 9, 28)
    assert second_sync[0].status is StatusEnum.IN_PROGRESS
    assert second_sync[0].priority is PriorityEnum.HIGH


def test_live_assignments_have_stable_persisted_ids(
    monkeypatch: pytest.MonkeyPatch,
    db_and_users: tuple[Session, User, User],
) -> None:
    db, owner, _ = db_and_users

    async def fake_fetch(_url: str) -> bytes:
        return canvas_calendar()

    monkeypatch.setattr(canvas_sync, "fetch_ics", fake_fetch)
    first_response = asyncio.run(get_live_assignments(db, owner))
    second_response = asyncio.run(get_live_assignments(db, owner))

    assert first_response == second_response
    assert first_response[0]["id"] == str(db.query(Assignment).one().id)


def test_failed_feed_refresh_retains_persisted_assignments(
    monkeypatch: pytest.MonkeyPatch,
    db_and_users: tuple[Session, User, User],
) -> None:
    db, owner, _ = db_and_users
    stored = Assignment(
        user_id=owner.id,
        canvas_id="retained-task",
        title="Retained assignment",
        deadline=date(2026, 10, 10),
    )
    db.add(stored)
    db.commit()

    async def unavailable_feed(_url: str) -> bytes:
        raise httpx.ConnectError("feed unavailable")

    monkeypatch.setattr(canvas_sync, "fetch_ics", unavailable_feed)
    assignments = asyncio.run(canvas_sync.fetch_canvas_assignments(owner, db))

    assert [assignment.id for assignment in assignments] == [stored.id]
    assert assignments[0].title == "Retained assignment"


def test_dashboard_date_is_evaluated_for_each_request(
    monkeypatch: pytest.MonkeyPatch,
    db_and_users: tuple[Session, User, User],
) -> None:
    db, owner, _ = db_and_users
    request_dates = iter([date(2026, 8, 25), date(2026, 8, 26)])
    observed = []

    def next_request_date() -> date:
        result = next(request_dates)
        observed.append(result)
        return result

    monkeypatch.setattr(dashboard, "_request_today", next_request_date)
    get_dashboard_summary(db, owner)
    get_dashboard_summary(db, owner)

    assert observed == [date(2026, 8, 25), date(2026, 8, 26)]


def test_triage_prompt_uses_typed_calendar_events() -> None:
    response = DashboardResponse(
        active_assignments=0,
        completed_assignments=0,
        upcoming_deadlines=[],
        calendar_events=[
            CalendarEvent(
                title="Distributed Systems",
                start_time=datetime(2026, 9, 1, 9, tzinfo=UTC),
                end_time=None,
                location="James Parsons Building",
            )
        ],
    )

    prompt = build_triage_prompt(response)

    assert "Distributed Systems" in prompt
    assert "2026-09-01T09:00:00+00:00" in prompt
    assert "James Parsons Building" in prompt


def test_flowmind_context_keeps_persisted_assignment_objects(
    monkeypatch: pytest.MonkeyPatch,
    db_and_users: tuple[Session, User, User],
) -> None:
    db, owner, _ = db_and_users
    owner.canvas_ics_url = None
    assignment = Assignment(
        user_id=owner.id,
        canvas_id="stable-canvas-uid",
        title="Database Coursework",
        description="Coursework",
        module="COMP2010",
        deadline=date(2026, 10, 1),
        status=StatusEnum.PENDING,
        priority=PriorityEnum.MEDIUM,
    )
    db.add(assignment)
    db.commit()
    monkeypatch.setattr(
        AIService,
        "_get_telemetry_insights",
        lambda _user_id, _db: "No telemetry data available yet.",
    )

    context = asyncio.run(AIService.get_dashboard_context(owner, db))

    assert f"ID: {assignment.id}" in context
    assert "Database Coursework" in context
    assert "Status: todo" in context


def test_ai_mutations_are_owned_validated_proposals(
    db_and_users: tuple[Session, User, User],
) -> None:
    db, owner, other_user = db_and_users
    owner_assignment = Assignment(
        user_id=owner.id,
        canvas_id="owner-task",
        title="Owner task",
        deadline=date(2026, 10, 1),
    )
    other_assignment = Assignment(
        user_id=other_user.id,
        canvas_id="other-task",
        title="Other task",
        deadline=date(2026, 10, 2),
    )
    db.add_all([owner_assignment, other_assignment])
    db.commit()

    proposals = _validated_task_mutations(
        [
            {
                "type": "UPDATE_TASK",
                "task_id": str(owner_assignment.id),
                "new_status": "completed",
            },
            {
                "type": "UPDATE_TASK",
                "task_id": str(other_assignment.id),
                "new_status": "completed",
            },
            {
                "type": "UPDATE_TASK",
                "task_id": str(owner_assignment.id),
                "new_status": "deleted",
            },
        ],
        db,
        owner.id,
    )

    assert proposals == [
        {
            "type": "UPDATE_TASK",
            "task_id": str(owner_assignment.id),
            "task_title": "Owner task",
            "new_status": "completed",
        }
    ]
    assert owner_assignment.status is StatusEnum.PENDING
    assert other_assignment.status is StatusEnum.PENDING


def test_status_update_is_validated_and_owner_scoped(
    db_and_users: tuple[Session, User, User],
) -> None:
    db, owner, _ = db_and_users
    assignment = Assignment(
        user_id=owner.id,
        canvas_id="drag-drop-task",
        title="Drag and drop task",
        deadline=date(2026, 11, 1),
    )
    db.add(assignment)
    db.commit()
    db.refresh(assignment)

    result = update_assignment_status(
        assignment.id,
        AssignmentStatusUpdate(status=StatusEnum.COMPLETED),
        db,
        owner,
    )

    assert result == {"id": assignment.id, "status": "completed"}
    assert assignment.status is StatusEnum.COMPLETED
