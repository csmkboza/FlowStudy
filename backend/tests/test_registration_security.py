import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1.endpoints.users import router as users_router
from app.models.otp import OTPCode
from app.schemas.user import UserCreate
from app.services.email import EmailService


def test_direct_user_creation_route_is_not_exposed() -> None:
    assert not any(
        route.path == "/" and "POST" in route.methods for route in users_router.routes
    )


def test_generic_xp_write_route_is_not_exposed() -> None:
    assert not any(
        route.path == "/xp" and "PUT" in route.methods for route in users_router.routes
    )


def test_short_registration_password_is_rejected() -> None:
    with pytest.raises(ValidationError):
        UserCreate(name="Student", email="student@example.ac.uk", password="short")


def test_otp_is_hashed_and_single_use(monkeypatch: pytest.MonkeyPatch) -> None:
    engine = create_engine("sqlite://")
    OTPCode.__table__.create(engine)
    sent_code: list[str] = []
    monkeypatch.setattr(
        EmailService,
        "_send_api_email",
        lambda _email, code, _purpose: sent_code.append(code),
    )

    with Session(engine) as db:
        EmailService.create_and_send_otp(db, "student@example.ac.uk", "register")
        record = db.query(OTPCode).one()

        assert sent_code
        assert record.code != sent_code[0]
        assert len(record.code) == 64
        assert EmailService.consume_otp(
            db, "student@example.ac.uk", "register", sent_code[0]
        )
        db.commit()
        assert not EmailService.consume_otp(
            db, "student@example.ac.uk", "register", sent_code[0]
        )
