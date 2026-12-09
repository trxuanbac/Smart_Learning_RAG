"""Development-only 1-click demo role authentication without exposing passwords."""

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.enums import UserRole
from app.core.exceptions import ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import create_access_token, hash_password
from app.models.major import Major
from app.models.subject import Subject
from app.models.user import User
from app.repositories.major_repository import MajorRepository
from app.repositories.subject_repository import SubjectRepository
from app.repositories.user_repository import UserRepository
from app.schemas.auth import DemoAccountItem, DemoAuthConfigResponse, TokenResponse

_DEMO_ACCOUNTS: tuple[tuple[UserRole, str, str], ...] = (
    (UserRole.STUDENT, "student@example.com", "Sinh viên demo"),
    (UserRole.LECTURER, "lecturer@example.com", "Giảng viên demo"),
    (UserRole.ADMIN, "admin@example.com", "Quản trị viên demo"),
)


def demo_login_enabled(settings: Settings) -> bool:
    """Strictly disabled outside APP_ENV=development or when DEV_SEED_PASSWORD is unset."""
    if settings.app_env != "development":
        return False
    password = settings.dev_seed_password.get_secret_value()
    return 10 <= len(password) <= 128


def get_demo_auth_config(settings: Settings) -> DemoAuthConfigResponse:
    if not demo_login_enabled(settings):
        return DemoAuthConfigResponse(enabled=False, accounts=[])
    return DemoAuthConfigResponse(
        enabled=True,
        accounts=[
            DemoAccountItem(role=role, email=email, full_name=name)
            for role, email, name in _DEMO_ACCOUNTS
        ],
    )


def ensure_demo_seed_and_login(
    session: Session, settings: Settings, role: UserRole
) -> TokenResponse:
    """Ensure development demo accounts/catalog exist and issue a role JWT."""
    if not demo_login_enabled(settings):
        raise ForbiddenError("Demo quick-login is only available in development mode")

    password = settings.dev_seed_password.get_secret_value()
    users = UserRepository(session)
    majors = MajorRepository(session)
    subjects = SubjectRepository(session)

    target_user: User | None = None
    try:
        for account_role, email, name in _DEMO_ACCOUNTS:
            existing = users.get_by_email(email)
            if existing is not None and existing.role != account_role:
                raise ConflictError(
                    f"Demo account {email} has a mismatched role in the database"
                )
            if existing is None:
                existing = users.add(
                    User(
                        full_name=name,
                        email=email,
                        password_hash=hash_password(password),
                        role=account_role,
                    )
                )
            if account_role == role:
                target_user = existing

        catalog: dict[str, Major] = {}
        for code, name in (
            ("IT", "Công nghệ thông tin"),
            ("DS", "Khoa học dữ liệu"),
        ):
            catalog[code] = majors.get_by_code(code) or majors.add(
                Major(code=code, name=name, description="Danh mục học thuật mẫu")
            )
        for major_code, code, name in (
            ("IT", "AI", "Trí tuệ nhân tạo"),
            ("IT", "ML", "Học máy"),
            ("DS", "STAT", "Xác suất và thống kê"),
        ):
            major = catalog[major_code]
            if subjects.get_by_code(major.id, code) is None:
                subjects.add(
                    Subject(
                        major_id=major.id,
                        code=code,
                        name=name,
                        description="Học phần mẫu phục vụ thử nghiệm",
                    )
                )
        session.commit()
    except Exception:
        session.rollback()
        raise

    if target_user is None or not target_user.is_active:
        raise UnauthorizedError("Demo account is inactive or unavailable")

    return TokenResponse(
        access_token=create_access_token(
            target_user.id, settings, target_user.token_version
        )
    )
