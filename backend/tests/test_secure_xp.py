import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1.endpoints.challenge import (
    answer_challenge_question,
    generate_challenge,
)
from app.api.v1.endpoints.focus import complete_focus_session, start_focus_session
from app.models.assignment import Assignment
from app.models.challenge_attempt import ChallengeAttempt
from app.models.focus_session import FocusSession
from app.models.user import User
from app.schemas.challenge import ChallengeAnswerRequest, ChallengeRequest
from app.services.ai_service import AIService


def generated_questions() -> dict:
    return {
        "questions": [
            {
                "id": index + 1,
                "type": "multiple-choice",
                "question": f"Question {index + 1}",
                "options": ["A", "B", "C", "D"],
                "correctAnswer": "A",
                "explanation": "A is correct.",
            }
            for index in range(5)
        ]
    }


@pytest.fixture
def db_and_user() -> tuple[Session, User]:
    engine = create_engine("sqlite://")
    User.__table__.create(engine)
    Assignment.__table__.create(engine)
    ChallengeAttempt.__table__.create(engine)
    FocusSession.__table__.create(engine)
    db = Session(engine)
    user = User(
        name="Student",
        email="student@example.ac.uk",
        hashed_password="not-used-in-this-test",
        is_active=True,
        level=1,
        xp=0,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    try:
        yield db, user
    finally:
        db.close()


def test_challenge_hides_answers_and_awards_xp_once(
    monkeypatch: pytest.MonkeyPatch,
    db_and_user: tuple[Session, User],
) -> None:
    db, user = db_and_user

    async def fake_generation(**_kwargs) -> dict:
        return generated_questions()

    monkeypatch.setattr(AIService, "generate_arena_questions", fake_generation)
    started = asyncio.run(
        generate_challenge(
            ChallengeRequest(
                module_name="Algorithms",
                topics=["Sorting"],
                difficulty="medium",
            ),
            user,
            db,
        )
    )

    assert started.remaining_attempts == 2
    assert "correct_answer" not in started.questions[0].model_dump()
    assert "explanation" not in started.questions[0].model_dump()

    final_result = None
    for question_index in range(5):
        final_result = answer_challenge_question(
            UUID(str(started.attempt_id)),
            ChallengeAnswerRequest(
                question_index=question_index,
                answer="A",
                time_taken_seconds=10,
            ),
            user,
            db,
        )

    assert final_result is not None
    assert final_result.challenge_completed
    assert final_result.total_xp_awarded == 30
    assert db.get(User, user.id).xp == 30

    with pytest.raises(HTTPException) as repeated:
        answer_challenge_question(
            UUID(str(started.attempt_id)),
            ChallengeAnswerRequest(
                question_index=4,
                answer="A",
                time_taken_seconds=10,
            ),
            user,
            db,
        )
    assert repeated.value.status_code == 409
    assert db.get(User, user.id).xp == 30


def test_daily_challenge_limit_is_enforced_by_backend(
    monkeypatch: pytest.MonkeyPatch,
    db_and_user: tuple[Session, User],
) -> None:
    db, user = db_and_user

    async def fake_generation(**_kwargs) -> dict:
        return generated_questions()

    monkeypatch.setattr(AIService, "generate_arena_questions", fake_generation)
    request = ChallengeRequest(
        module_name="Algorithms",
        topics=["Sorting"],
        difficulty="easy",
    )

    for _ in range(3):
        asyncio.run(generate_challenge(request, user, db))

    with pytest.raises(HTTPException) as limited:
        asyncio.run(generate_challenge(request, user, db))
    assert limited.value.status_code == 429
    assert limited.value.detail == "DAILY_LIMIT"


def test_focus_xp_requires_elapsed_server_time_and_is_idempotent(
    db_and_user: tuple[Session, User],
) -> None:
    db, user = db_and_user
    started = start_focus_session(user, db)

    with pytest.raises(HTTPException) as too_early:
        complete_focus_session(started.session_id, user, db)
    assert too_early.value.status_code == 409
    assert db.get(User, user.id).xp == 0

    focus_session = db.get(FocusSession, str(started.session_id))
    assert focus_session is not None
    focus_session.started_at = datetime.now(UTC) - timedelta(minutes=25, seconds=1)
    db.commit()

    completed = complete_focus_session(started.session_id, user, db)
    repeated = complete_focus_session(started.session_id, user, db)
    assert completed.xp_awarded == 15
    assert repeated.xp_awarded == 15
    assert db.get(User, user.id).xp == 15
