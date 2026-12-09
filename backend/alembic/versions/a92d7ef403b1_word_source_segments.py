"""Preserve the exact Word source positions used at indexing time.

Revision ID: a92d7ef403b1
Revises: f6a81d902c37
"""

from alembic import op
import sqlalchemy as sa

revision = "a92d7ef403b1"
down_revision = "f6a81d902c37"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """NULL legacy rows keep native-only extraction; no reindex or backfill."""
    with op.batch_alter_table("documents") as batch:
        batch.add_column(sa.Column("word_source_segments", sa.JSON(), nullable=True))


def downgrade() -> None:
    """Remove only captured text; original documents and chunks are preserved."""
    with op.batch_alter_table("documents") as batch:
        batch.drop_column("word_source_segments")
