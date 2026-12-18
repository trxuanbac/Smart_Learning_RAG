"""Subject CRUD and Subject Enrollment / Lecturer Assignment RBAC routes."""

from uuid import UUID
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session
from app.api.dependencies import (
    get_configuration,
    get_current_user,
    get_db,
    require_admin,
)
from app.core.config import Settings
from app.models.subject import Subject
from app.models.user import User
from app.repositories.major_repository import MajorRepository
from app.repositories.subject_repository import SubjectRepository
from app.repositories.user_repository import UserRepository
from app.schemas.subject import (
    SubjectCreate,
    SubjectMembershipResponse,
    SubjectPolicyUpdate,
    SubjectResponse,
    SubjectUpdate,
)
from app.services.audit_log import AuditLog
from app.services.subject_membership_service import SubjectMembershipService
from app.services.subject_service import SubjectService

router = APIRouter(
    prefix="/subjects", tags=["Subjects"], dependencies=[Depends(get_current_user)]
)


def get_subject_service(session: Session = Depends(get_db)) -> SubjectService:
    return SubjectService(SubjectRepository(session), MajorRepository(session))


def get_subject_membership_service(
    settings: Settings = Depends(get_configuration),
) -> SubjectMembershipService:
    return SubjectMembershipService(settings)


@router.get("", response_model=list[SubjectResponse])
def list_subjects(
    major_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    service: SubjectService = Depends(get_subject_service),
) -> list[Subject]:
    return service.list(major_id, offset, limit)


@router.get("/memberships", response_model=list[SubjectMembershipResponse])
def list_subject_memberships(
    major_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    subjects: SubjectService = Depends(get_subject_service),
    memberships: SubjectMembershipService = Depends(get_subject_membership_service),
) -> list[SubjectMembershipResponse]:
    catalog = subjects.list(major_id, offset, limit)
    return memberships.list_responses(user, catalog, UserRepository(session))


@router.get("/{subject_id}", response_model=SubjectResponse)
def get_subject(
    subject_id: UUID, service: SubjectService = Depends(get_subject_service)
) -> Subject:
    return service.get(subject_id)


@router.post("/{subject_id}/enroll", response_model=SubjectMembershipResponse)
def enroll_subject(
    subject_id: UUID,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    memberships: SubjectMembershipService = Depends(get_subject_membership_service),
) -> SubjectMembershipResponse:
    return memberships.enroll_self(
        subject_id, user, SubjectRepository(session), UserRepository(session)
    )


@router.delete("/{subject_id}/enroll", response_model=SubjectMembershipResponse)
def unenroll_subject(
    subject_id: UUID,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    memberships: SubjectMembershipService = Depends(get_subject_membership_service),
) -> SubjectMembershipResponse:
    return memberships.unenroll_self(
        subject_id, user, SubjectRepository(session), UserRepository(session)
    )


@router.put("/{subject_id}/policy", response_model=SubjectMembershipResponse)
def update_subject_policy(
    subject_id: UUID,
    data: SubjectPolicyUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    memberships: SubjectMembershipService = Depends(get_subject_membership_service),
) -> SubjectMembershipResponse:
    result = memberships.update_policy(
        subject_id, data, user, SubjectRepository(session), UserRepository(session)
    )
    AuditLog(session).record(
        user, "subject.policy", "subject", subject_id,
        f"Cập nhật quyền truy cập môn {SubjectService(SubjectRepository(session), MajorRepository(session)).get(subject_id).code}",
        data.model_dump(mode="json", exclude_unset=True),
    )
    return result


@router.post("", response_model=SubjectResponse, status_code=201)
def create_subject(
    data: SubjectCreate,
    actor: User = Depends(require_admin),
    session: Session = Depends(get_db),
    service: SubjectService = Depends(get_subject_service),
) -> Subject:
    subject = service.create(data)
    AuditLog(session).record(
        actor, "subject.create", "subject", subject.id, f"Tạo môn {subject.code} – {subject.name}"
    )
    return subject


@router.put("/{subject_id}", response_model=SubjectResponse)
def update_subject(
    subject_id: UUID,
    data: SubjectUpdate,
    actor: User = Depends(require_admin),
    session: Session = Depends(get_db),
    service: SubjectService = Depends(get_subject_service),
) -> Subject:
    subject = service.update(subject_id, data)
    AuditLog(session).record(
        actor, "subject.update", "subject", subject.id, f"Sửa môn {subject.code} – {subject.name}"
    )
    return subject


@router.delete("/{subject_id}", status_code=204)
def delete_subject(
    subject_id: UUID,
    actor: User = Depends(require_admin),
    session: Session = Depends(get_db),
    service: SubjectService = Depends(get_subject_service),
    memberships: SubjectMembershipService = Depends(get_subject_membership_service),
) -> Response:
    subject = service.get(subject_id)
    label = f"{subject.code} – {subject.name}"
    service.delete(subject_id)
    memberships.remove_subject(subject_id)
    AuditLog(session).record(actor, "subject.delete", "subject", subject_id, f"Xóa môn {label}")
    return Response(status_code=204)
