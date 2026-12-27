"""Allow SUBJECT conversations to filter an optional subset of subject documents.

Null means all accessible READY shared documents of the subject (preserving
legacy conversations and dynamic whole-subject Q&A); a JSON list of document
UUID strings restricts retrieval and study-quiz generation to those documents.
No new table is added, keeping the 15-table schema invariant intact.

Revision ID: e9b42c1a8f31
Revises: a7c3e5f19b24
"""

from alembic import op
import sqlalchemy as sa

revision = "e9b42c1a8f31"
down_revision = "a7c3e5f19b24"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("conversations") as batch:
        batch.add_column(sa.Column("selected_document_ids", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("conversations") as batch:
        batch.drop_column("selected_document_ids")
