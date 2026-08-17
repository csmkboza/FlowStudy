from fastapi import FastAPI
from fastapi.responses import RedirectResponse
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

from app.schemas import assignment as asg
from app.api.v1.api import api_router as ar

from app.db.database import engine
from app.db.database import Base
from app.models.otp import OTPCode
from app.models.user import User
from app.models.assignment import Assignment
from app.models.database import ChatMessage
from app.models.telemetry import TelemetryEvent

Base.metadata.create_all(bind=engine)

limiter = Limiter(key_func=get_remote_address)

app = FastAPI()

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "https://flowstudy.co.uk",
        "https://www.flowstudy.co.uk"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ar, prefix="/api/v1")

@app.get("/")
def read_root():
    return RedirectResponse(url="https://flowstudy.co.uk")