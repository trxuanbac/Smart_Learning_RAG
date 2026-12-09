"""Bounded per-token revocation on the existing users table; no session table."""

from datetime import datetime, timezone
import hashlib
from hmac import compare_digest
import logging

from app.core.config import Settings
from app.core.exceptions import UnauthorizedError
from app.core.security import access_token_expiry, decode_access_token_identity
from app.models.user import User
from app.repositories.user_repository import UserRepository

logger = logging.getLogger(__name__)
MAX_REVOKED_TOKENS = 256


def is_access_token_revoked(user: User, token: str) -> bool:
    """Reject a revoked token and fail closed if private revocation state is invalid."""
    entries = user.revoked_access_tokens
    if entries is None:
        return False
    if not isinstance(entries, list) or len(entries) > MAX_REVOKED_TOKENS:
        return True
    digest = hashlib.sha256(token.encode()).hexdigest()
    now = datetime.now(timezone.utc).timestamp()
    for entry in entries:
        if (
            not isinstance(entry, dict)
            or not isinstance(entry.get("token_sha256"), str)
            or type(entry.get("expires_at")) is not int
        ):
            return True
        if entry["expires_at"] > now and compare_digest(entry["token_sha256"], digest):
            return True
    return False


class AuthSessionService:
    """Serialize logout with password changes and server-wide session revocation."""

    def __init__(self, repository: UserRepository, settings: Settings) -> None:
        self.repository, self.settings = repository, settings

    def _locked(self, user: User) -> User:
        expected_version = user.token_version
        locked = self.repository.lock(user.id)
        if locked is None or not locked.is_active or locked.token_version != expected_version:
            raise UnauthorizedError("Invalid credentials or inactive account")
        return locked

    def logout(self, user: User, token: str) -> None:
        """Revoke this exact bearer token, leaving other devices signed in."""
        identity, version = decode_access_token_identity(token, self.settings)
        locked = self._locked(user)
        if (
            identity != locked.id
            or version != locked.token_version
            or is_access_token_revoked(locked, token)
        ):
            raise UnauthorizedError("Invalid or expired access token")
        now = datetime.now(timezone.utc).timestamp()
        entries = [
            entry for entry in locked.revoked_access_tokens or [] if entry["expires_at"] > now
        ]
        if len(entries) >= MAX_REVOKED_TOKENS:
            # Never evict a live revocation and thereby reactivate a copied token.
            locked.token_version += 1
            locked.revoked_access_tokens = None
            logger.info("Revocation capacity reached; all prior account tokens revoked")
        else:
            locked.revoked_access_tokens = [
                *entries,
                {
                    "token_sha256": hashlib.sha256(token.encode()).hexdigest(),
                    "expires_at": access_token_expiry(token, self.settings),
                },
            ]
        self.repository.session.commit()

    def logout_all(self, user: User) -> None:
        """Invalidate every older token by changing the authoritative version."""
        locked = self._locked(user)
        locked.token_version += 1
        locked.revoked_access_tokens = None
        self.repository.session.commit()
