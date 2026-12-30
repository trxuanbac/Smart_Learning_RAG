"""Per-student question and option shuffling flag on study sets."""

from alembic import op
import sqlalchemy as sa

revision = "a2f8c4e19d53"
down_revision = "f31c84b76dae"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("study_sets") as batch:
        batch.add_column(
            sa.Column(
                "shuffle_questions",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("study_sets") as batch:
        batch.drop_column("shuffle_questions")
