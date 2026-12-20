"""Store an optional own profile photo on users.

Revision ID: a7c3e5f19b24
Revises: 7d2e9a41c3b8
"""

from alembic import op
import sqlalchemy as sa

revision = "a7c3e5f19b24"
down_revision = "7d2e9a41c3b8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("avatar_image", sa.LargeBinary(), nullable=True))
        batch.add_column(sa.Column("avatar_mime", sa.String(32), nullable=True))
        batch.add_column(
            sa.Column("avatar_updated_at", sa.DateTime(timezone=True), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("avatar_updated_at")
        batch.drop_column("avatar_mime")
        batch.drop_column("avatar_image")
