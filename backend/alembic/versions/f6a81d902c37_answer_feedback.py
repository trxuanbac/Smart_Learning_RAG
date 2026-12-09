"""Persist optional owner answer opinions on the existing messages table.

Revision ID: f6a81d902c37
Revises: e2c5b93a7d10
"""

from alembic import op
import sqlalchemy as sa

revision = "f6a81d902c37"
down_revision = "e2c5b93a7d10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("messages") as batch:
        batch.add_column(sa.Column("feedback_rating", sa.String(16), nullable=True))
        batch.add_column(sa.Column("feedback_reason", sa.String(32), nullable=True))
        batch.add_column(sa.Column("feedback_note", sa.Text(), nullable=True))
        batch.add_column(
            sa.Column("feedback_updated_at", sa.DateTime(timezone=True), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("messages") as batch:
        batch.drop_column("feedback_updated_at")
        batch.drop_column("feedback_note")
        batch.drop_column("feedback_reason")
        batch.drop_column("feedback_rating")
