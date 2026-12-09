"""Add optional content-free generation observations; preserve legacy messages.

Revision ID: d3f71a2c9b60
Revises: c9e51b7d2a83
"""

from alembic import op
import sqlalchemy as sa

revision = "d3f71a2c9b60"
down_revision = "c9e51b7d2a83"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("messages") as batch:
        batch.add_column(sa.Column("generation_metadata", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("messages") as batch:
        batch.drop_column("generation_metadata")
