"""Persist versioned structural metadata for newly indexed Word originals.

Revision ID: c9e51b7d2a83
Revises: b7d23c1f90a4
"""

from alembic import op
import sqlalchemy as sa

revision = "c9e51b7d2a83"
down_revision = "b7d23c1f90a4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Keep legacy snapshots null; never reindex or backfill existing documents."""
    with op.batch_alter_table("documents") as batch:
        batch.add_column(sa.Column("word_structure", sa.JSON(), nullable=True))


def downgrade() -> None:
    """Remove only the optional sidecar and preserve original source snapshots."""
    with op.batch_alter_table("documents") as batch:
        batch.drop_column("word_structure")
