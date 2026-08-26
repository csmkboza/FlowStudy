from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import get_password_hash
from app.db.database import Base, get_db
from app.main import app
from app.models.auth_session import AuthSession
from app.models.user import User
from app.services.email import EmailService
from app.services.sessions import ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME

TRUSTED_ORIGIN = "https://flowstudy.co.uk"


@pytest.fixture
def session_factory():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    tables = [User.__table__, AuthSession.__table__]
    Base.metadata.create_all(engine, tables=tables)
    factory = sessionmaker(bind=engine)
    try:
        yield factory
    finally:
        Base.metadata.drop_all(engine, tables=reversed(tables))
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
        user = User(
            name="Session Student",
            email="session.student@example.ac.uk",
            hashed_password=get_password_hash("correct-horse-battery"),
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        db.expunge(user)
        return user


def login(client: TestClient, user: User):
    return client.post(
        "/api/v1/auth/login",
        data={"username": user.email, "password": "correct-horse-battery"},
        headers={"Origin": TRUSTED_ORIGIN},
    )


def test_login_uses_http_only_cookies_not_a_bearer_body(
    client: TestClient, user: User
) -> None:
    response = login(client, user)

    assert response.status_code == 200
    assert response.json() == {"message": "Authenticated"}
    assert "access_token" not in response.text
    assert client.cookies.get(ACCESS_COOKIE_NAME)
    assert client.cookies.get(REFRESH_COOKIE_NAME)

    set_cookie_headers = response.headers.get_list("set-cookie")
    assert len(set_cookie_headers) == 2
    assert all("HttpOnly" in header for header in set_cookie_headers)
    assert all("Secure" in header for header in set_cookie_headers)
    assert all("SameSite=lax" in header for header in set_cookie_headers)

    session_response = client.get("/api/v1/auth/session")
    assert session_response.status_code == 200
    assert session_response.json()["email"] == user.email


def test_refresh_rotates_tokens_and_rejects_replay_after_grace_period(
    client: TestClient, user: User, session_factory
) -> None:
    assert login(client, user).status_code == 200
    original_refresh = client.cookies.get(REFRESH_COOKIE_NAME)
    client.cookies.delete(ACCESS_COOKIE_NAME)

    refresh_response = client.post(
        "/api/v1/auth/refresh", headers={"Origin": TRUSTED_ORIGIN}
    )
    assert refresh_response.status_code == 200
    assert client.cookies.get(ACCESS_COOKIE_NAME)
    assert client.cookies.get(REFRESH_COOKIE_NAME) != original_refresh

    session_id = original_refresh.split(".", 1)[0]
    client.cookies.delete(REFRESH_COOKIE_NAME)
    client.cookies.set(REFRESH_COOKIE_NAME, original_refresh)
    parallel_response = client.post(
        "/api/v1/auth/refresh", headers={"Origin": TRUSTED_ORIGIN}
    )
    assert parallel_response.status_code == 200
    assert not any(
        header.startswith(f"{REFRESH_COOKIE_NAME}=")
        for header in parallel_response.headers.get_list("set-cookie")
    )

    with session_factory() as db:
        auth_session = db.get(AuthSession, session_id)
        assert auth_session.revoked_at is None
        auth_session.previous_token_valid_until = datetime.now(UTC) - timedelta(
            seconds=1
        )
        db.commit()

    replay_response = client.post(
        "/api/v1/auth/refresh", headers={"Origin": TRUSTED_ORIGIN}
    )
    assert replay_response.status_code == 401

    with session_factory() as db:
        assert db.get(AuthSession, session_id).revoked_at is not None


def test_logout_revokes_the_database_session(
    client: TestClient, user: User, session_factory
) -> None:
    assert login(client, user).status_code == 200
    session_id = client.cookies.get(REFRESH_COOKIE_NAME).split(".", 1)[0]

    response = client.post(
        "/api/v1/auth/logout", headers={"Origin": TRUSTED_ORIGIN}
    )

    assert response.status_code == 200
    assert client.cookies.get(ACCESS_COOKIE_NAME) is None
    assert client.cookies.get(REFRESH_COOKIE_NAME) is None
    with session_factory() as db:
        assert db.get(AuthSession, session_id).revoked_at is not None


def test_password_reset_revokes_all_sessions(
    client: TestClient,
    user: User,
    session_factory,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert login(client, user).status_code == 200
    monkeypatch.setattr(EmailService, "consume_otp", lambda *_args: True)

    response = client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": user.email,
            "otp": "123456",
            "new_password": "new-correct-horse-battery",
        },
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 200
    with session_factory() as db:
        sessions = db.query(AuthSession).filter(AuthSession.user_id == user.id).all()
        assert sessions
        assert all(session.revoked_at is not None for session in sessions)
    assert client.get("/api/v1/auth/session").status_code == 401


def test_untrusted_browser_origin_is_rejected(client: TestClient, user: User) -> None:
    response = client.post(
        "/api/v1/auth/login",
        data={"username": user.email, "password": "correct-horse-battery"},
        headers={"Origin": "https://attacker.example"},
    )

    assert response.status_code == 403
    assert client.cookies.get(ACCESS_COOKIE_NAME) is None


def test_api_responses_have_browser_security_and_no_store_headers(
    client: TestClient,
) -> None:
    response = client.get("/api/v1/auth/session")

    assert response.status_code == 401
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["pragma"] == "no-cache"
    assert response.headers["content-security-policy"].startswith(
        "default-src 'none'"
    )
    assert response.headers["referrer-policy"] == "no-referrer"
    assert response.headers["permissions-policy"].startswith("camera=()")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["strict-transport-security"] == "max-age=31536000"


def test_inactive_user_cannot_create_a_session(
    client: TestClient, user: User, session_factory
) -> None:
    with session_factory() as db:
        stored_user = db.get(User, user.id)
        stored_user.is_active = False
        db.commit()

    response = login(client, user)

    assert response.status_code == 401
    assert client.cookies.get(ACCESS_COOKIE_NAME) is None
    with session_factory() as db:
        assert db.query(AuthSession).count() == 0
