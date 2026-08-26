import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi import BackgroundTasks, HTTPException, Request
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.api.deps import get_current_user
from app.api.v1.endpoints import feedback, telemetry
from app.api.v1.endpoints.feedback import FeedbackRequest
from app.api.v1.endpoints.telemetry import (
    BatchTelemetryRequest,
    EventItem,
    TelemetryRecord,
    persist_telemetry_events,
)
from app.main import app
from app.models.assignment import Assignment  # noqa: F401 - registers User relationship
from app.models.auth_session import (
    AuthSession,  # noqa: F401 - registers User relationship
)
from app.models.telemetry import TelemetryEvent
from app.models.user import User
from app.services.email import EmailService, FeedbackEmailData
from app.services.telemetry_service import (
    build_telemetry_insights,
    calculate_user_health_stats,
    get_user_weak_topics,
)


def telemetry_event(**overrides) -> dict:
    return {
        "event_type": "session_completed",
        "event_data": {"duration_mins": 25},
        "timestamp": datetime.now(UTC),
        **overrides,
    }


def feedback_request(**overrides) -> dict:
    return {
        "type": "Bug Report",
        "message": "The assignment card did not update.",
        "token": "turnstile-token",
        **overrides,
    }


def test_telemetry_batch_and_event_data_are_bounded() -> None:
    event = EventItem(**telemetry_event())

    with pytest.raises(ValidationError, match="at most 50 items"):
        BatchTelemetryRequest(events=[event] * 51)

    with pytest.raises(ValidationError, match="4096 bytes"):
        EventItem(
            **telemetry_event(
                event_data={
                    "first": "a" * 1_500,
                    "second": "b" * 1_500,
                    "third": "c" * 1_500,
                }
            )
        )

    with pytest.raises(ValidationError, match="nesting depth"):
        EventItem(
            **telemetry_event(event_data={"a": {"b": {"c": {"d": {"e": 1}}}}})
        )


def test_telemetry_rejects_invalid_types_timestamps_and_extra_fields() -> None:
    with pytest.raises(ValidationError, match="String should match pattern"):
        EventItem(**telemetry_event(event_type="Invalid Event"))

    with pytest.raises(ValidationError, match="timestamp must include a timezone"):
        EventItem(**telemetry_event(timestamp=datetime.now(UTC).replace(tzinfo=None)))

    with pytest.raises(ValidationError, match="timestamp is too old"):
        EventItem(**telemetry_event(timestamp=datetime.now(UTC) - timedelta(days=32)))

    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        BatchTelemetryRequest(events=[], ignored="value")


def test_telemetry_background_writer_uses_own_session_and_prunes_retention(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = create_engine("sqlite://")
    User.__table__.create(engine)
    TelemetryEvent.__table__.create(engine)
    factory = sessionmaker(bind=engine)
    monkeypatch.setattr(telemetry, "SessionLocal", factory)

    with Session(engine) as db:
        user = User(
            name="Telemetry Student",
            email="telemetry.student@example.ac.uk",
            hashed_password="not-used",
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_id = user.id
        db.add(
            TelemetryEvent(
                user_id=user_id,
                event_type="session_completed",
                event_data={},
                timestamp=datetime.now(UTC) - timedelta(days=91),
            )
        )
        db.commit()

    persist_telemetry_events(
        user_id,
        (
            TelemetryRecord(
                event_type="question_answered",
                event_data={"is_correct": False, "concept": "Recursion"},
                timestamp=datetime.now(UTC),
            ),
        ),
    )

    with Session(engine) as db:
        stored = db.query(TelemetryEvent).all()
        assert len(stored) == 1
        assert stored[0].event_type == "question_answered"
        assert stored[0].event_data == {
            "is_correct": False,
            "concept": "Recursion",
        }

    engine.dispose()


def test_health_and_ai_analytics_ignore_wrong_semantic_types() -> None:
    engine = create_engine("sqlite://")
    User.__table__.create(engine)
    TelemetryEvent.__table__.create(engine)

    with Session(engine) as db:
        user = User(
            name="Analytics Student",
            email="analytics.student@example.ac.uk",
            hashed_password="not-used",
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        db.add_all(
            [
                TelemetryEvent(
                    user_id=user.id,
                    event_type="question_answered",
                    event_data={"is_correct": False, "module": ["not", "a", "label"]},
                    timestamp=datetime.now(UTC),
                ),
                TelemetryEvent(
                    user_id=user.id,
                    event_type="task_completed",
                    event_data={"days_until_deadline": {"unexpected": "object"}},
                    timestamp=datetime.now(UTC),
                ),
            ]
        )
        db.commit()

        health = calculate_user_health_stats(user.id, db)
        insights = build_telemetry_insights(user.id, db)
        topics = get_user_weak_topics(user.id, "Algorithms", db)

        assert health.weak_topics == []
        assert health.task_velocity == "Analyzing..."
        assert "ACADEMIC BEHAVIOR PROFILE" in insights
        assert topics == []

    engine.dispose()


def test_feedback_schema_rejects_unexpected_or_unsafe_context() -> None:
    with pytest.raises(ValidationError, match="Input should be"):
        FeedbackRequest(**feedback_request(type="Urgent Admin Command"))

    with pytest.raises(ValidationError, match="at most 2000 characters"):
        FeedbackRequest(**feedback_request(message="x" * 2_001))

    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        FeedbackRequest(**feedback_request(email="spoofed@example.com"))


def test_feedback_email_escapes_every_user_controlled_html_field() -> None:
    payload = EmailService.build_feedback_email_payload(
        FeedbackEmailData(
            name='<img src=x onerror="alert(1)">',
            email="student@example.ac.uk",
            feedback_type="Bug Report",
            message="<script>alert('message')</script> & details",
            course="CS <Advanced>",
            level=2,
            university_name="Example & University",
        )
    )

    html = payload["html"]
    assert "<script>" not in html
    assert "<img src=" not in html
    assert "&lt;script&gt;" in html
    assert "&lt;img src=x" in html
    assert "Example &amp; University" in html
    assert payload["reply_to"] == "student@example.ac.uk"


def test_feedback_email_profile_is_derived_from_authenticated_user(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def successful_verification(_token: str) -> None:
        return None

    monkeypatch.setattr(feedback, "verify_turnstile", successful_verification)
    background_tasks = BackgroundTasks()
    request = Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/feedback/",
            "headers": [],
            "client": ("127.0.0.1", 1234),
            "scheme": "https",
            "server": ("flowstudy.test", 443),
        }
    )
    current_user = SimpleNamespace(
        name="Database Student",
        email="database.student@example.ac.uk",
        course="Computer Science",
        level=2,
        university_name="Example University",
    )

    result = asyncio.run(
        feedback.submit_feedback.__wrapped__(
            FeedbackRequest(**feedback_request()),
            request,
            background_tasks,
            current_user,
        )
    )

    assert result["status"] == "success"
    assert len(background_tasks.tasks) == 1
    email_data = background_tasks.tasks[0].args[0]
    assert email_data.email == "database.student@example.ac.uk"
    assert email_data.course == "Computer Science"


def test_turnstile_fails_closed_when_secret_is_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(feedback, "TURNSTILE_SECRET_KEY", "")

    with pytest.raises(HTTPException) as unavailable:
        asyncio.run(feedback.verify_turnstile("token"))

    assert unavailable.value.status_code == 503


def test_turnstile_client_does_not_inherit_environment_proxies(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    observed = {}

    class SuccessfulResponse:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict[str, bool]:
            return {"success": True}

    class FakeClient:
        def __init__(self, **kwargs):
            observed.update(kwargs)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def post(self, *_args, **_kwargs):
            return SuccessfulResponse()

    monkeypatch.setattr(feedback, "TURNSTILE_SECRET_KEY", "secret")
    monkeypatch.setattr(feedback.httpx, "AsyncClient", FakeClient)

    asyncio.run(feedback.verify_turnstile("token"))

    assert observed["trust_env"] is False


def test_feedback_endpoint_is_rate_limited() -> None:
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1)
    payload = feedback_request(website_hp="filled-by-bot")

    try:
        with TestClient(app, base_url="https://api.flowstudy.test") as client:
            responses = [
                client.post(
                    "/api/v1/feedback/",
                    json=payload,
                    headers={"Origin": "https://flowstudy.co.uk"},
                )
                for _ in range(4)
            ]
    finally:
        app.dependency_overrides.clear()

    assert [response.status_code for response in responses[:3]] == [200, 200, 200]
    assert responses[3].status_code == 429


def test_telemetry_endpoint_is_rate_limited(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1)
    monkeypatch.setattr(telemetry, "persist_telemetry_events", lambda *_args: None)
    payload = {"events": [telemetry_event(timestamp=datetime.now(UTC).isoformat())]}

    try:
        with TestClient(app, base_url="https://api.flowstudy.test") as client:
            responses = [
                client.post(
                    "/api/v1/telemetry/batch",
                    json=payload,
                    headers={"Origin": "https://flowstudy.co.uk"},
                )
                for _ in range(13)
            ]
    finally:
        app.dependency_overrides.clear()

    assert all(response.status_code == 202 for response in responses[:12])
    assert responses[12].status_code == 429
