import os
from typing import Literal

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.api.deps import get_current_user
from app.models.user import User
from app.services.email import EmailService, FeedbackEmailData

router = APIRouter()
limiter = Limiter(key_func=get_remote_address)

TURNSTILE_SECRET_KEY = os.getenv("TURNSTILE_SECRET_KEY", "")

FeedbackType = Literal[
    "General Feedback",
    "Bug Report",
    "Feature Request",
    "Module Correction",
]


class FeedbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    type: FeedbackType
    message: str = Field(min_length=5, max_length=2_000)
    website_hp: str | None = Field(default=None, max_length=200)
    token: str = Field(min_length=1, max_length=4_096)


async def verify_turnstile(token: str) -> None:
    if not TURNSTILE_SECRET_KEY:
        raise HTTPException(
            status_code=503,
            detail="Security verification is not configured.",
        )

    try:
        async with httpx.AsyncClient(trust_env=False) as client:
            response = await client.post(
                "https://challenges.cloudflare.com/turnstile/v0/siteverify",
                data={
                    "secret": TURNSTILE_SECRET_KEY,
                    "response": token,
                },
                timeout=5.0,
            )
            response.raise_for_status()
            result = response.json()
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(
            status_code=503,
            detail="Security verification service is temporarily unavailable.",
        ) from error

    if not isinstance(result, dict) or not result.get("success"):
        raise HTTPException(
            status_code=400,
            detail=(
                "Security validation failed. Please refresh and complete the captcha."
            ),
        )


@router.post("/")
@limiter.limit("3/minute;20/day")
async def submit_feedback(
    feedback: FeedbackRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
):
    if feedback.website_hp:
        return {"status": "success", "message": "Feedback queued for delivery."}

    await verify_turnstile(feedback.token)

    background_tasks.add_task(
        EmailService.send_feedback_email,
        FeedbackEmailData(
            name=(current_user.name or "Unknown")[:100],
            email=current_user.email,
            feedback_type=feedback.type,
            message=feedback.message,
            course=(current_user.course or "Unknown")[:150],
            level=max(0, min(current_user.level, 100)),
            university_name=(current_user.university_name or "Unknown")[:150],
        ),
    )
    return {"status": "success", "message": "Feedback queued for delivery."}
