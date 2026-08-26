"""Add telemetry_events table

Revision ID: 9018c5e35f4a
Revises: a9bbee4d42af
Create Date: 2026-08-17 20:53:50.866974

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "9018c5e35f4a"
down_revision: str | Sequence[str] | None = "a9bbee4d42af"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "telemetry_events",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("event_type", sa.String(), nullable=False),
        sa.Column("event_data", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_telemetry_events_event_type"),
        "telemetry_events",
        ["event_type"],
        unique=False,
    )
    op.create_index(
        op.f("ix_telemetry_events_id"),
        "telemetry_events",
        ["id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_telemetry_events_user_id"),
        "telemetry_events",
        ["user_id"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_telemetry_events_user_id"), table_name="telemetry_events")
    op.drop_index(op.f("ix_telemetry_events_id"), table_name="telemetry_events")
    op.drop_index(op.f("ix_telemetry_events_event_type"), table_name="telemetry_events")
    op.drop_table("telemetry_events")
