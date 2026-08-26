"""Harden registration and OTP storage.

Revision ID: 6de217760e64
Revises: 9018c5e35f4a
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "6de217760e64"
down_revision: str | Sequence[str] | None = "9018c5e35f4a"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "otp_codes",
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.add_column(
        "otp_codes",
        sa.Column("failed_attempts", sa.Integer(), server_default="0", nullable=False),
    )
    op.create_table(
        "pending_registrations",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("hashed_password", sa.String(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_pending_registrations_email"),
        "pending_registrations",
        ["email"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_pending_registrations_email"),
        table_name="pending_registrations",
    )
    op.drop_table("pending_registrations")
    op.drop_column("otp_codes", "failed_attempts")
    op.drop_column("otp_codes", "created_at")
