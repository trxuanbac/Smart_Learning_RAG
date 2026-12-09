"""Add Google identities while preserving password accounts and the eight tables.

Revision ID: 8b13f6a29c40
Revises: 67ad48c12ef0
"""

from alembic import op
import sqlalchemy as sa

revision = "8b13f6a29c40"
down_revision = "67ad48c12ef0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("google_subject", sa.String(255), nullable=True))
        batch.alter_column("password_hash", existing_type=sa.String(255), nullable=True)
        batch.create_unique_constraint("uq_users_google_subject", ["google_subject"])
        batch.create_check_constraint(
            op.f("ck_users_user_has_login_method"),
            "password_hash IS NOT NULL OR google_subject IS NOT NULL",
        )


def downgrade() -> None:
    """Refuse to discard linked identities, including Google-only login methods."""
    linked = (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM users WHERE google_subject IS NOT NULL"))
        .scalar_one()
    )
    if linked:
        raise RuntimeError(
            "Cannot downgrade while Google identities are linked; preserve accounts and resolve login methods first"
        )
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint(op.f("ck_users_user_has_login_method"), type_="check")
        batch.drop_constraint("uq_users_google_subject", type_="unique")
        batch.alter_column("password_hash", existing_type=sa.String(255), nullable=False)
        batch.drop_column("google_subject")
