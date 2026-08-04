from fastapi import FastAPI
from app.schemas import assignment as asg
from app.api.v1.api import api_router as ar
from app.db.database import engine, Base
from app.models import assignment, user
from fastapi.middleware.cors import CORSMiddleware

Base.metadata.create_all(bind=engine)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],  # Next.js frontend
    allow_credentials=True,
    allow_methods=["*"],  # Allow all methods (GET, POST, etc.)
    allow_headers=["*"],  # Allow all headers (including Authorization)
)

app.include_router(ar, prefix="/api/v1")

@app.get("/")
def read_root():
    return {"message": "Welcome to FlowStudy."}