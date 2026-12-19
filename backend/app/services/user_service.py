"""Account management with a last-active-administrator safety invariant."""

from uuid import UUID
from app.core.enums import UserRole
from app.core.exceptions import ConflictError, NotFoundError
from app.models.user import User
from app.repositories.user_repository import UserRepository


class UserService:
    def __init__(self, repository: UserRepository) -> None:
        self.repository = repository

    def list(
        self,
        offset: int = 0,
        limit: int = 100,
        q: str | None = None,
        role: UserRole | None = None,
        is_active: bool | None = None,
    ) -> list[User]:
        return self.repository.search(
            offset=offset, limit=limit, q=q, role=role, is_active=is_active
        )

    def count(
        self, q: str | None = None, role: UserRole | None = None, is_active: bool | None = None
    ) -> int:
        return self.repository.count_search(q, role, is_active)

    def get(self, user_id: UUID) -> User:
        user = self.repository.get(user_id)
        if user is None:
            raise NotFoundError("User not found")
        return user

    def update_role(self, user_id: UUID, role: UserRole) -> User:
        admins = self.repository.lock_active_admins()
        user = self.get(user_id)
        if (
            user.is_active
            and user.role == UserRole.ADMIN
            and role != UserRole.ADMIN
            and len(admins) <= 1
        ):
            raise ConflictError("Cannot demote the last active administrator")
        user.role = role
        self.repository.session.commit()
        return user

    def update_status(self, user_id: UUID, is_active: bool) -> User:
        admins = self.repository.lock_active_admins()
        user = self.get(user_id)
        if (
            user.is_active
            and user.role == UserRole.ADMIN
            and not is_active
            and len(admins) <= 1
        ):
            raise ConflictError("Cannot disable the last active administrator")
        user.is_active = is_active
        self.repository.session.commit()
        return user
