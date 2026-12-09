"""Optional verification email; expiring single-use secrets stay out of API/logs."""

from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import logging
import secrets
import smtplib
import ssl
from typing import Protocol
from urllib.parse import urlencode
from pydantic import SecretStr
from app.core.config import Settings
from app.core.exceptions import DomainError, ServiceUnavailableError
from app.repositories.user_repository import UserRepository
from app.services.password_recovery import password_recovery_enabled

logger = logging.getLogger(__name__)


def email_verification_enabled(settings: Settings) -> bool:
    """Verification is opt-in and requires a genuinely configured SMTP transport."""
    return settings.email_verification_enabled and password_recovery_enabled(settings)


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


class VerificationMailer(Protocol):
    def send(self, email: str, token: str) -> None: ...


class SmtpEmailVerificationMailer:
    """Send an actual multipart email through the configured trusted server."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def send(self, email: str, token: str) -> None:
        settings = self.settings
        if not email_verification_enabled(settings):
            raise ServiceUnavailableError("Email verification is currently unavailable")
        link = (
            settings.frontend_base_url.rstrip("/") + "/verify-email#" + urlencode({"token": token})
        )
        message = EmailMessage()
        message["Subject"] = "Xác minh email Smart Learning RAG"
        message["From"] = settings.smtp_from_email
        message["To"] = email
        message.set_content(
            f"Xác minh địa chỉ email của bạn cho Smart Learning RAG.\n\nMở liên kết trong {settings.email_verification_token_minutes} phút:\n{link}\n\nNếu không tạo tài khoản hoặc yêu cầu xác minh, hãy bỏ qua email này."
        )
        import html

        message.add_alternative(
            f'<html><body style="font-family:Arial,sans-serif;color:#1f2937"><h2>Xác minh email</h2><p>Hoàn tất xác minh địa chỉ email cho Smart Learning RAG.</p><p><a href="{html.escape(link, quote=True)}" style="display:inline-block;background:#0f766e;color:white;padding:12px 20px;border-radius:8px;text-decoration:none">Xác minh email</a></p><p>Liên kết có hiệu lực {settings.email_verification_token_minutes} phút và chỉ dùng một lần.</p><p>Nếu không gửi yêu cầu này, bạn có thể bỏ qua email.</p></body></html>',
            subtype="html",
        )
        context = ssl.create_default_context()
        transport = smtplib.SMTP_SSL if settings.smtp_ssl else smtplib.SMTP
        options = {"timeout": settings.smtp_timeout_seconds}
        if settings.smtp_ssl:
            options["context"] = context
        with transport(settings.smtp_host, settings.smtp_port, **options) as connection:
            if settings.smtp_starttls:
                connection.starttls(context=context)
            if settings.smtp_username:
                connection.login(settings.smtp_username, settings.smtp_password.get_secret_value())
            connection.send_message(message)


class EmailVerificationService:
    """Lock identity, apply resend cooldown, and atomically consume a hashed token."""

    def __init__(
        self,
        repository: UserRepository,
        settings: Settings,
        *,
        mailer: VerificationMailer | None = None,
    ) -> None:
        self.repository, self.settings = repository, settings
        self.mailer = mailer or SmtpEmailVerificationMailer(settings)

    def request(self, email: str) -> None:
        if not email_verification_enabled(self.settings):
            raise ServiceUnavailableError("Email verification is currently unavailable")
        user = self.repository.lock_by_email(email.strip().lower())
        now = datetime.now(timezone.utc)
        if (
            user is None
            or not user.is_active
            or user.email_verified_at is not None
            or user.google_subject is not None
        ):
            return
        if (
            user.email_verification_requested_at is not None
            and (now - _utc(user.email_verification_requested_at)).total_seconds()
            < self.settings.email_verification_cooldown_seconds
        ):
            return
        token = secrets.token_urlsafe(32)
        user.email_verification_token_hash = hashlib.sha256(
            ("email-verification:" + token).encode()
        ).hexdigest()
        user.email_verification_expires_at = now + timedelta(
            minutes=self.settings.email_verification_token_minutes
        )
        user.email_verification_requested_at = now
        try:
            self.mailer.send(user.email, token)
            logger.info("Verification email handed to configured SMTP transport")
        except (smtplib.SMTPException, OSError, ValueError):
            user.email_verification_token_hash = None
            user.email_verification_expires_at = None
            logger.warning("Verification email delivery unavailable")
        self.repository.session.commit()

    def verify(self, token: SecretStr) -> None:
        if not email_verification_enabled(self.settings):
            raise ServiceUnavailableError("Email verification is currently unavailable")
        digest = hashlib.sha256(
            ("email-verification:" + token.get_secret_value()).encode()
        ).hexdigest()
        user = self.repository.lock_by_verification_token_hash(digest)
        if (
            user is None
            or not user.is_active
            or user.email_verification_expires_at is None
            or _utc(user.email_verification_expires_at) <= datetime.now(timezone.utc)
        ):
            raise DomainError("Email verification link is invalid or expired")
        user.email_verified_at = datetime.now(timezone.utc)
        user.email_verification_token_hash = None
        user.email_verification_expires_at = None
        self.repository.session.commit()


def run_email_verification(email: str, settings: Settings) -> None:
    """Own a background DB session after sending the same public response for all addresses."""
    from app.db.session import get_session_factory

    try:
        with get_session_factory(settings)() as session:
            EmailVerificationService(UserRepository(session), settings).request(email)
    except Exception:
        logger.warning("Verification request could not be processed")
