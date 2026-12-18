"""Class groups, timed study sets with due dates, and per-item answers.

Adds two tables (class_groups, class_group_members) and nullable columns on
study_sets and study_attempts. The eight core tables are unchanged, and
existing study sets keep working: no group means the whole subject, no time
limit means practice mode, and attempts without answers still count.

Revision ID: 7d2e9a41c3b8
Revises: 1c7e4b92d5a0
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "7d2e9a41c3b8"
down_revision: Union[str, None] = "1c7e4b92d5a0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "class_groups",
        sa.Column("subject_id", sa.Uuid(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name=op.f("fk_class_groups_created_by_users"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["subject_id"], ["subjects.id"], name=op.f("fk_class_groups_subject_id_subjects"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_class_groups")),
        sa.UniqueConstraint("subject_id", "name", name="uq_class_groups_subject_name"),
    )
    op.create_index(op.f("ix_class_groups_subject_id"), "class_groups", ["subject_id"], unique=False)
    op.create_table(
        "class_group_members",
        sa.Column("group_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["class_groups.id"], name=op.f("fk_class_group_members_group_id_class_groups"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_class_group_members_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_class_group_members")),
        sa.UniqueConstraint("group_id", "user_id", name="uq_class_group_members_group_user"),
    )
    op.create_index(op.f("ix_class_group_members_group_id"), "class_group_members", ["group_id"], unique=False)
    op.create_index(op.f("ix_class_group_members_user_id"), "class_group_members", ["user_id"], unique=False)
    with op.batch_alter_table("study_sets") as batch:
        batch.add_column(sa.Column("class_group_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("time_limit_minutes", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("due_at", sa.DateTime(timezone=True), nullable=True))
        batch.create_foreign_key(
            op.f("fk_study_sets_class_group_id_class_groups"),
            "class_groups",
            ["class_group_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch.create_index(op.f("ix_study_sets_class_group_id"), ["class_group_id"], unique=False)
    with op.batch_alter_table("study_attempts") as batch:
        batch.add_column(sa.Column("answers", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("duration_seconds", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("late", sa.Boolean(), server_default=sa.text("false"), nullable=False))
        batch.create_check_constraint(
            op.f("ck_study_attempts_valid_duration"),
            "duration_seconds IS NULL OR duration_seconds >= 0",
        )


def downgrade() -> None:
    with op.batch_alter_table("study_attempts") as batch:
        batch.drop_constraint(op.f("ck_study_attempts_valid_duration"), type_="check")
        batch.drop_column("late")
        batch.drop_column("duration_seconds")
        batch.drop_column("answers")
    with op.batch_alter_table("study_sets") as batch:
        batch.drop_index(op.f("ix_study_sets_class_group_id"))
        batch.drop_constraint(op.f("fk_study_sets_class_group_id_class_groups"), type_="foreignkey")
        batch.drop_column("due_at")
        batch.drop_column("time_limit_minutes")
        batch.drop_column("class_group_id")
    op.drop_index(op.f("ix_class_group_members_user_id"), table_name="class_group_members")
    op.drop_index(op.f("ix_class_group_members_group_id"), table_name="class_group_members")
    op.drop_table("class_group_members")
    op.drop_index(op.f("ix_class_groups_subject_id"), table_name="class_groups")
    op.drop_table("class_groups")
