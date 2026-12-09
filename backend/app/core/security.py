"""Argon2 password hashing and short-lived JWT access tokens."""

from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4
import jwt
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from app.core.config import Settings
from app.core.exceptions import ConfigurationError, UnauthorizedError

_password_hash = PasswordHash.recommended()
_dummy_hash = _password_hash.hash("dummy-password-for-constant-time-verification")


def hash_password(password: str) -> str:
    """Hash using Argon2id with a fresh cryptographic salt."""
    return _password_hash.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    """Perform hashing work even if the account does not exist."""
    try:
        valid = _password_hash.verify(password, password_hash or _dummy_hash)
        return bool(valid and password_hash)
    except (ValueError, UnknownHashError):
        return False


def _jwt_key(settings: Settings) -> str:
    key = settings.jwt_secret_key.get_secret_value()
    if len(key) < 32:
        raise ConfigurationError("JWT_SECRET_KEY must contain at least 32 characters")
    return key


def create_access_token(user_id: UUID, settings: Settings, token_version: int = 0) -> str:
    """JWT identifies the account; authoritative role/status remain in PostgreSQL."""
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": str(user_id),
            "iat": now,
            "exp": now + timedelta(minutes=settings.jwt_access_token_expire_minutes),
            "iss": settings.app_name,
            "aud": settings.app_name,
            "ver": token_version,
            "jti": str(uuid4()),
        },
        _jwt_key(settings),
        algorithm=settings.jwt_algorithm,
    )


def decode_access_token(token: str, settings: Settings) -> UUID:
    return decode_access_token_identity(token, settings)[0]


def decode_access_token_identity(token: str, settings: Settings) -> tuple[UUID, int]:
    """Reject expired, forged, malformed or wrong-issuer tokens."""
    try:
        payload = jwt.decode(
            token,
            _jwt_key(settings),
            algorithms=[settings.jwt_algorithm],
            issuer=settings.app_name,
            audience=settings.app_name,
            options={"require": ["sub", "iat", "exp", "iss", "aud"]},
        )
        version = payload.get("ver", 0)
        if type(version) is not int or version < 0:
            raise ValueError("Invalid token version")
        return UUID(payload["sub"]), version
    except (jwt.InvalidTokenError, ValueError, TypeError, KeyError):
        raise UnauthorizedError("Invalid or expired access token") from None


def access_token_expiry(token: str, settings: Settings) -> int:
    """Get expiry only after verifying the same signed access-token contract."""
    decode_access_token_identity(token, settings)
    try:
        payload = jwt.decode(
            token,
            _jwt_key(settings),
            algorithms=[settings.jwt_algorithm],
            issuer=settings.app_name,
            audience=settings.app_name,
        )
        if type(payload["exp"]) is not int:
            raise ValueError("Invalid expiry")
        return payload["exp"]
    except (jwt.InvalidTokenError, ValueError, TypeError, KeyError):
        raise UnauthorizedError("Invalid or expired access token") from None
