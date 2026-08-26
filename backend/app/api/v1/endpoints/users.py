from typing import Literal

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.email_validation import ensure_university_email
from app.core.security import secure_action_digest
from app.core.universities import UK_UNIVERSITIES
from app.db.database import get_db
from app.models.assignment import Assignment
from app.models.database import ChatMessage
from app.models.otp import OTPCode
from app.models.user import User
from app.schemas import user as user_schema
from app.services.email import EmailService
from app.services.otp_limits import (
    OTPRequestThrottled,
    enforce_otp_issue_limits,
    request_client_ip,
)
from app.services.safe_ics_fetch import UnsafeICSURLError, validate_ics_url
from app.services.sessions import clear_session_cookies, revoke_user_sessions

router = APIRouter()


class ICSLinksUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    canvas_ics_url: str | None = Field(default=None, max_length=2048)
    timetable_ics_url: str | None = Field(default=None, max_length=2048)

    @field_validator("canvas_ics_url", "timetable_ics_url")
    @classmethod
    def strip_calendar_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None


class UserSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    theme: Literal["default", "ice", "sakura", "amber"] | None = None
    course: str | None = Field(default=None, max_length=150)

    @field_validator("course")
    @classmethod
    def normalize_course(cls, value: str | None) -> str | None:
        return value or None


@router.put("/settings")
def update_user_settings(
    settings: UserSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if settings.theme is not None:
        current_user.theme = settings.theme
    if "course" in settings.model_fields_set:
        current_user.course = settings.course

    db.commit()
    return {"message": "Settings updated successfully"}


@router.patch("/settings/ics-links")
async def update_ics_links(
    links: ICSLinksUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    updates: dict[str, str | None] = {}
    try:
        for field_name in ("canvas_ics_url", "timetable_ics_url"):
            if field_name not in links.model_fields_set:
                continue
            value = getattr(links, field_name)
            updates[field_name] = await validate_ics_url(value) if value else None
    except UnsafeICSURLError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    for field_name, value in updates.items():
        setattr(current_user, field_name, value)

    db.commit()
    return {"message": "Links updated successfully"}


class UniversityUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    university_name: str = Field(min_length=1, max_length=150)

    @field_validator("university_name")
    @classmethod
    def validate_university(cls, value: str) -> str:
        valid_names = {str(university["name"]) for university in UK_UNIVERSITIES}
        valid_names.add("Other / Not Listed")
        if value not in valid_names:
            raise ValueError("Select a university from the supported list")
        return value


@router.get("/universities")
def get_universities():
    return UK_UNIVERSITIES


@router.patch("/me/university")
def update_user_university(
    data: UniversityUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_user.university_name = data.university_name
    db.commit()
    return {"message": "University updated successfully"}


class EditProfileRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=100)
    email: EmailStr | None = Field(default=None, max_length=254)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr | None) -> str | None:
        return str(value).lower() if value is not None else None

    @model_validator(mode="after")
    def require_change(self):
        if self.name is None and self.email is None:
            raise ValueError("At least one account field is required")
        return self


class VerifyEditProfile(EditProfileRequest):
    code: str = Field(pattern=r"^\d{6}$")


class VerifyDelete(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    code: str = Field(pattern=r"^\d{6}$")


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


def _edit_otp_purpose(user_id: int, data: EditProfileRequest) -> str:
    digest = secure_action_digest(
        "edit_account",
        str(user_id),
        data.name or "<unchanged>",
        str(data.email) if data.email is not None else "<unchanged>",
    )
    return f"edit_account:{digest}"


@router.post("/me/request-edit", status_code=status.HTTP_202_ACCEPTED)
def request_edit_account(
    data: EditProfileRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_email = str(current_user.email).strip().lower()
    if data.email is not None:
        ensure_university_email(str(data.email))

    _enforce_otp_limits(
        db, email=current_email, purpose="edit_account", request=request
    )
    purpose = _edit_otp_purpose(int(current_user.id), data)
    db.query(OTPCode).filter(
        func.lower(OTPCode.email) == current_email,
        OTPCode.purpose.like("edit_account:%"),
    ).delete(synchronize_session=False)

    code = EmailService.create_otp(db, current_email, purpose)
    background_tasks.add_task(
        EmailService.send_otp_safely, current_email, code, purpose
    )
    return {"message": "A verification code was sent to your current email."}


@router.patch("/me")
def update_user_info(
    data: VerifyEditProfile,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_email = str(current_user.email).strip().lower()
    if data.email is not None:
        ensure_university_email(str(data.email))
    purpose = _edit_otp_purpose(int(current_user.id), data)

    if not EmailService.consume_otp(db, current_email, purpose, data.code):
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code")

    normalized_email = str(data.email) if data.email is not None else None
    email_changed = normalized_email is not None and normalized_email != current_email
    if email_changed:
        duplicate = (
            db.query(User)
            .filter(
                func.lower(User.email) == normalized_email,
                User.id != current_user.id,
            )
            .first()
        )
        if duplicate is not None:
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Unable to apply the requested account change.",
            )

    if data.name is not None:
        current_user.name = data.name
    if normalized_email is not None:
        current_user.email = normalized_email
    if email_changed:
        revoke_user_sessions(db, int(current_user.id))

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        db.query(OTPCode).filter(
            func.lower(OTPCode.email) == current_email,
            OTPCode.purpose == purpose,
        ).delete(synchronize_session=False)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Unable to apply the requested account change.",
        ) from exc

    if email_changed:
        clear_session_cookies(response)
    return {
        "message": "Account updated successfully",
        "reauthentication_required": email_changed,
    }


@router.post("/me/request-delete", status_code=status.HTTP_202_ACCEPTED)
def request_delete_account(
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_email = str(current_user.email).strip().lower()
    _enforce_otp_limits(
        db, email=current_email, purpose="delete_account", request=request
    )
    code = EmailService.create_otp(db, current_email, "delete_account")
    background_tasks.add_task(
        EmailService.send_otp_safely, current_email, code, "delete_account"
    )
    return {"message": "A verification code was sent to your current email."}


@router.delete("/me")
def delete_user_account(
    data: VerifyDelete,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_email = str(current_user.email).strip().lower()
    if not EmailService.consume_otp(db, current_email, "delete_account", data.code):
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code")

    revoke_user_sessions(db, int(current_user.id))
    db.query(Assignment).filter(Assignment.user_id == current_user.id).delete()
    db.query(ChatMessage).filter(ChatMessage.user_id == current_user.id).delete()
    db.query(OTPCode).filter(func.lower(OTPCode.email) == current_email).delete(
        synchronize_session=False
    )

    db.delete(current_user)
    db.commit()
    clear_session_cookies(response)
    return {"message": "Account and all associated data permanently deleted"}


class FocusNotesUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    notes: str = Field(max_length=20_000)


@router.get("/me/notes")
def get_focus_notes(current_user: User = Depends(get_current_user)):
    """Fetches the user's saved focus notes."""
    return {"notes": current_user.focus_notes or ""}


@router.patch("/me/notes")
def update_focus_notes(
    payload: FocusNotesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Updates the user's focus notes."""
    try:
        current_user.focus_notes = payload.notes
        db.commit()
        db.refresh(current_user)
        return {"status": "success"}
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to save notes.")


@router.get("/me", response_model=user_schema.UserResponse)
def get_user_profile(current_user: User = Depends(get_current_user)):
    return current_user
