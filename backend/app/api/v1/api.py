from fastapi import APIRouter

from app.api.v1.endpoints import (
    assignments,
    auth,
    challenge,
    dashboard,
    feedback,
    focus,
    telemetry,
    users,
)

api_router = APIRouter()

api_router.include_router(dashboard.router, prefix="/dashboard", tags=["Dashboard"])
api_router.include_router(
    assignments.router, prefix="/assignments", tags=["Assignments"]
)
api_router.include_router(users.router, prefix="/users", tags=["Users"])
api_router.include_router(auth.router, prefix="/auth", tags=["Auth"])
api_router.include_router(challenge.router, prefix="/challenge", tags=["Challenge"])
api_router.include_router(focus.router, prefix="/focus", tags=["Focus"])
api_router.include_router(feedback.router, prefix="/feedback", tags=["Feedback"])
api_router.include_router(telemetry.router, prefix="/telemetry", tags=["Telemetry"])
