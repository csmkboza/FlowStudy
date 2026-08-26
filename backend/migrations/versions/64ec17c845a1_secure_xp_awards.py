"""Secure Arena and Focus XP awards.

Revision ID: 64ec17c845a1
Revises: 6de217760e64
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "64ec17c845a1"
down_revision: str | Sequence[str] | None = "6de217760e64"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Existing deployments may have this table from the former create_all startup
    # side effect even though the applied telemetry migration was empty.
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS telemetry_events (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            event_type VARCHAR NOT NULL,
            event_data JSONB,
            timestamp TIMESTAMP WITH TIME ZONE NOT NULL
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_telemetry_events_event_type "
        "ON telemetry_events (event_type)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_telemetry_events_id ON telemetry_events (id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_telemetry_events_user_id "
        "ON telemetry_events (user_id)"
    )

    op.create_table(
        "challenge_attempts",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("attempt_day", sa.Date(), nullable=False),
        sa.Column("module_name", sa.String(length=120), nullable=False),
        sa.Column("difficulty", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("questions", sa.JSON(), nullable=False),
        sa.Column("answers", sa.JSON(), nullable=False),
        sa.Column("correct_count", sa.Integer(), nullable=False),
        sa.Column("xp_awarded", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_challenge_attempts_user_day",
        "challenge_attempts",
        ["user_id", "attempt_day"],
        unique=False,
    )
    op.create_index(
        op.f("ix_challenge_attempts_user_id"),
        "challenge_attempts",
        ["user_id"],
        unique=False,
    )
    op.create_table(
        "focus_sessions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False),
        sa.Column("xp_awarded", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_focus_sessions_user_id"),
        "focus_sessions",
        ["user_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_focus_sessions_user_id"), table_name="focus_sessions")
    op.drop_table("focus_sessions")
    op.drop_index(
        op.f("ix_challenge_attempts_user_id"), table_name="challenge_attempts"
    )
    op.drop_index("ix_challenge_attempts_user_day", table_name="challenge_attempts")
    op.drop_table("challenge_attempts")
