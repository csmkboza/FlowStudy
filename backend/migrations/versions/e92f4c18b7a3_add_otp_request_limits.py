"""Add durable OTP issuance limits.

Revision ID: e92f4c18b7a3
Revises: c84f21b73d90
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e92f4c18b7a3"
down_revision: str | Sequence[str] | None = "c84f21b73d90"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "otp_request_limits",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("scope", sa.String(length=16), nullable=False),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("request_count", sa.Integer(), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_requested_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_otp_request_limits_window_started_at"),
        "otp_request_limits",
        ["window_started_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_otp_request_limits_window_started_at"),
        table_name="otp_request_limits",
    )
    op.drop_table("otp_request_limits")
