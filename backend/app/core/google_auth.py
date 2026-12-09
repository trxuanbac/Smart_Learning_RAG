"""Verify Google identities without trusting browser-supplied profile fields."""

import hmac
import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import jwt
from pydantic import ValidationError

from app.core.config import Settings
from app.core.exceptions import ForbiddenError, ServiceUnavailableError, UnauthorizedError
from app.core.security import _jwt_key
from app.schemas.auth import GoogleIdentity

GOOGLE_CHALLENGE_COOKIE = "slr_google_challenge"
GOOGLE_CHALLENGE_SECONDS = 600
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"


@lru_cache(maxsize=1)
def get_google_jwk_client() -> jwt.PyJWKClient:
    """Cache Google's rotating keys briefly; never follow a URL from an ID token."""
    return jwt.PyJWKClient(GOOGLE_JWKS_URL, lifespan=300, timeout=5)


def require_google_enabled(settings: Settings) -> None:
    if not settings.google_client_id:
        raise ServiceUnavailableError("Google sign-in is not configured")


def create_google_challenge(settings: Settings) -> tuple[str, str]:
    """Return the public nonce and its signed, expiring HttpOnly cookie value."""
    require_google_enabled(settings)
    nonce = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    challenge = jwt.encode(
        {
            "nonce": nonce,
            "iat": now,
            "exp": now + timedelta(seconds=GOOGLE_CHALLENGE_SECONDS),
            "iss": settings.app_name,
            "aud": f"{settings.app_name}:google-login",
        },
        _jwt_key(settings),
        algorithm="HS256",
    )
    return nonce, challenge


def verify_google_challenge(
    settings: Settings, challenge: str | None, nonce: str, origin: str | None
) -> None:
    """Reject login CSRF and expired/cross-browser challenges before network I/O."""
    require_google_enabled(settings)
    if origin is None or origin not in settings.cors_origins:
        raise ForbiddenError("Google sign-in origin is not allowed")
    try:
        claims = jwt.decode(
            challenge or "",
            _jwt_key(settings),
            algorithms=["HS256"],
            issuer=settings.app_name,
            audience=f"{settings.app_name}:google-login",
            options={"require": ["nonce", "iat", "exp", "iss", "aud"]},
        )
        if not isinstance(claims["nonce"], str) or not hmac.compare_digest(claims["nonce"], nonce):
            raise ValueError("nonce")
    except (jwt.InvalidTokenError, ValueError, TypeError, KeyError):
        raise UnauthorizedError("Invalid or expired Google sign-in challenge") from None


def verify_google_credential(credential: str, nonce: str, settings: Settings) -> GoogleIdentity:
    """Verify RS256 signature, audience, issuer, expiry, nonce and verified email."""
    require_google_enabled(settings)
    try:
        header = jwt.get_unverified_header(credential)
        if header.get("alg") != "RS256" or not isinstance(header.get("kid"), str):
            raise ValueError("signing key")
        if not 1 <= len(header["kid"]) <= 255:
            raise ValueError("signing key")
        key = get_google_jwk_client().get_signing_key_from_jwt(credential)
        claims = jwt.decode(
            credential,
            key.key,
            algorithms=["RS256"],
            audience=settings.google_client_id,
            issuer=["https://accounts.google.com", "accounts.google.com"],
            options={
                "require": ["sub", "aud", "iss", "iat", "exp", "email", "email_verified", "nonce"],
                "strict_aud": True,
            },
        )
        if claims["email_verified"] is not True:
            raise ValueError("unverified email")
        if not isinstance(claims["nonce"], str) or not hmac.compare_digest(claims["nonce"], nonce):
            raise ValueError("nonce")
        email = claims["email"]
        name = claims.get("name")
        if not isinstance(email, str):
            raise ValueError("email")
        full_name = name.strip() if isinstance(name, str) else ""
        return GoogleIdentity(
            subject=claims["sub"],
            email=email.lower(),
            full_name=(full_name or email.split("@")[0])[:200],
        )
    except jwt.PyJWKClientConnectionError:
        raise ServiceUnavailableError("Google sign-in is temporarily unavailable") from None
    except (jwt.PyJWTError, ValidationError, ValueError, TypeError, KeyError):
        raise UnauthorizedError("Invalid or expired Google credential") from None
