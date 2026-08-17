from fastapi import APIRouter, Depends, HTTPException
from requests import Session
from app.schemas.challenge import ChallengeRequest, ChallengeResponse
from app.api.deps import get_current_user
from app.models.user import User
from app.services.ai_service import AIService
from backend.app.api import deps

router = APIRouter()

@router.post("/generate", response_model=ChallengeResponse)
async def generate_challenge(
    request: ChallengeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(deps.get_db)
):
    try:
        questions = await AIService.generate_arena_questions(
            module_name=request.module_name,
            topics=request.topics,
            diff=request.difficulty,
            course=request.course,
            level=request.level,
            question_count=request.question_count,
            user_id=current_user.id,
            db=db
        )

        if isinstance(questions, dict) and "questions" in questions:
            questions = questions["questions"]
        elif not isinstance(questions, list):
            raise ValueError("Unexpected AI response format")

        normalized_questions = []
        for question in questions:
            if not isinstance(question, dict):
                raise ValueError("Unexpected question format")
            normalized_question = dict(question)
            if "correctAnswer" not in normalized_question and "correct_answer" in normalized_question:
                normalized_question["correctAnswer"] = normalized_question.pop("correct_answer")
            normalized_questions.append(normalized_question)

        return ChallengeResponse(questions=normalized_questions)

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))