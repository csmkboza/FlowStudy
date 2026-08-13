"""add focus_notes to users

Revision ID: 8f7c2a1b6d3e
Revises: 5215b95c23be
Create Date: 2026-08-13 10:39:31.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8f7c2a1b6d3e'
down_revision: Union[str, Sequence[str], None] = '5215b95c23be'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Add a nullable TEXT column with an empty-string server default for safety
    op.add_column('users', sa.Column('focus_notes', sa.Text(), nullable=True, server_default=sa.text("''")))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('users', 'focus_notes')
