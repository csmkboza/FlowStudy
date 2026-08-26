from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Cookie,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.email_validation import ensure_university_email
from app.core.security import (
    decode_access_token,
    get_password_hash,
    hash_refresh_secret,
    new_refresh_secret,
    parse_refresh_token,
    refresh_secret_matches,
    verify_password,
)
from app.db.database import get_db
from app.models.auth_session import AuthSession
from app.models.otp import OTPCode
from app.models.pending_registration import PendingRegistration
from app.models.user import User
from app.schemas import user as user_schema
from app.services.email import EmailService
from app.services.otp_limits import (
    OTPRequestThrottled,
    enforce_otp_issue_limits,
    request_client_ip,
)
from app.services.sessions import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    clear_session_cookies,
    create_session,
    revoke_user_sessions,
    set_access_cookie,
    set_session_cookies,
)

router = APIRouter()


class ForgotPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr = Field(max_length=254)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).lower()


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr = Field(max_length=254)
    otp: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=12, max_length=72)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).lower()


OTP_REQUEST_MESSAGE = "If the request is eligible, a verification code has been sent."


def _enforce_otp_limits(
    db: Session, *, email: str, purpose: str, request: Request
) -> None:
    try:
        enforce_otp_issue_limits(
            db,
            email=email,
            purpose=purpose,
            client_ip=request_client_ip(request),
        )
    except OTPRequestThrottled as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many verification-code requests. Please try again later.",
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc


@router.post("/login")
def login(
    response: Response,
    db: Session = Depends(get_db),
    form_data: OAuth2PasswordRequestForm = Depends(),
):
    normalized_email = form_data.username.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == normalized_email).first()

    if (
        not user
        or not user.is_active
        or not verify_password(form_data.password, str(user.hashed_password))
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

    create_session(db, response, int(user.id))
    return {"message": "Authenticated"}


def _unauthorized_session_response() -> JSONResponse:
    response = JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        content={"detail": "Session is invalid or expired"},
    )
    clear_session_cookies(response)
    return response


@router.post("/refresh")
def refresh_session(
    response: Response,
    db: Session = Depends(get_db),
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
):
    parsed_token = parse_refresh_token(refresh_token or "")
    if parsed_token is None:
        return _unauthorized_session_response()

    session_id, refresh_secret = parsed_token
    auth_session = (
        db.query(AuthSession)
        .filter(AuthSession.id == session_id)
        .with_for_update()
        .first()
    )
    if auth_session is None or not auth_session.is_active():
        if auth_session is not None and auth_session.revoked_at is None:
            auth_session.revoked_at = datetime.now(UTC)
            db.commit()
        return _unauthorized_session_response()

    user = db.get(User, auth_session.user_id)
    if user is None or not user.is_active:
        auth_session.revoked_at = datetime.now(UTC)
        db.commit()
        return _unauthorized_session_response()

    now = datetime.now(UTC)
    if refresh_secret_matches(refresh_secret, auth_session.refresh_token_hash):
        rotated_secret = new_refresh_secret()
        auth_session.previous_refresh_token_hash = auth_session.refresh_token_hash
        auth_session.previous_token_valid_until = now + timedelta(seconds=10)
        auth_session.refresh_token_hash = hash_refresh_secret(rotated_secret)
        auth_session.last_used_at = now
        db.commit()
        set_session_cookies(
            response,
            user_id=auth_session.user_id,
            session_id=auth_session.id,
            refresh_secret=rotated_secret,
        )
        return {"message": "Session refreshed"}

    previous_valid_until = auth_session.previous_token_valid_until
    if previous_valid_until is not None and previous_valid_until.tzinfo is None:
        previous_valid_until = previous_valid_until.replace(tzinfo=UTC)
    is_parallel_refresh = (
        auth_session.previous_refresh_token_hash is not None
        and previous_valid_until is not None
        and previous_valid_until > now
        and refresh_secret_matches(
            refresh_secret, auth_session.previous_refresh_token_hash
        )
    )
    if is_parallel_refresh:
        set_access_cookie(
            response, user_id=auth_session.user_id, session_id=auth_session.id
        )
        return {"message": "Session refreshed"}

    auth_session.revoked_at = now
    db.commit()
    return _unauthorized_session_response()


@router.post("/logout")
def logout(
    response: Response,
    db: Session = Depends(get_db),
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    access_token: str | None = Cookie(default=None, alias=ACCESS_COOKIE_NAME),
):
    parsed_token = parse_refresh_token(refresh_token or "")
    session_id = parsed_token[0] if parsed_token is not None else None
    if session_id is None and access_token:
        try:
            session_id = str(decode_access_token(access_token)["sid"])
        except (jwt.PyJWTError, KeyError, TypeError):
            session_id = None
    if session_id is not None:
        auth_session = db.get(AuthSession, session_id)
        if auth_session is not None and auth_session.revoked_at is None:
            auth_session.revoked_at = datetime.now(UTC)
            db.commit()
    clear_session_cookies(response)
    return {"message": "Signed out"}


@router.get("/session", response_model=user_schema.UserResponse)
def get_session(current_user: User = Depends(get_current_user)):
    return current_user


@router.post(
    "/register",
    response_model=user_schema.RegistrationRequested,
    status_code=status.HTTP_202_ACCEPTED,
)
def request_registration(
    user_in: user_schema.UserCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    normalized_email = str(user_in.email).lower()
    ensure_university_email(normalized_email)
    _enforce_otp_limits(db, email=normalized_email, purpose="register", request=request)

    hashed_password = get_password_hash(user_in.password)
    existing_user = (
        db.query(User).filter(func.lower(User.email) == normalized_email).first()
    )
    if existing_user:
        db.commit()
        return {
            "message": OTP_REQUEST_MESSAGE,
            "registration_id": str(uuid4()),
        }

    db.query(PendingRegistration).filter(
        func.lower(PendingRegistration.email) == normalized_email
    ).delete()

    registration_id = str(uuid4())
    pending_registration = PendingRegistration(
        id=registration_id,
        name=user_in.name,
        email=normalized_email,
        hashed_password=hashed_password,
        expires_at=datetime.now(UTC) + timedelta(minutes=15),
    )
    db.add(pending_registration)
    code = EmailService.create_otp(db, normalized_email, "register")
    background_tasks.add_task(
        EmailService.send_otp_safely, normalized_email, code, "register"
    )

    return {
        "message": OTP_REQUEST_MESSAGE,
        "registration_id": registration_id,
    }


@router.post(
    "/verify-registration",
    response_model=user_schema.UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def verify_registration(
    payload: user_schema.VerifyRegistration, db: Session = Depends(get_db)
):
    pending_registration = (
        db.query(PendingRegistration)
        .filter(PendingRegistration.id == str(payload.registration_id))
        .with_for_update()
        .first()
    )
    if not pending_registration or not pending_registration.is_valid():
        if pending_registration:
            db.delete(pending_registration)
            db.commit()
        raise HTTPException(status_code=400, detail="Invalid or expired registration")

    ensure_university_email(pending_registration.email)
    existing_user = (
        db.query(User)
        .filter(func.lower(User.email) == pending_registration.email.lower())
        .first()
    )
    if existing_user:
        db.query(OTPCode).filter(
            OTPCode.email == pending_registration.email,
            OTPCode.purpose == "register",
        ).delete(synchronize_session=False)
        db.delete(pending_registration)
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid or expired registration")

    if not EmailService.consume_otp(
        db, pending_registration.email, "register", payload.code
    ):
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code")

    new_user = User(
        name=pending_registration.name,
        email=pending_registration.email,
        hashed_password=pending_registration.hashed_password,
    )
    db.add(new_user)
    db.delete(pending_registration)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        db.query(OTPCode).filter(
            OTPCode.email == pending_registration.email,
            OTPCode.purpose == "register",
        ).delete(synchronize_session=False)
        db.query(PendingRegistration).filter(
            PendingRegistration.id == pending_registration.id
        ).delete(synchronize_session=False)
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid or expired registration")
    db.refresh(new_user)

    return new_user


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def request_password_reset(
    payload: ForgotPasswordRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    normalized_email = str(payload.email).lower()
    _enforce_otp_limits(db, email=normalized_email, purpose="reset", request=request)
    user = db.query(User).filter(func.lower(User.email) == normalized_email).first()
    if not user:
        db.commit()
        return {"message": OTP_REQUEST_MESSAGE}

    current_email = str(user.email)
    code = EmailService.create_otp(db, current_email, "reset")
    background_tasks.add_task(
        EmailService.send_otp_safely, current_email, code, "reset"
    )

    return {"message": OTP_REQUEST_MESSAGE}


@router.post("/reset-password")
def reset_password(request: ResetPasswordRequest, db: Session = Depends(get_db)):
    normalized_email = str(request.email).lower()
    user = db.query(User).filter(func.lower(User.email) == normalized_email).first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code.")

    if not EmailService.consume_otp(db, str(user.email), "reset", request.otp):
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code.")

    user.hashed_password = get_password_hash(request.new_password)
    revoke_user_sessions(db, int(user.id))
    db.commit()

    return {"message": "Password successfully reset."}
