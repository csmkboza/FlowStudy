from fastapi import APIRouter, HTTPException, status, Depends
from sqlalchemy.orm import Session
from app.schemas import user as user_schema
from app.models.user import User
from app.core.security import get_password_hash
from app.db.database import get_db
from app.api.deps import get_current_user
from pydantic import BaseModel

router = APIRouter()

@router.post("/", response_model=user_schema.UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(user_in: user_schema.UserCreate, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == user_in.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    hashed_password = get_password_hash(user_in.password)
    new_user = User(email=user_in.email, hashed_password=hashed_password)
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    
    return new_user

class ICSLinksUpdate(BaseModel):
    canvas_ics_url: str | None = None
    timetable_ics_url: str | None = None

@router.patch("/settings/ics-links")
def update_ics_links(
    links: ICSLinksUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if links.canvas_ics_url is not None:
        current_user.canvas_ics_url = links.canvas_ics_url
    if links.timetable_ics_url is not None:
        current_user.timetable_ics_url = links.timetable_ics_url
        
    db.commit()
    return {"message": "Links updated successfully"}