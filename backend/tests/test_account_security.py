from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from resend.exceptions import ResendError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.email_validation import ensure_university_email
from app.core.security import get_password_hash
from app.db.database import Base, get_db
from app.main import app
from app.models.auth_session import AuthSession
from app.models.otp import OTPCode
from app.models.otp_request_limit import OTPRequestLimit
from app.models.pending_registration import PendingRegistration
from app.models.user import User
from app.services.email import EmailService
from app.services.otp_limits import OTPRequestThrottled, enforce_otp_issue_limits
from app.services.sessions import ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME

TRUSTED_ORIGIN = "https://flowstudy.co.uk"
PASSWORD = "correct-horse-battery"


@pytest.fixture
def session_factory():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    try:
        yield factory
    finally:
        Base.metadata.drop_all(engine)
        engine.dispose()


@pytest.fixture
def client(session_factory):
    def override_get_db():
        with session_factory() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app, base_url="https://api.flowstudy.test") as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def user(session_factory) -> User:
    with session_factory() as db:
        created = User(
            name="Current Student",
            email="current.student@example.ac.uk",
            hashed_password=get_password_hash(PASSWORD),
            is_active=True,
        )
        db.add(created)
        db.commit()
        db.refresh(created)
        db.expunge(created)
        return created


@pytest.fixture
def sent_otps(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, str, str]]:
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(
        EmailService,
        "_send_api_email",
        lambda email, code, purpose: sent.append((email, code, purpose)),
    )
    return sent


def _login(client: TestClient, user: User) -> None:
    response = client.post(
        "/api/v1/auth/login",
        data={"username": user.email, "password": PASSWORD},
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert response.status_code == 200


def test_supported_university_email_domains_include_bpp() -> None:
    ensure_university_email("student@university.ac.uk")
    ensure_university_email("student@bpp.com")


def test_otp_limits_enforce_account_cooldown_and_hourly_cap() -> None:
    engine = create_engine("sqlite://")
    OTPRequestLimit.__table__.create(engine)
    started_at = datetime(2026, 8, 25, tzinfo=UTC)

    with Session(engine) as db:
        enforce_otp_issue_limits(
            db,
            email="student@example.ac.uk",
            purpose="reset",
            client_ip="203.0.113.10",
            now=started_at,
        )
        db.commit()

        with pytest.raises(OTPRequestThrottled) as cooldown:
            enforce_otp_issue_limits(
                db,
                email="student@example.ac.uk",
                purpose="reset",
                client_ip="203.0.113.10",
                now=started_at + timedelta(seconds=30),
            )
        db.rollback()
        assert cooldown.value.retry_after_seconds == 30

        for request_number in range(2, 6):
            enforce_otp_issue_limits(
                db,
                email="student@example.ac.uk",
                purpose="reset",
                client_ip="203.0.113.10",
                now=started_at + timedelta(seconds=61 * (request_number - 1)),
            )
            db.commit()

        with pytest.raises(OTPRequestThrottled):
            enforce_otp_issue_limits(
                db,
                email="student@example.ac.uk",
                purpose="reset",
                client_ip="203.0.113.10",
                now=started_at + timedelta(seconds=61 * 5),
            )

        records = db.query(OTPRequestLimit).all()
        assert len(records) == 2
        assert all("student@example.ac.uk" not in record.id for record in records)
        assert all("203.0.113.10" not in record.id for record in records)


def test_otp_limits_cap_one_ip_across_multiple_accounts() -> None:
    engine = create_engine("sqlite://")
    OTPRequestLimit.__table__.create(engine)
    started_at = datetime(2026, 8, 25, tzinfo=UTC)

    with Session(engine) as db:
        for index in range(20):
            enforce_otp_issue_limits(
                db,
                email=f"student{index}@example.ac.uk",
                purpose="register",
                client_ip="203.0.113.20",
                now=started_at,
            )
            db.commit()

        with pytest.raises(OTPRequestThrottled):
            enforce_otp_issue_limits(
                db,
                email="student20@example.ac.uk",
                purpose="register",
                client_ip="203.0.113.20",
                now=started_at,
            )


def test_registration_response_does_not_reveal_existing_account(
    client: TestClient,
    user: User,
    session_factory,
    sent_otps: list[tuple[str, str, str]],
) -> None:
    existing_response = client.post(
        "/api/v1/auth/register",
        json={"name": "Existing", "email": user.email, "password": PASSWORD},
        headers={"Origin": TRUSTED_ORIGIN},
    )
    new_response = client.post(
        "/api/v1/auth/register",
        json={
            "name": "New Student",
            "email": "new.student@example.ac.uk",
            "password": PASSWORD,
        },
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert existing_response.status_code == new_response.status_code == 202
    assert existing_response.json()["message"] == new_response.json()["message"]
    assert set(existing_response.json()) == set(new_response.json())
    assert sent_otps == [
        (
            "new.student@example.ac.uk",
            sent_otps[0][1],
            "register",
        )
    ]
    with session_factory() as db:
        assert (
            db.query(PendingRegistration)
            .filter(PendingRegistration.email == user.email)
            .count()
            == 0
        )


def test_otp_endpoint_returns_retry_after_during_resend_cooldown(
    client: TestClient,
    sent_otps: list[tuple[str, str, str]],
) -> None:
    payload = {
        "name": "Cooldown Student",
        "email": "cooldown.student@example.ac.uk",
        "password": PASSWORD,
    }
    first_response = client.post(
        "/api/v1/auth/register",
        json=payload,
        headers={"Origin": TRUSTED_ORIGIN},
    )
    second_response = client.post(
        "/api/v1/auth/register",
        json=payload,
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert first_response.status_code == 202
    assert second_response.status_code == 429
    assert 1 <= int(second_response.headers["Retry-After"]) <= 60
    assert len(sent_otps) == 1


def test_email_provider_failure_does_not_change_generic_registration_response(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    delivery_error = ResendError(
        code=503,
        error_type="service_unavailable",
        message="provider unavailable",
        suggested_action="retry later",
    )

    def fail_delivery(*_args) -> None:
        raise delivery_error

    monkeypatch.setattr(EmailService, "_send_api_email", fail_delivery)
    response = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Delivery Student",
            "email": "delivery.student@example.ac.uk",
            "password": PASSWORD,
        },
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 202
    assert response.json()["message"].startswith("If the request is eligible")


def test_password_reset_request_is_generic_for_missing_and_existing_accounts(
    client: TestClient,
    user: User,
    sent_otps: list[tuple[str, str, str]],
) -> None:
    missing_response = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "missing.student@example.ac.uk"},
        headers={"Origin": TRUSTED_ORIGIN},
    )
    existing_response = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": user.email},
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert missing_response.status_code == existing_response.status_code == 202
    assert missing_response.json() == existing_response.json()
    assert sent_otps == [(user.email, sent_otps[0][1], "reset")]


def test_edit_code_is_sent_to_current_email_and_bound_to_exact_change(
    client: TestClient,
    user: User,
    session_factory,
    sent_otps: list[tuple[str, str, str]],
) -> None:
    _login(client, user)
    original_session_id = client.cookies.get(REFRESH_COOKIE_NAME).split(".", 1)[0]
    requested_change = {
        "name": "Updated Student",
        "email": "updated.student@example.ac.uk",
    }

    request_response = client.post(
        "/api/v1/users/me/request-edit",
        json=requested_change,
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert request_response.status_code == 202
    assert len(sent_otps) == 1
    recipient, code, purpose = sent_otps[0]
    assert recipient == user.email
    assert purpose.startswith("edit_account:")

    changed_payload_response = client.patch(
        "/api/v1/users/me",
        json={**requested_change, "name": "Different Name", "code": code},
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert changed_payload_response.status_code == 400

    response = client.patch(
        "/api/v1/users/me",
        json={**requested_change, "code": code},
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert response.status_code == 200
    assert response.json()["reauthentication_required"] is True
    assert client.cookies.get(ACCESS_COOKIE_NAME) is None
    assert client.cookies.get(REFRESH_COOKIE_NAME) is None

    with session_factory() as db:
        stored_user = db.get(User, user.id)
        assert stored_user.email == requested_change["email"]
        assert stored_user.name == requested_change["name"]
        assert db.get(AuthSession, original_session_id).revoked_at is not None


def test_duplicate_email_change_fails_generically_and_consumes_code(
    client: TestClient,
    user: User,
    session_factory,
    sent_otps: list[tuple[str, str, str]],
) -> None:
    with session_factory() as db:
        db.add(
            User(
                name="Other Student",
                email="other.student@example.ac.uk",
                hashed_password=get_password_hash(PASSWORD),
                is_active=True,
            )
        )
        db.commit()
    _login(client, user)
    change = {"email": "other.student@example.ac.uk"}
    assert (
        client.post(
            "/api/v1/users/me/request-edit",
            json=change,
            headers={"Origin": TRUSTED_ORIGIN},
        ).status_code
        == 202
    )
    _recipient, code, purpose = sent_otps[0]

    response = client.patch(
        "/api/v1/users/me",
        json={**change, "code": code},
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert response.status_code == 409
    assert response.json() == {
        "detail": "Unable to apply the requested account change."
    }
    with session_factory() as db:
        assert (
            db.query(OTPCode)
            .filter(OTPCode.email == user.email, OTPCode.purpose == purpose)
            .count()
            == 0
        )


def test_account_deletion_revokes_session_and_clears_cookies(
    client: TestClient,
    user: User,
    session_factory,
    sent_otps: list[tuple[str, str, str]],
) -> None:
    _login(client, user)
    session_id = client.cookies.get(REFRESH_COOKIE_NAME).split(".", 1)[0]
    request_response = client.post(
        "/api/v1/users/me/request-delete",
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert request_response.status_code == 202
    recipient, code, purpose = sent_otps[0]
    assert (recipient, purpose) == (user.email, "delete_account")

    response = client.request(
        "DELETE",
        "/api/v1/users/me",
        json={"code": code},
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert response.status_code == 200
    assert client.cookies.get(ACCESS_COOKIE_NAME) is None
    assert client.cookies.get(REFRESH_COOKIE_NAME) is None
    with session_factory() as db:
        assert db.get(User, user.id) is None
        assert db.get(AuthSession, session_id) is None


@pytest.mark.parametrize(
    ("path", "method", "payload"),
    [
        ("/api/v1/users/settings", "PUT", {"theme": "attacker-theme"}),
        (
            "/api/v1/users/me/university",
            "PATCH",
            {"university_name": "Invented University"},
        ),
        ("/api/v1/users/me/notes", "PATCH", {"notes": "x" * 20_001}),
    ],
)
def test_account_fields_are_bounded_and_allowlisted(
    client: TestClient,
    user: User,
    path: str,
    method: str,
    payload: dict[str, str],
) -> None:
    _login(client, user)
    response = client.request(
        method,
        path,
        json=payload,
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert response.status_code == 422
