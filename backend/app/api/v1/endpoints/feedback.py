from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel
from app.services.email import EmailService

router = APIRouter()

class FeedbackRequest(BaseModel):
    name: str
    email: str
    type: str
    message: str
    course: str = "Unknown"
    level: int = 0
    university_name: str = "Unknown"

@router.post("/api/v1/feedback")
async def submit_feedback(feedback: FeedbackRequest, background_tasks: BackgroundTasks):
    try:
        background_tasks.add_task(EmailService.send_feedback_email, feedback)
        return {"status": "success", "message": "Feedback queued for delivery."}
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to process feedback submission.")