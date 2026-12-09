"""Add hashed password recovery and credential session versions to users.

Revision ID: c4f8a1d92e70
Revises: 8b13f6a29c40
"""

from alembic import op
import sqlalchemy as sa

revision = "c4f8a1d92e70"
down_revision = "8b13f6a29c40"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("token_version", sa.Integer(), nullable=False, server_default=sa.text("0"))
        )
        batch.add_column(sa.Column("password_reset_token_hash", sa.String(64), nullable=True))
        batch.add_column(
            sa.Column("password_reset_expires_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch.add_column(
            sa.Column("password_reset_requested_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch.create_unique_constraint(
            "uq_users_password_reset_token_hash", ["password_reset_token_hash"]
        )


def downgrade() -> None:
    revoked = (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM users WHERE token_version > 0"))
        .scalar_one()
    )
    if revoked:
        raise RuntimeError(
            "Cannot downgrade while revoked sessions require token versions; preserve the current schema or restore a reviewed checkpoint"
        )
    # Downgrading deliberately ends the recovery capability; login methods stay intact.
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("uq_users_password_reset_token_hash", type_="unique")
        batch.drop_column("password_reset_requested_at")
        batch.drop_column("password_reset_expires_at")
        batch.drop_column("password_reset_token_hash")
        batch.drop_column("token_version")
