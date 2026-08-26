"""Enforce non-null user progression and session defaults.

Revision ID: a41d9f0c7b26
Revises: e92f4c18b7a3
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a41d9f0c7b26"
down_revision: str | Sequence[str] | None = "e92f4c18b7a3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    users = sa.table(
        "users",
        sa.column("is_active", sa.Boolean()),
        sa.column("level", sa.Integer()),
        sa.column("xp", sa.Integer()),
        sa.column("theme", sa.String()),
    )
    op.execute(
        users.update()
        .where(users.c.is_active.is_(None))
        .values(is_active=True)
    )
    op.execute(users.update().where(users.c.level.is_(None)).values(level=1))
    op.execute(users.update().where(users.c.xp.is_(None)).values(xp=0))
    op.execute(
        users.update().where(users.c.theme.is_(None)).values(theme="default")
    )

    op.alter_column(
        "users",
        "is_active",
        existing_type=sa.Boolean(),
        nullable=False,
        server_default=sa.true(),
    )
    op.alter_column(
        "users",
        "level",
        existing_type=sa.Integer(),
        nullable=False,
        server_default="1",
    )
    op.alter_column(
        "users",
        "xp",
        existing_type=sa.Integer(),
        nullable=False,
        server_default="0",
    )
    op.alter_column(
        "users",
        "theme",
        existing_type=sa.String(),
        nullable=False,
        server_default="default",
    )


def downgrade() -> None:
    op.alter_column(
        "users",
        "theme",
        existing_type=sa.String(),
        nullable=True,
        server_default=None,
    )
    op.alter_column(
        "users",
        "xp",
        existing_type=sa.Integer(),
        nullable=True,
        server_default=None,
    )
    op.alter_column(
        "users",
        "level",
        existing_type=sa.Integer(),
        nullable=True,
        server_default=None,
    )
    op.alter_column(
        "users",
        "is_active",
        existing_type=sa.Boolean(),
        nullable=True,
        server_default=None,
    )
