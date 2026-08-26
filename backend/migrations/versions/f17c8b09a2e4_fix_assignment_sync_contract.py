"""Fix the persisted assignment synchronization contract.

Revision ID: f17c8b09a2e4
Revises: d32ad4a6fe91
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f17c8b09a2e4"
down_revision: str | Sequence[str] | None = "d32ad4a6fe91"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

status_enum = sa.Enum(
    "PENDING",
    "IN_PROGRESS",
    "COMPLETED",
    name="statusenum",
)
priority_enum = sa.Enum("LOW", "MEDIUM", "HIGH", name="priorityenum")


def upgrade() -> None:
    op.execute(
        "UPDATE assignments SET status = 'PENDING'::statusenum "
        "WHERE status IS NULL"
    )
    op.execute(
        "UPDATE assignments SET priority = 'MEDIUM'::priorityenum "
        "WHERE priority IS NULL"
    )
    op.alter_column(
        "assignments",
        "status",
        existing_type=status_enum,
        nullable=False,
    )
    op.alter_column(
        "assignments",
        "priority",
        existing_type=priority_enum,
        nullable=False,
    )
    op.alter_column(
        "assignments",
        "canvas_id",
        existing_type=sa.Integer(),
        type_=sa.String(),
        existing_nullable=True,
        postgresql_using="canvas_id::text",
    )
    op.execute(
        "DELETE FROM assignments AS duplicate "
        "USING assignments AS canonical "
        "WHERE duplicate.user_id = canonical.user_id "
        "AND duplicate.canvas_id = canonical.canvas_id "
        "AND duplicate.canvas_id IS NOT NULL "
        "AND duplicate.id > canonical.id"
    )
    op.create_unique_constraint(
        "uq_assignments_user_canvas_id",
        "assignments",
        ["user_id", "canvas_id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "uq_assignments_user_canvas_id",
        "assignments",
        type_="unique",
    )
    op.execute(
        "UPDATE assignments SET canvas_id = NULL "
        "WHERE canvas_id IS NOT NULL AND canvas_id !~ '^[0-9]+$'"
    )
    op.alter_column(
        "assignments",
        "canvas_id",
        existing_type=sa.String(),
        type_=sa.Integer(),
        existing_nullable=True,
        postgresql_using="canvas_id::integer",
    )
    op.alter_column(
        "assignments",
        "priority",
        existing_type=priority_enum,
        nullable=True,
    )
    op.alter_column(
        "assignments",
        "status",
        existing_type=status_enum,
        nullable=True,
    )
