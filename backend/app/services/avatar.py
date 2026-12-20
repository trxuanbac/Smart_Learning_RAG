"""Own profile photos: small images checked by their bytes, stored on the user."""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.exceptions import DomainError, NotFoundError
from app.models.user import User

AVATAR_MAX_BYTES = 512 * 1024

# Signatures decide the type; the client's filename and Content-Type do not.
_SIGNATURES: tuple[tuple[bytes, int, str], ...] = (
    (b"\xff\xd8\xff", 0, "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", 0, "image/png"),
    (b"WEBP", 8, "image/webp"),
)


def sniff_image(data: bytes) -> str | None:
    """Return the image MIME type the bytes really are, or None."""
    for signature, offset, mime in _SIGNATURES:
        if data[offset : offset + len(signature)] == signature:
            if mime == "image/webp" and data[:4] != b"RIFF":
                continue
            return mime
    return None


def save_avatar(session: Session, user: User, data: bytes) -> User:
    if not data:
        raise DomainError("Ảnh đại diện trống.")
    if len(data) > AVATAR_MAX_BYTES:
        raise DomainError("Ảnh đại diện vượt quá 512 KB.")
    mime = sniff_image(data)
    if mime is None:
        raise DomainError("Chỉ nhận ảnh JPEG, PNG hoặc WebP.")
    user.avatar_image = data
    user.avatar_mime = mime
    user.avatar_updated_at = datetime.now(timezone.utc)
    session.commit()
    session.refresh(user)
    return user


def remove_avatar(session: Session, user: User) -> User:
    user.avatar_image = None
    user.avatar_mime = None
    user.avatar_updated_at = None
    session.commit()
    session.refresh(user)
    return user


def read_avatar(user: User) -> tuple[bytes, str]:
    if user.avatar_image is None or user.avatar_mime is None:
        raise NotFoundError("Chưa có ảnh đại diện.")
    return user.avatar_image, user.avatar_mime
