from fastapi import FastAPI
from app.schemas import assignment as asg
from app.api.v1.api import api_router as ar
from app.db.database import engine, Base
from app.models import assignment, user

Base.metadata.create_all(bind=engine)

app = FastAPI()

app.include_router(ar, prefix="/api/v1")

@app.get("/")
def read_root():
    return {"message": "Welcome to FlowStudy."}