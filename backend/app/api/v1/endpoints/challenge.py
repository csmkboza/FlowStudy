from fastapi import APIRouter, Depends, HTTPException
from app.schemas.challenge import ChallengeRequest, ChallengeResponse, QuestionOption
from app.api.deps import get_current_user
from app.models.user import User
import json
from json import JSONDecodeError
from app.services.ai_service import client

router = APIRouter()

@router.post("/generate", response_model=ChallengeResponse)
async def generate_challenge(
    request: ChallengeRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Generates a custom JSON quiz based on the requested university module and topics.
    """

    system_prompt = f"""
    You are an expert university professor specializing in the field of "{request.module_name}". 
    Generate {request.question_count} multiple-choice questions at a {request.difficulty} university difficulty level.
    Focus strictly on these topics: {', '.join(request.topics)}.

    Return a raw JSON array containing exactly {request.question_count} objects matching this exact schema:
    [
      {{
        "id": 1,
        "type": "multiple_choice",
        "question": "...",
        "options": ["A", "B", "C", "D"],
        "correctAnswer": "...",
        "explanation": "..."
      }}
    ]
    Make the incorrect options plausible and educational. Do not include markdown blocks.
    """

    try:
        response = await client.aio.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=system_prompt,
            config={
                "response_mime_type": "application/json"
            }
        )

        raw_text = response.text.strip()
        parsed = json.loads(raw_text)

        if isinstance(parsed, dict) and "questions" in parsed:
            questions = parsed["questions"]
        elif isinstance(parsed, list):
            questions = parsed
        else:
            raise ValueError("Unexpected JSON structure returned by AI")

        return ChallengeResponse(questions=questions)

    except JSONDecodeError as e:
        raise HTTPException(status_code=502, detail=f"AI returned invalid JSON: {e}")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=f"Unexpected AI response format: {e}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate challenge: {e}")