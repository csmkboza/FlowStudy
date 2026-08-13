import os
import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from pydantic import BaseModel, Field
from app.services.email import EmailService

router = APIRouter()

CLOUDFLARE_SECRET_KEY = os.getenv("TURNSTILE_SECRET_KEY", "")

class FeedbackRequest(BaseModel):
    name: str
    email: str
    type: str
    message: str = Field(..., min_length=5, max_length=2000)
    course: str = "Unknown"
    level: int = 0
    university_name: str = "Unknown"
    website_hp: str | None = None  
    token: str                     

@router.post("/api/v1/feedback")
async def submit_feedback(feedback: FeedbackRequest, request: Request, background_tasks: BackgroundTasks):
    # Honeypot check
    if feedback.website_hp:
        return {"status": "success", "message": "Feedback queued for delivery."}

    # Server-side Cloudflare Turnstile token validation
    try:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://challenges.cloudflare.com/turnstile/v0/siteverify",
                data={
                    "secret": CLOUDFLARE_SECRET_KEY,
                    "response": feedback.token,
                    "remoteip": request.client.host if request.client else None
                },
                timeout=5.0
            )
            result = response.json()
            
        if not result.get("success"):
            raise HTTPException(status_code=400, detail="Security validation failed. Please refresh and complete the captcha.")
            
    except httpx.RequestError:
        raise HTTPException(status_code=503, detail="Security verification service is temporarily unavailable.")

    # Queue asynchronous email task
    try:
        background_tasks.add_task(EmailService.send_feedback_email, feedback)
        return {"status": "success", "message": "Feedback queued for delivery."}
    except Exception:
        raise HTTPException(status_code=500, detail="Failed to process feedback submission.")