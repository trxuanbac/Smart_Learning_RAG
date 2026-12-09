"""Request-scoped sessions and authorization dependencies."""

from collections.abc import Callable, Iterator
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from app.core.config import Settings
from app.core.enums import UserRole
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token_identity
from app.db.session import get_session_factory
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.services.auth_sessions import is_access_token_revoked

bearer = HTTPBearer(auto_error=False)


def get_configuration(request: Request) -> Settings:
    return request.app.state.settings


def get_db(settings: Settings = Depends(get_configuration)) -> Iterator[Session]:
    """One session per request; close rolls back any unfinished transaction."""
    with get_session_factory(settings)() as session:
        yield session


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_configuration),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Authentication required")
    user_id, version = decode_access_token_identity(credentials.credentials, settings)
    user = UserRepository(session).get(user_id)
    if (
        user is None
        or not user.is_active
        or user.token_version != version
        or is_access_token_revoked(user, credentials.credentials)
    ):
        raise UnauthorizedError("Invalid credentials or inactive account")
    return user


def require_roles(*roles: UserRole) -> Callable:
    """Recheck role from the current database record on every request."""

    def check(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise ForbiddenError("Insufficient permissions")
        return user

    return check


require_admin = require_roles(UserRole.ADMIN)
