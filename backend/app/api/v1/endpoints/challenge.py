from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.challenge_attempt import ChallengeAttempt
from app.models.user import User
from app.schemas.challenge import (
    ChallengeAnswerRequest,
    ChallengeAnswerResponse,
    ChallengeRequest,
    ChallengeStartResponse,
    GeneratedQuestion,
    PublicQuestion,
)
from app.services.ai_service import AIService
from app.services.xp import apply_xp

router = APIRouter()

MAX_DAILY_ATTEMPTS = 3
GENERATING_TIMEOUT = timedelta(minutes=10)
XP_BY_DIFFICULTY = {"easy": 15, "medium": 30, "hard": 50}


def _reserve_attempt(
    request: ChallengeRequest, current_user: User, db: Session
) -> ChallengeAttempt:
    now = datetime.now(UTC)
    attempt_day = now.date()

    db.query(User).filter(User.id == current_user.id).with_for_update().one()
    db.query(ChallengeAttempt).filter(
        ChallengeAttempt.user_id == current_user.id,
        ChallengeAttempt.status == "generating",
        ChallengeAttempt.created_at < now - GENERATING_TIMEOUT,
    ).update({ChallengeAttempt.status: "failed"}, synchronize_session=False)

    attempts_today = (
        db.query(ChallengeAttempt)
        .filter(
            ChallengeAttempt.user_id == current_user.id,
            ChallengeAttempt.attempt_day == attempt_day,
            ChallengeAttempt.status.in_(["generating", "active", "completed"]),
        )
        .count()
    )
    if attempts_today >= MAX_DAILY_ATTEMPTS:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="DAILY_LIMIT",
        )

    attempt = ChallengeAttempt(
        id=str(uuid4()),
        user_id=current_user.id,
        attempt_day=attempt_day,
        module_name=request.module_name,
        difficulty=request.difficulty.value,
        status="generating",
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return attempt


def _mark_generation_failed(attempt: ChallengeAttempt, db: Session) -> None:
    attempt.status = "failed"
    db.commit()


@router.post("/generate", response_model=ChallengeStartResponse)
async def generate_challenge(
    request: ChallengeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    attempt = _reserve_attempt(request, current_user, db)

    try:
        generated = await AIService.generate_arena_questions(
            module_name=request.module_name,
            topics=request.topics,
            diff=request.difficulty.value,
            course=str(current_user.course or "General Studies"),
            level=int(current_user.level or 1),
            question_count=request.question_count,
            user_id=int(current_user.id),
            db=db,
        )
        raw_questions = (
            generated.get("questions") if isinstance(generated, dict) else generated
        )
        if (
            not isinstance(raw_questions, list)
            or len(raw_questions) != request.question_count
        ):
            raise ValueError("Unexpected question count")
        questions = [GeneratedQuestion.model_validate(item) for item in raw_questions]
    except HTTPException:
        _mark_generation_failed(attempt, db)
        raise
    except (TypeError, ValueError, ValidationError):
        _mark_generation_failed(attempt, db)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Challenge generation returned invalid questions.",
        )

    attempt.questions = [question.model_dump() for question in questions]
    attempt.status = "active"
    db.commit()

    attempts_today = (
        db.query(ChallengeAttempt)
        .filter(
            ChallengeAttempt.user_id == current_user.id,
            ChallengeAttempt.attempt_day == attempt.attempt_day,
            ChallengeAttempt.status.in_(["generating", "active", "completed"]),
        )
        .count()
    )
    public_questions = [
        PublicQuestion(
            question_index=index,
            id=question.id,
            type=question.type,
            question=question.question,
            options=question.options,
        )
        for index, question in enumerate(questions)
    ]
    return ChallengeStartResponse(
        attempt_id=UUID(attempt.id),
        questions=public_questions,
        remaining_attempts=max(0, MAX_DAILY_ATTEMPTS - attempts_today),
    )


@router.post(
    "/{attempt_id}/answers",
    response_model=ChallengeAnswerResponse,
)
def answer_challenge_question(
    attempt_id: UUID,
    request: ChallengeAnswerRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    attempt = (
        db.query(ChallengeAttempt)
        .filter(
            ChallengeAttempt.id == str(attempt_id),
            ChallengeAttempt.user_id == current_user.id,
        )
        .with_for_update()
        .first()
    )
    if not attempt:
        raise HTTPException(status_code=404, detail="Challenge attempt not found")
    if attempt.status != "active":
        raise HTTPException(status_code=409, detail="Challenge attempt is not active")
    if request.question_index != len(attempt.answers):
        raise HTTPException(
            status_code=409, detail="Answers must be submitted in order"
        )
    if request.question_index >= len(attempt.questions):
        raise HTTPException(status_code=400, detail="Question index is out of range")

    question = GeneratedQuestion.model_validate(
        attempt.questions[request.question_index]
    )
    if request.answer != "TIMEOUT" and request.answer not in question.options:
        raise HTTPException(status_code=400, detail="Answer is not a valid option")

    is_correct = request.answer == question.correct_answer
    xp_max = XP_BY_DIFFICULTY[attempt.difficulty]
    xp_for_answer = xp_max // len(attempt.questions) if is_correct else 0
    answers = [*attempt.answers]
    answers.append(
        {
            "question_index": request.question_index,
            "answer": request.answer,
            "is_correct": is_correct,
            "time_taken_seconds": request.time_taken_seconds,
        }
    )
    attempt.answers = answers
    if is_correct:
        attempt.correct_count += 1

    completed = len(answers) == len(attempt.questions)
    total_xp_awarded = 0
    if completed:
        locked_user = (
            db.query(User).filter(User.id == current_user.id).with_for_update().one()
        )
        total_xp_awarded = sum(
            xp_max // len(attempt.questions)
            for answer in answers
            if answer["is_correct"]
        )
        xp_state = apply_xp(locked_user, total_xp_awarded)
        attempt.xp_awarded = total_xp_awarded
        attempt.status = "completed"
        attempt.completed_at = datetime.now(UTC)
    else:
        xp_state = apply_xp(current_user, 0)

    db.commit()
    return ChallengeAnswerResponse(
        is_correct=is_correct,
        correct_answer=question.correct_answer,
        explanation=question.explanation,
        xp_for_answer=xp_for_answer,
        challenge_completed=completed,
        total_xp_awarded=total_xp_awarded,
        correct_count=attempt.correct_count,
        level=xp_state.level,
        xp=xp_state.xp,
        title=xp_state.title,
    )
