from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr
from app.db.database import get_db
from app.models.user import User
from app.core.security import verify_password, create_access_token, get_password_hash
from app.core.email_validation import ensure_university_email
from app.services.email import EmailService
from app.models.otp import OTPCode
from app.schemas import user as user_schema

router = APIRouter()

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    email: EmailStr
    otp: str
    new_password: str

@router.post("/login")
def login(db: Session = Depends(get_db), form_data: OAuth2PasswordRequestForm = Depends()):
    user = db.query(User).filter(User.email == form_data.username).first()

    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    access_token = create_access_token(data={"sub": user.email})
    return {"access_token": access_token, "token_type": "bearer"}

@router.post("/register", status_code=status.HTTP_202_ACCEPTED)
def request_registration(user_in: user_schema.UserCreate, db: Session = Depends(get_db)):
    ensure_university_email(user_in.email)
    existing_user = db.query(User).filter(User.email == user_in.email).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    EmailService.create_and_send_otp(db, user_in.email, "register")
    
    return {"message": "OTP sent to email. Please verify to complete registration."}

@router.post("/verify-registration", response_model=user_schema.UserResponse, status_code=status.HTTP_201_CREATED)
def verify_registration(payload: user_schema.VerifyRegistration, db: Session = Depends(get_db)):
    ensure_university_email(payload.email)
    existing_user = db.query(User).filter(User.email == payload.email).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")
        
    otp_record = db.query(OTPCode).filter(
        OTPCode.email == payload.email,
        OTPCode.code == payload.code,
        OTPCode.purpose == "register"
    ).first()
    
    if not otp_record:
        raise HTTPException(status_code=400, detail="Invalid OTP code")
        
    if not otp_record.is_valid():
        raise HTTPException(status_code=400, detail="OTP code has expired. Please request a new one.")
        
    hashed_password = get_password_hash(payload.password)
    new_user = User(
        name=payload.name, 
        email=payload.email, 
        hashed_password=hashed_password
    )
    db.add(new_user)
    db.delete(otp_record)
    db.commit()
    db.refresh(new_user)
    
    return new_user

@router.post("/forgot-password")
def request_password_reset(request: ForgotPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == request.email).first()
    if not user:
        return {"message": "If an account exists, an email has been sent."}
    
    EmailService.create_and_send_otp(db, request.email, "reset")
    
    return {"message": "If an account exists, an email has been sent."}

@router.post("/reset-password")
def reset_password(request: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == request.email).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
        
    otp_record = db.query(OTPCode).filter(
        OTPCode.email == request.email,
        OTPCode.code == request.otp,
        OTPCode.purpose == "reset"
    ).first()
    
    if not otp_record:
        raise HTTPException(status_code=400, detail="Invalid OTP code.")
        
    if not otp_record.is_valid():
        raise HTTPException(status_code=400, detail="OTP code has expired.")
        
    user.hashed_password = get_password_hash(request.new_password)
    db.delete(otp_record)
    db.commit()
    
    return {"message": "Password successfully reset."}