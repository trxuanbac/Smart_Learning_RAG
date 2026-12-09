"""Add durable document processing metadata without changing legacy statuses.

Revision ID: 67ad48c12ef0
Revises: 4e24e92a8f36
"""

from alembic import op
import sqlalchemy as sa

revision = "67ad48c12ef0"
down_revision = "4e24e92a8f36"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("documents") as batch:
        batch.add_column(sa.Column("processing_stage", sa.String(32), nullable=True))
        batch.add_column(sa.Column("processing_error", sa.String(500), nullable=True))
        batch.add_column(sa.Column("processing_attempts", sa.Integer(), server_default=sa.text("0"), nullable=False))
        batch.create_check_constraint("nonnegative_processing_attempts", "processing_attempts >= 0")


def downgrade() -> None:
    with op.batch_alter_table("documents") as batch:
        batch.drop_constraint("nonnegative_processing_attempts", type_="check")
        batch.drop_column("processing_attempts")
        batch.drop_column("processing_error")
        batch.drop_column("processing_stage")
