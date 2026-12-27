"""Study library, publication windows and soft deletion."""

from alembic import op
import sqlalchemy as sa

revision = "f31c84b76dae"
down_revision = "e9b42c1a8f31"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("study_sets") as batch:
        batch.add_column(sa.Column("kind", sa.String(16), nullable=False, server_default="set"))
        batch.add_column(sa.Column("version_of", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("opens_at", sa.DateTime(timezone=True)))
        batch.add_column(sa.Column("deleted_at", sa.DateTime(timezone=True)))
        batch.add_column(sa.Column("attempt_limit", sa.Integer()))
        batch.create_index("ix_study_sets_version_of", ["version_of"])


def downgrade() -> None:
    # Old code cannot distinguish archived and bank rows from live sets.
    op.execute("DELETE FROM study_sets WHERE kind <> 'set'")
    op.execute("UPDATE study_sets SET published = false WHERE deleted_at IS NOT NULL OR opens_at IS NOT NULL OR attempt_limit IS NOT NULL")
    with op.batch_alter_table("study_sets") as batch:
        batch.drop_index("ix_study_sets_version_of")
        for name in ("kind", "version_of", "opens_at", "deleted_at", "attempt_limit"):
            batch.drop_column(name)
