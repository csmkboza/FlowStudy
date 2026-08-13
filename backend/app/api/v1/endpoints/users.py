from fastapi import APIRouter, HTTPException, status, Depends
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from app.schemas import user as user_schema
from app.models.user import User
from app.models.assignment import Assignment
from app.models.database import ChatMessage
from app.core.security import get_password_hash
from app.core.email_validation import ensure_university_email
from app.db.database import get_db
from app.api.deps import get_current_user
from app.core.universities import UK_UNIVERSITIES
from app.services.email import EmailService
from app.models.otp import OTPCode

router = APIRouter()

@router.post("/", response_model=user_schema.UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(user_in: user_schema.UserCreate, db: Session = Depends(get_db)):
    ensure_university_email(user_in.email)
    if db.query(User).filter(User.email == user_in.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    hashed_password = get_password_hash(user_in.password)
    
    new_user = User(
        name=user_in.name, 
        email=user_in.email, 
        hashed_password=hashed_password
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    
    return new_user

class ICSLinksUpdate(BaseModel):
    canvas_ics_url: str | None = None
    timetable_ics_url: str | None = None

class UserSettingsUpdate(BaseModel):
    theme: Optional[str] = None
    course: Optional[str] = None

@router.put("/settings")
def update_user_settings(
    settings: UserSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if settings.theme is not None:
        current_user.theme = settings.theme
    if settings.course is not None:
        current_user.course = settings.course

    db.commit()
    return {"message": "Settings updated successfully"}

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

class UniversityUpdate(BaseModel):
    university_name: str

@router.get("/universities")
def get_universities():
    return UK_UNIVERSITIES

@router.patch("/me/university")
def update_user_university(
    data: UniversityUpdate, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    current_user.university_name = data.university_name
    db.commit()
    return {"message": "University updated successfully"}

class EditProfileRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None

class VerifyEditProfile(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    code: str

class VerifyDelete(BaseModel):
    code: str

@router.post("/me/request-edit")
def request_edit_account(
    data: EditProfileRequest, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    target_email = data.email if data.email else current_user.email
    if data.email:
        ensure_university_email(data.email)
    
    EmailService.create_and_send_otp(db, target_email, "edit_account")
    return {"message": f"OTP sent to {target_email}"}

@router.patch("/me")
def update_user_info(
    data: VerifyEditProfile, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    target_email = data.email if data.email else current_user.email
    if data.email:
        ensure_university_email(data.email)
    
    otp_record = db.query(OTPCode).filter(
        OTPCode.email == target_email,
        OTPCode.code == data.code,
        OTPCode.purpose == "edit_account"
    ).first()
    
    if not otp_record or not otp_record.is_valid():
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code")
        
    if data.name:
        current_user.name = data.name
    if data.email:
        current_user.email = data.email
        
    db.delete(otp_record)
    db.commit()
    return {"message": "Account updated successfully"}

@router.post("/me/request-delete")
def request_delete_account(
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    EmailService.create_and_send_otp(db, current_user.email, "delete_account")
    return {"message": "OTP sent to your email"}

@router.delete("/me")
def delete_user_account(
    data: VerifyDelete,
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    otp_record = db.query(OTPCode).filter(
        OTPCode.email == current_user.email,
        OTPCode.code == data.code,
        OTPCode.purpose == "delete_account"
    ).first()
    
    if not otp_record or not otp_record.is_valid():
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code")
        
    db.query(Assignment).filter(Assignment.user_id == current_user.id).delete()
    db.query(ChatMessage).filter(ChatMessage.user_id == current_user.id).delete()
    
    db.delete(otp_record)
    db.delete(current_user)
    db.commit()
    return {"message": "Account and all associated data permanently deleted"}


class FocusNotesUpdate(BaseModel):
    notes: str

@router.get("/me/notes")
def get_focus_notes(current_user: User = Depends(get_current_user)):
    """Fetches the user's saved focus notes."""
    return {"notes": current_user.focus_notes or ""}

@router.patch("/me/notes")
def update_focus_notes(payload: FocusNotesUpdate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Updates the user's focus notes."""
    try:
        current_user.focus_notes = payload.notes
        db.commit()
        db.refresh(current_user)
        return {"status": "success"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to save notes.")


@router.get("/me", response_model=user_schema.UserResponse)
def get_user_profile(current_user: User = Depends(get_current_user)):
    return current_user

class XPSaveRequest(BaseModel):
    xp_gained: int

def get_rank_title(level: int) -> str:
    if level < 5:
        return "Novice"
    elif level < 10:
        return "Scholar"
    elif level < 20:
        return "Architect"
    elif level < 35:
        return "Grand Master"
    else:
        return "Void Walker"

@router.put("/xp")
def save_user_xp(
    request: XPSaveRequest, 
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Adds earned XP to the user. Automatically levels them up if they pass the threshold.
    Threshold formula: Next Level = Current Level * 100 XP.
    """
    
    current_user.xp += request.xp_gained
    
    while True:
        xp_needed_for_next_level = current_user.level * 100
        if current_user.xp >= xp_needed_for_next_level:
            current_user.xp -= xp_needed_for_next_level
            current_user.level += 1
        else:
            break
            
    db.commit()
    db.refresh(current_user)
    
    return {
        "level": current_user.level, 
        "xp": current_user.xp, 
        "title": get_rank_title(current_user.level)
    }