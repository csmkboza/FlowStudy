import os
import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from slowapi import Limiter
from slowapi.util import get_remote_address
from app.services.email import EmailService

router = APIRouter()
limiter = Limiter(key_func=get_remote_address)

CLOUDFLARE_SECRET_KEY = os.getenv("TURNSTILE_SECRET_KEY", "")

class FeedbackRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    type: str
    message: str = Field(..., min_length=5, max_length=2000)
    course: str = "Unknown"
    level: int = 0
    university_name: str = "Unknown"
    website_hp: str | None = None  
    token: str                     

@router.post("/")
@limiter.limit("5/minute")  
async def submit_feedback(feedback: FeedbackRequest, request: Request, background_tasks: BackgroundTasks):
    if feedback.website_hp:
        return {"status": "success", "message": "Feedback queued for delivery."}

    try:
        client_ip = request.headers.get("X-Forwarded-For", request.client.host if request.client else None)
        if client_ip and "," in client_ip:
            client_ip = client_ip.split(",")[0].strip()

        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://challenges.cloudflare.com/turnstile/v0/siteverify",
                data={
                    "secret": CLOUDFLARE_SECRET_KEY,
                    "response": feedback.token,
                    "remoteip": client_ip
                },
                timeout=5.0
            )
            result = response.json()
            
        if not result.get("success"):
            raise HTTPException(status_code=400, detail="Security validation failed. Please refresh and complete the captcha.")
            
    except httpx.RequestError:
        raise HTTPException(status_code=503, detail="Security verification service is temporarily unavailable.")

    try:
        print("--- ATTEMPTING TO SEND EMAIL ---")
        
        EmailService.send_feedback_email(feedback) 
        
        print("--- EMAIL SENT SUCCESSFULLY ---")
        return {"status": "success", "message": "Feedback queued for delivery."}
        
    except Exception as e:
        error_msg = f"CRITICAL SMTP ERROR: {str(e)}"
        print(error_msg)
        raise HTTPException(status_code=500, detail=error_msg)