"""Thin authentication routes."""

from fastapi import APIRouter, BackgroundTasks, Depends, File, Request, Response, UploadFile
from sqlalchemy.orm import Session
from fastapi.security import HTTPAuthorizationCredentials
from app.api.dependencies import bearer
from app.services.auth_sessions import AuthSessionService
from app.services.login_throttle import LoginThrottle
from app.api.dependencies import get_configuration, get_current_user, get_db
from app.core.config import Settings
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import (
    AccountResponse,
    DemoAuthConfigResponse,
    DemoLoginRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    PasswordChangeRequest,
    ProfileUpdateRequest,
    RecoveryConfigResponse,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserResponse,
)
from app.services.auth_service import AuthService
from app.services.avatar import AVATAR_MAX_BYTES, read_avatar, remove_avatar, save_avatar
from app.services.demo_auth_service import ensure_demo_seed_and_login, get_demo_auth_config
from app.core.exceptions import ForbiddenError, ServiceUnavailableError
from app.core.google_auth import (
    GOOGLE_CHALLENGE_COOKIE,
    GOOGLE_CHALLENGE_SECONDS,
    create_google_challenge,
)
from app.schemas.auth import GoogleAuthConfig, GoogleLoginRequest
from app.services.password_recovery import password_recovery_enabled
from app.services.password_recovery_jobs import run_password_recovery
from app.schemas.auth import EmailVerificationConfirm, EmailVerificationResponse
from app.services.email_verification import (
    EmailVerificationService,
    email_verification_enabled,
    run_email_verification,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def get_auth_service(
    session: Session = Depends(get_db), settings: Settings = Depends(get_configuration)
) -> AuthService:
    return AuthService(UserRepository(session), settings)


@router.post("/register", response_model=UserResponse, status_code=201)
def register(
    data: RegisterRequest,
    background_tasks: BackgroundTasks,
    service: AuthService = Depends(get_auth_service),
) -> User:
    user = service.register(data)
    if email_verification_enabled(service.settings):
        background_tasks.add_task(run_email_verification, str(user.email), service.settings)
    return user


@router.post("/login", response_model=TokenResponse)
def login(
    data: LoginRequest, request: Request, service: AuthService = Depends(get_auth_service)
) -> TokenResponse:
    LoginThrottle(service.settings).check_attempt(
        str(data.email), request.client.host if request.client else "unknown"
    )
    return service.login(data)


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> User:
    return user


@router.post("/logout", status_code=204)
def logout(
    user: User = Depends(get_current_user),
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
    service: AuthService = Depends(get_auth_service),
) -> Response:
    AuthSessionService(service.repository, service.settings).logout(user, credentials.credentials)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.post("/logout-all", status_code=204)
def logout_all(
    user: User = Depends(get_current_user), service: AuthService = Depends(get_auth_service)
) -> Response:
    AuthSessionService(service.repository, service.settings).logout_all(user)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.get("/account", response_model=AccountResponse)
def account(
    response: Response,
    user: User = Depends(get_current_user),
    service: AuthService = Depends(get_auth_service),
) -> AccountResponse:
    response.headers["Cache-Control"] = "no-store"
    return service.account(user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    data: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    service: AuthService = Depends(get_auth_service),
) -> User:
    return service.update_profile(user, data)


@router.put("/me/avatar", response_model=UserResponse)
async def upload_avatar(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    # Read one byte past the limit so an oversized upload is refused without
    # buffering all of it.
    data = await file.read(AVATAR_MAX_BYTES + 1)
    return save_avatar(db, user, data)


@router.get("/me/avatar")
def get_avatar(user: User = Depends(get_current_user)) -> Response:
    data, mime = read_avatar(user)
    return Response(
        content=data,
        media_type=mime,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
        },
    )


@router.delete("/me/avatar", response_model=UserResponse)
def delete_avatar(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    return remove_avatar(db, user)


@router.post("/change-password", status_code=204)
def change_password(
    data: PasswordChangeRequest,
    user: User = Depends(get_current_user),
    service: AuthService = Depends(get_auth_service),
) -> Response:
    service.change_password(user, data)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.get("/recovery/config", response_model=RecoveryConfigResponse)
def recovery_config(
    response: Response, settings: Settings = Depends(get_configuration)
) -> RecoveryConfigResponse:
    response.headers["Cache-Control"] = "no-store"
    return RecoveryConfigResponse(enabled=password_recovery_enabled(settings))


@router.post("/forgot-password", response_model=ForgotPasswordResponse, status_code=202)
def forgot_password(
    data: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    response: Response,
    settings: Settings = Depends(get_configuration),
) -> ForgotPasswordResponse:
    if not password_recovery_enabled(settings):
        raise ServiceUnavailableError("Password recovery is currently unavailable")
    # All valid addresses take the same path; lookup and SMTP occur after body send.
    background_tasks.add_task(run_password_recovery, data, settings)
    response.headers["Cache-Control"] = "no-store"
    return ForgotPasswordResponse()


@router.post("/reset-password", status_code=204)
def reset_password(
    data: ResetPasswordRequest, service: AuthService = Depends(get_auth_service)
) -> Response:
    service.reset_password(data)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.post("/verification/request", response_model=EmailVerificationResponse, status_code=202)
def request_verification(
    data: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    response: Response,
    settings: Settings = Depends(get_configuration),
) -> EmailVerificationResponse:
    if not email_verification_enabled(settings):
        raise ServiceUnavailableError("Email verification is currently unavailable")
    background_tasks.add_task(run_email_verification, str(data.email), settings)
    response.headers["Cache-Control"] = "no-store"
    return EmailVerificationResponse()


@router.post("/verification/confirm", status_code=204)
def confirm_verification(
    data: EmailVerificationConfirm, service: AuthService = Depends(get_auth_service)
) -> Response:
    EmailVerificationService(service.repository, service.settings).verify(data.token)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.get("/google/config", response_model=GoogleAuthConfig)
def google_config(
    request: Request, response: Response, settings: Settings = Depends(get_configuration)
) -> GoogleAuthConfig:
    """Bootstrap GIS without exposing credentials or requiring a database session."""
    response.headers["Cache-Control"] = "no-store"
    origin = request.headers.get("origin")
    if origin is not None and origin not in settings.cors_origins:
        raise ForbiddenError("Google sign-in origin is not allowed")
    if not settings.google_client_id:
        return GoogleAuthConfig(enabled=False)
    nonce, challenge = create_google_challenge(settings)
    response.set_cookie(
        GOOGLE_CHALLENGE_COOKIE,
        challenge,
        max_age=GOOGLE_CHALLENGE_SECONDS,
        path=f"{settings.api_v1_prefix}/auth/google",
        httponly=True,
        secure=settings.app_env == "production",
        samesite="lax",
    )
    return GoogleAuthConfig(enabled=True, client_id=settings.google_client_id, nonce=nonce)


@router.post("/google/login", response_model=TokenResponse)
def google_login(
    data: GoogleLoginRequest,
    request: Request,
    response: Response,
    service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    result = service.login_google(
        data,
        challenge=request.cookies.get(GOOGLE_CHALLENGE_COOKIE),
        origin=request.headers.get("origin"),
    )
    response.headers["Cache-Control"] = "no-store"
    response.delete_cookie(
        GOOGLE_CHALLENGE_COOKIE,
        path=f"{service.settings.api_v1_prefix}/auth/google",
        httponly=True,
        secure=service.settings.app_env == "production",
        samesite="lax",
    )
    return result


@router.get("/demo/config", response_model=DemoAuthConfigResponse)
def demo_config(
    response: Response, settings: Settings = Depends(get_configuration)
) -> DemoAuthConfigResponse:
    """Expose demo role switcher metadata strictly in local development mode."""
    response.headers["Cache-Control"] = "no-store"
    return get_demo_auth_config(settings)


@router.post("/demo/login", response_model=TokenResponse)
def demo_login(
    data: DemoLoginRequest,
    response: Response,
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_configuration),
) -> TokenResponse:
    """Authenticate a local development demo role without exposing passwords."""
    response.headers["Cache-Control"] = "no-store"
    return ensure_demo_seed_and_login(session, settings, data.role)

