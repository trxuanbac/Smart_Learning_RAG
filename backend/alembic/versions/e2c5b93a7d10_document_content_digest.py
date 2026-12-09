"""Add private content digests for scoped duplicate upload detection.

Revision ID: e2c5b93a7d10
Revises: c4f8a1d92e70
"""

from alembic import op
import sqlalchemy as sa

revision = "e2c5b93a7d10"
down_revision = "c4f8a1d92e70"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Leave legacy originals intact; their digests are verified only on upload."""
    with op.batch_alter_table("documents") as batch:
        batch.add_column(sa.Column("content_sha256", sa.String(64), nullable=True))
        batch.create_index(
            "ix_documents_upload_digest",
            ["uploader_id", "visibility", "subject_id", "content_sha256"],
            unique=False,
        )


def downgrade() -> None:
    """Remove only the additive lookup metadata, preserving all documents."""
    with op.batch_alter_table("documents") as batch:
        batch.drop_index("ix_documents_upload_digest")
        batch.drop_column("content_sha256")
