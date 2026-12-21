"""Public authentication schemas never include password hashes or role selection."""

from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator
from app.core.enums import UserRole


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    full_name: str = Field(min_length=1, max_length=200)
    email: EmailStr
    password: SecretStr = Field(min_length=10, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: SecretStr = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    full_name: str
    email: str
    role: UserRole
    is_active: bool
    created_at: datetime
    updated_at: datetime
    avatar_updated_at: datetime | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class GoogleAuthConfig(BaseModel):
    """Public GIS settings; nonce is bound to a separate HttpOnly challenge."""

    enabled: bool
    client_id: str | None = None
    nonce: str | None = None


class GoogleLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    credential: SecretStr = Field(min_length=1, max_length=16384)
    nonce: str = Field(min_length=1, max_length=128)
    password: SecretStr | None = Field(default=None, min_length=1, max_length=128)


class GoogleIdentity(BaseModel):
    """Identity constructed exclusively from a verified Google ID token."""

    subject: str = Field(min_length=1, max_length=255)
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=200)


class AccountResponse(BaseModel):
    has_password: bool
    google_linked: bool
    password_reset_enabled: bool
    email_verified: bool = False
    email_verification_enabled: bool = False


class EmailVerificationResponse(BaseModel):
    message: str = "If the account is eligible, a verification email will be sent."


class EmailVerificationConfirm(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: SecretStr = Field(min_length=32, max_length=128)


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    full_name: str = Field(min_length=1, max_length=200)


class PasswordChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: SecretStr = Field(min_length=1, max_length=128)
    new_password: SecretStr = Field(min_length=10, max_length=128)


class RecoveryConfigResponse(BaseModel):
    enabled: bool


class ForgotPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class ForgotPasswordResponse(BaseModel):
    message: str = "If the account supports password recovery, an email will be sent."


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: SecretStr = Field(min_length=32, max_length=128)
    new_password: SecretStr = Field(min_length=10, max_length=128)


class DemoAccountItem(BaseModel):
    role: UserRole
    email: str
    full_name: str


class DemoAuthConfigResponse(BaseModel):
    enabled: bool
    accounts: list[DemoAccountItem] = Field(default_factory=list)


class DemoLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: UserRole

