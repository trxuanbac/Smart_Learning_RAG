"""User lookup and locking queries for account management."""

from collections.abc import Iterable
from sqlalchemy import func, or_, select
from uuid import UUID
from app.core.enums import UserRole
from app.models.user import User
from app.repositories.base import BaseRepository


class UserRepository(BaseRepository[User]):
    model = User

    def get_many(self, user_ids: Iterable[UUID]) -> list[User]:
        identifiers = set(user_ids)
        if not identifiers:
            return []
        return list(self.session.scalars(select(User).where(User.id.in_(identifiers))))

    @staticmethod
    def _search_query(
        q: str | None = None,
        role: UserRole | None = None,
        is_active: bool | None = None,
    ):
        query = select(User)
        if role is not None:
            query = query.where(User.role == role)
        if is_active is not None:
            query = query.where(User.is_active.is_(is_active))
        if q:
            query = query.where(
                or_(
                    User.full_name.icontains(q, autoescape=True, escape="\\"),
                    User.email.icontains(q, autoescape=True, escape="\\"),
                )
            )
        return query

    def search(
        self,
        *,
        q: str | None = None,
        offset: int = 0,
        limit: int = 100,
        role: UserRole | None = None,
        is_active: bool | None = None,
    ) -> list[User]:
        query = self._search_query(q, role, is_active)
        return list(
            self.session.scalars(query.order_by(User.created_at, User.id).offset(offset).limit(limit))
        )

    def count_search(
        self,
        q: str | None = None,
        role: UserRole | None = None,
        is_active: bool | None = None,
    ) -> int:
        query = self._search_query(q, role, is_active)
        return self.session.scalar(select(func.count()).select_from(query.subquery())) or 0

    def get_by_email(self, email: str) -> User | None:
        return self.session.scalar(select(User).where(User.email == email))

    def get_by_google_subject(self, subject: str) -> User | None:
        return self.session.scalar(select(User).where(User.google_subject == subject))

    def lock_by_email(self, email: str) -> User | None:
        """Serialize first-time Google linking without changing existing lookups."""
        return self.session.scalar(
            select(User)
            .where(User.email == email)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

    def lock(self, user_id: UUID) -> User | None:
        return self.session.scalar(
            select(User)
            .where(User.id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

    def lock_by_reset_token_hash(self, token_hash: str) -> User | None:
        return self.session.scalar(
            select(User)
            .where(User.password_reset_token_hash == token_hash)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

    def lock_by_verification_token_hash(self, token_hash: str) -> User | None:
        return self.session.scalar(
            select(User)
            .where(User.email_verification_token_hash == token_hash)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

    def lock_active_admins(self) -> list[User]:
        return list(
            self.session.scalars(
                select(User)
                .where(User.role == UserRole.ADMIN, User.is_active.is_(True))
                .order_by(User.id)
                .with_for_update()
            )
        )
