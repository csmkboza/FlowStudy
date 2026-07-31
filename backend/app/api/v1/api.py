from fastapi import APIRouter
from app.api.v1.endpoints import assignments, users, auth, dashboard, microsoft

api_router = APIRouter()

api_router.include_router(dashboard.router, prefix="/dashboard", tags=["Dashboard"])
api_router.include_router(assignments.router, prefix="/assignments", tags=["Assignments"])
api_router.include_router(users.router, prefix="/users", tags=["Users"])
api_router.include_router(auth.router, prefix="/auth", tags=["Auth"])
api_router.include_router(microsoft.router, prefix="/auth/microsoft", tags=["Microsoft"])