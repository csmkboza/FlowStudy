"""Index telemetry retention and health-stat queries.

Revision ID: c84f21b73d90
Revises: f17c8b09a2e4
"""

from collections.abc import Sequence

from alembic import op

revision: str = "c84f21b73d90"
down_revision: str | Sequence[str] | None = "f17c8b09a2e4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_telemetry_events_user_timestamp",
        "telemetry_events",
        ["user_id", "timestamp"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_telemetry_events_user_timestamp",
        table_name="telemetry_events",
    )
