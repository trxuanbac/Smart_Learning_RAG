"""Registration and account authentication business rules."""

from datetime import datetime, timedelta, timezone
import hashlib
import logging
import secrets
import smtplib

from app.core.config import Settings
from app.core.enums import UserRole
from app.core.exceptions import (
    ConflictError,
    DomainError,
    ForbiddenError,
    ServiceUnavailableError,
    UnauthorizedError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import (
    AccountResponse,
    ForgotPasswordRequest,
    GoogleLoginRequest,
    LoginRequest,
    PasswordChangeRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
)
from app.core.google_auth import verify_google_challenge, verify_google_credential
from app.services.password_recovery import SmtpPasswordResetMailer, password_recovery_enabled

logger = logging.getLogger(__name__)


def _as_utc(value: datetime) -> datetime:
    # SQLite test sessions return naive datetimes; PostgreSQL retains the zone.
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


class AuthService:
    def __init__(self, repository: UserRepository, settings: Settings) -> None:
        self.repository, self.settings = repository, settings

    def register(self, data: RegisterRequest) -> User:
        """Public registration always creates a student, independent of client input."""
        if self.repository.get_by_email(data.email):
            raise ConflictError("Email is already registered")
        user = self.repository.add(
            User(
                full_name=data.full_name,
                email=data.email,
                password_hash=hash_password(data.password.get_secret_value()),
                role=UserRole.STUDENT,
            )
        )
        self.repository.session.commit()
        return user

    def login(self, data: LoginRequest) -> TokenResponse:
        user = self.repository.get_by_email(data.email)
        valid = verify_password(
            data.password.get_secret_value(), user.password_hash if user else None
        )
        if not valid or user is None or not user.is_active:
            raise UnauthorizedError("Invalid credentials or inactive account")
        if (
            self.settings.email_verification_required
            and user.email_verified_at is None
            and user.google_subject is None
        ):
            raise ForbiddenError("Email verification is required")
        return TokenResponse(
            access_token=create_access_token(user.id, self.settings, user.token_version)
        )

    def login_google(
        self, data: GoogleLoginRequest, *, challenge: str | None, origin: str | None
    ) -> TokenResponse:
        """Register or authenticate by Google sub; link only with password proof."""
        verify_google_challenge(self.settings, challenge, data.nonce, origin)
        identity = verify_google_credential(
            data.credential.get_secret_value(), data.nonce, self.settings
        )
        user = self.repository.get_by_google_subject(identity.subject)
        if user is None:
            user = self.repository.lock_by_email(str(identity.email).lower())
            if user is not None:
                if not user.is_active:
                    raise UnauthorizedError("Invalid credentials or inactive account")
                if user.google_subject is not None and user.google_subject != identity.subject:
                    raise ConflictError("Email is linked to another Google account")
                if user.google_subject is None:
                    if data.password is None:
                        raise ConflictError("Google account needs password confirmation")
                    if not verify_password(data.password.get_secret_value(), user.password_hash):
                        raise UnauthorizedError("Invalid credentials or inactive account")
                    user.google_subject = identity.subject
            else:
                user = self.repository.add(
                    User(
                        full_name=identity.full_name,
                        email=str(identity.email).lower(),
                        password_hash=None,
                        google_subject=identity.subject,
                        role=UserRole.STUDENT,
                    )
                )
            self.repository.session.commit()
        if not user.is_active:
            raise UnauthorizedError("Invalid credentials or inactive account")
        return TokenResponse(
            access_token=create_access_token(user.id, self.settings, user.token_version)
        )

    def account(self, user: User) -> AccountResponse:
        return AccountResponse(
            has_password=user.password_hash is not None,
            google_linked=user.google_subject is not None,
            password_reset_enabled=password_recovery_enabled(self.settings),
            email_verified=user.email_verified_at is not None or user.google_subject is not None,
            email_verification_enabled=self.settings.email_verification_enabled
            and password_recovery_enabled(self.settings),
        )

    def update_profile(self, user: User, data: ProfileUpdateRequest) -> User:
        user.full_name = data.full_name
        self.repository.session.commit()
        return user

    def change_password(self, user: User, data: PasswordChangeRequest) -> None:
        expected_version = user.token_version
        locked = self.repository.lock(user.id)
        if locked is None or not locked.is_active or locked.token_version != expected_version:
            raise UnauthorizedError("Invalid credentials or inactive account")
        if not verify_password(data.current_password.get_secret_value(), locked.password_hash):
            # A proof error must not expire an otherwise valid application session.
            raise DomainError("Current password is incorrect or unavailable")
        if verify_password(data.new_password.get_secret_value(), locked.password_hash):
            raise DomainError("New password must differ from current password")
        self._replace_password(locked, data.new_password.get_secret_value())
        self.repository.session.commit()

    def forgot_password(self, data: ForgotPasswordRequest) -> None:
        if not password_recovery_enabled(self.settings):
            raise ServiceUnavailableError("Password recovery is currently unavailable")
        user = self.repository.lock_by_email(str(data.email))
        if user is None or not user.is_active or user.password_hash is None:
            return
        now = datetime.now(timezone.utc)
        if (
            user.password_reset_requested_at is not None
            and (now - _as_utc(user.password_reset_requested_at)).total_seconds()
            < self.settings.password_reset_cooldown_seconds
        ):
            return
        token = secrets.token_urlsafe(32)
        user.password_reset_token_hash = hashlib.sha256(token.encode()).hexdigest()
        user.password_reset_expires_at = now + timedelta(
            minutes=self.settings.password_reset_token_minutes
        )
        user.password_reset_requested_at = now
        try:
            SmtpPasswordResetMailer(self.settings).send(user.email, token)
        except (smtplib.SMTPException, OSError, ValueError):
            user.password_reset_token_hash = None
            user.password_reset_expires_at = None
            # Never include recipient, SMTP exception, credentials or token in logs.
            logger.warning("Password recovery delivery unavailable")
        self.repository.session.commit()

    def reset_password(self, data: ResetPasswordRequest) -> None:
        token_hash = hashlib.sha256(data.token.get_secret_value().encode()).hexdigest()
        user = self.repository.lock_by_reset_token_hash(token_hash)
        if (
            user is None
            or not user.is_active
            or user.password_hash is None
            or user.password_reset_expires_at is None
            or _as_utc(user.password_reset_expires_at) <= datetime.now(timezone.utc)
        ):
            raise DomainError("Password reset link is invalid or expired")
        self._replace_password(user, data.new_password.get_secret_value())
        self.repository.session.commit()

    @staticmethod
    def _replace_password(user: User, password: str) -> None:
        user.password_hash = hash_password(password)
        user.token_version += 1
        user.password_reset_token_hash = None
        user.password_reset_expires_at = None
