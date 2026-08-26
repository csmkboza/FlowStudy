import os
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import uuid4

from fastapi import Response
from sqlalchemy.orm import Session

from app.core.security import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    REFRESH_TOKEN_EXPIRE_DAYS,
    build_refresh_token,
    create_access_token,
    hash_refresh_secret,
    new_refresh_secret,
)
from app.models.auth_session import AuthSession

COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() not in {
    "0",
    "false",
    "no",
}
COOKIE_SAMESITE: Literal["lax"] = "lax"
COOKIE_PREFIX = "__Host-" if COOKIE_SECURE else ""
ACCESS_COOKIE_NAME = f"{COOKIE_PREFIX}flowstudy_access"
REFRESH_COOKIE_NAME = f"{COOKIE_PREFIX}flowstudy_refresh"


def _cookie_options(max_age: int) -> dict:
    options = {
        "httponly": True,
        "secure": COOKIE_SECURE,
        "samesite": COOKIE_SAMESITE,
        "path": "/",
        "max_age": max_age,
    }
    return options


def set_access_cookie(response: Response, *, user_id: int, session_id: str) -> None:
    response.set_cookie(
        ACCESS_COOKIE_NAME,
        create_access_token(user_id, session_id),
        **_cookie_options(ACCESS_TOKEN_EXPIRE_MINUTES * 60),
    )


def set_session_cookies(
    response: Response, *, user_id: int, session_id: str, refresh_secret: str
) -> None:
    set_access_cookie(response, user_id=user_id, session_id=session_id)
    response.set_cookie(
        REFRESH_COOKIE_NAME,
        build_refresh_token(session_id, refresh_secret),
        **_cookie_options(REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60),
    )


def clear_session_cookies(response: Response) -> None:
    response.delete_cookie(
        ACCESS_COOKIE_NAME,
        path="/",
        secure=COOKIE_SECURE,
        httponly=True,
        samesite=COOKIE_SAMESITE,
    )
    response.delete_cookie(
        REFRESH_COOKIE_NAME,
        path="/",
        secure=COOKIE_SECURE,
        httponly=True,
        samesite=COOKIE_SAMESITE,
    )


def revoke_user_sessions(db: Session, user_id: int, now: datetime | None = None) -> int:
    revoked_at = now or datetime.now(UTC)
    return (
        db.query(AuthSession)
        .filter(
            AuthSession.user_id == user_id,
            AuthSession.revoked_at.is_(None),
        )
        .update({AuthSession.revoked_at: revoked_at}, synchronize_session=False)
    )


def create_session(db: Session, response: Response, user_id: int) -> AuthSession:
    now = datetime.now(UTC)
    refresh_secret = new_refresh_secret()
    session = AuthSession(
        id=str(uuid4()),
        user_id=user_id,
        refresh_token_hash=hash_refresh_secret(refresh_secret),
        created_at=now,
        last_used_at=now,
        expires_at=now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(session)
    db.commit()
    set_session_cookies(
        response,
        user_id=user_id,
        session_id=session.id,
        refresh_secret=refresh_secret,
    )
    return session
