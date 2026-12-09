"""Add private session revocations on users without changing existing identities.

Revision ID: b7d23c1f90a4
Revises: a92d7ef403b1
"""

from alembic import op
import sqlalchemy as sa

revision = "b7d23c1f90a4"
down_revision = "a92d7ef403b1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("revoked_access_tokens", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("email_verification_token_hash", sa.String(64), nullable=True))
        batch.add_column(
            sa.Column("email_verification_expires_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch.add_column(
            sa.Column("email_verification_requested_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch.create_unique_constraint(
            "uq_users_email_verification_token_hash", ["email_verification_token_hash"]
        )


def downgrade() -> None:
    users = sa.table("users", sa.column("revoked_access_tokens", sa.JSON()))
    revocations = sa.select(users.c.revoked_access_tokens).where(
        users.c.revoked_access_tokens.is_not(None)
    )
    # Decode JSON across database dialects, including JSON null versus SQL NULL.
    # Only null or empty lists are safe; retain non-empty and malformed state.
    with op.get_bind().execute(revocations) as rows:
        if any(entries is not None and entries != [] for entries in rows.scalars()):
            raise RuntimeError(
                "Cannot downgrade while revoked sessions require per-token revocation state; "
                "preserve the current schema or restore a reviewed checkpoint"
            )
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("uq_users_email_verification_token_hash", type_="unique")
        batch.drop_column("email_verification_requested_at")
        batch.drop_column("email_verification_expires_at")
        batch.drop_column("email_verification_token_hash")
        batch.drop_column("email_verified_at")
        batch.drop_column("revoked_access_tokens")
