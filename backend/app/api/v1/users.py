"""Admin account routes; ordinary users cannot enumerate or edit accounts."""

from uuid import UUID
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session
from app.api.dependencies import get_db, require_admin
from app.core.enums import UserRole
from app.services.audit_log import AuditLog
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import UserResponse
from app.schemas.user import UserRoleUpdate, UserStatusUpdate
from app.services.user_service import UserService

router = APIRouter(
    prefix="/users", tags=["Users"], dependencies=[Depends(require_admin)]
)


def get_user_service(session: Session = Depends(get_db)) -> UserService:
    return UserService(UserRepository(session))


@router.get("", response_model=list[UserResponse])
def list_users(
    response: Response,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    q: str | None = Query(None, max_length=255),
    role: UserRole | None = None,
    is_active: bool | None = None,
    service: UserService = Depends(get_user_service),
) -> list[User]:
    response.headers["X-Total-Count"] = str(service.count(q, role, is_active))
    return service.list(offset, limit, q, role, is_active)


@router.get("/{user_id}", response_model=UserResponse)
def get_user(user_id: UUID, service: UserService = Depends(get_user_service)) -> User:
    return service.get(user_id)


@router.patch("/{user_id}/role", response_model=UserResponse)
def update_role(
    user_id: UUID,
    data: UserRoleUpdate,
    actor: User = Depends(require_admin),
    session: Session = Depends(get_db),
    service: UserService = Depends(get_user_service),
) -> User:
    user = service.update_role(user_id, data.role)
    AuditLog(session).record(
        actor, "user.role", "user", user.id,
        f"Đổi vai trò {user.full_name} thành {user.role.value}",
        {"role": user.role.value},
    )
    return user


@router.patch("/{user_id}/status", response_model=UserResponse)
def update_status(
    user_id: UUID,
    data: UserStatusUpdate,
    actor: User = Depends(require_admin),
    session: Session = Depends(get_db),
    service: UserService = Depends(get_user_service),
) -> User:
    user = service.update_status(user_id, data.is_active)
    AuditLog(session).record(
        actor, "user.status", "user", user.id,
        f"{'Mở khóa' if user.is_active else 'Khóa'} tài khoản {user.full_name}",
        {"is_active": user.is_active},
    )
    return user
