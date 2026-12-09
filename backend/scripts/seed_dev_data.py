"""Create explicit development accounts/catalog; never run on production data."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sqlalchemy.orm import Session
from app.core.config import Settings, get_settings
from app.core.enums import UserRole
from app.core.exceptions import ApplicationError, ConfigurationError, ConflictError
from app.core.security import hash_password
from app.db.session import get_session_factory
from app.models import User, Major, Subject
from app.repositories.user_repository import UserRepository
from app.repositories.major_repository import MajorRepository
from app.repositories.subject_repository import SubjectRepository


def seed_dev_data(session: Session, settings: Settings) -> None:
    """Seed once without overwriting passwords, identities or edited catalog names."""
    if settings.app_env != "development":
        raise ConfigurationError("Development seed requires APP_ENV=development")
    password = settings.dev_seed_password.get_secret_value()
    if not 10 <= len(password) <= 128:
        raise ConfigurationError("DEV_SEED_PASSWORD must contain 10–128 characters")
    users, majors, subjects = (
        UserRepository(session),
        MajorRepository(session),
        SubjectRepository(session),
    )
    try:
        for role, email, name in (
            (UserRole.ADMIN, "admin@example.com", "Quản trị viên demo"),
            (UserRole.LECTURER, "lecturer@example.com", "Giảng viên demo"),
            (UserRole.STUDENT, "student@example.com", "Sinh viên demo"),
        ):
            existing = users.get_by_email(email)
            if existing and existing.role != role:
                raise ConflictError(
                    f"Seed email {email} already exists with a different role; refusing promotion or overwrite"
                )
            if existing is None:
                users.add(
                    User(
                        full_name=name,
                        email=email,
                        password_hash=hash_password(password),
                        role=role,
                    )
                )
        catalog = {}
        for code, name in (("IT", "Công nghệ thông tin"), ("DS", "Khoa học dữ liệu")):
            catalog[code] = majors.get_by_code(code) or majors.add(
                Major(code=code, name=name, description="Danh mục development")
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
                        description="Môn học development",
                    )
                )
        session.commit()
    except Exception:
        session.rollback()
        raise


def main() -> int:
    """Use configuration only; never print the seed password or access tokens."""
    try:
        settings = get_settings()
        with get_session_factory(settings)() as session:
            seed_dev_data(session, settings)
        print(
            "Development seed completed: admin@example.com, lecturer@example.com, student@example.com"
        )
        print(
            "Existing passwords were preserved. Password comes from DEV_SEED_PASSWORD."
        )
        return 0
    except ApplicationError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
