import hashlib
import hmac
import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import SECRET_KEY
from app.models.otp_request_limit import OTPRequestLimit

OTP_WINDOW = timedelta(hours=1)
OTP_ACCOUNT_COOLDOWN = timedelta(seconds=60)
OTP_ACCOUNT_MAX_REQUESTS = 5
OTP_IP_MAX_REQUESTS = 20
OTP_LIMIT_RETENTION = timedelta(days=2)


@dataclass(frozen=True)
class OTPRequestThrottled(Exception):
    retry_after_seconds: int


def request_client_ip(request: Request) -> str:
    """Return the directly connected peer without trusting forwarding headers."""
    return request.client.host if request.client is not None else "unknown"


def _limit_id(scope: str, purpose: str, value: str) -> str:
    normalized_value = value.strip().lower()
    message = f"otp-limit:{scope}:{purpose}:{normalized_value}".encode()
    return hmac.new(SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _retry_after(delta: timedelta) -> int:
    return max(1, math.ceil(delta.total_seconds()))


def _locked_limit(
    db: Session,
    *,
    limit_id: str,
    scope: str,
    purpose: str,
    now: datetime,
) -> OTPRequestLimit:
    record = (
        db.query(OTPRequestLimit)
        .filter(OTPRequestLimit.id == limit_id)
        .with_for_update()
        .first()
    )
    if record is not None:
        return record

    try:
        with db.begin_nested():
            record = OTPRequestLimit(
                id=limit_id,
                scope=scope,
                purpose=purpose,
                request_count=0,
                window_started_at=now,
            )
            db.add(record)
            db.flush()
    except IntegrityError:
        record = (
            db.query(OTPRequestLimit)
            .filter(OTPRequestLimit.id == limit_id)
            .with_for_update()
            .one()
        )
    return record


def enforce_otp_issue_limits(
    db: Session,
    *,
    email: str,
    purpose: str,
    client_ip: str,
    now: datetime | None = None,
) -> None:
    checked_at = (now or datetime.now(UTC)).astimezone(UTC)
    db.query(OTPRequestLimit).filter(
        OTPRequestLimit.window_started_at < checked_at - OTP_LIMIT_RETENTION
    ).delete(synchronize_session=False)
    limit_specs = sorted(
        (
            ("account", email, OTP_ACCOUNT_MAX_REQUESTS),
            ("ip", client_ip, OTP_IP_MAX_REQUESTS),
        ),
        key=lambda item: _limit_id(item[0], purpose, item[1]),
    )

    records: list[tuple[OTPRequestLimit, int]] = []
    for scope, value, maximum in limit_specs:
        record = _locked_limit(
            db,
            limit_id=_limit_id(scope, purpose, value),
            scope=scope,
            purpose=purpose,
            now=checked_at,
        )
        records.append((record, maximum))

    for record, maximum in records:
        window_started_at = _as_utc(record.window_started_at)
        if checked_at - window_started_at >= OTP_WINDOW:
            record.window_started_at = checked_at
            record.request_count = 0
            record.last_requested_at = None
            window_started_at = checked_at

        if record.scope == "account" and record.last_requested_at is not None:
            last_requested_at = _as_utc(record.last_requested_at)
            elapsed = checked_at - last_requested_at
            if elapsed < OTP_ACCOUNT_COOLDOWN:
                raise OTPRequestThrottled(_retry_after(OTP_ACCOUNT_COOLDOWN - elapsed))

        if record.request_count >= maximum:
            raise OTPRequestThrottled(
                _retry_after(window_started_at + OTP_WINDOW - checked_at)
            )

    for record, _maximum in records:
        record.request_count += 1
        record.last_requested_at = checked_at
    db.flush()
