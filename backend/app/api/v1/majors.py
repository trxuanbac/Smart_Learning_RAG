"""Authenticated major reads and administrator catalog writes."""

from uuid import UUID
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session
from app.api.dependencies import get_db, get_current_user, require_admin
from app.models.major import Major
from app.models.user import User
from app.services.audit_log import AuditLog
from app.repositories.major_repository import MajorRepository
from app.schemas.major import MajorCreate, MajorUpdate, MajorResponse
from app.services.major_service import MajorService

router = APIRouter(
    prefix="/majors", tags=["Majors"], dependencies=[Depends(get_current_user)]
)


def get_major_service(session: Session = Depends(get_db)) -> MajorService:
    return MajorService(MajorRepository(session))


@router.get("", response_model=list[MajorResponse])
def list_majors(
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    service: MajorService = Depends(get_major_service),
) -> list[Major]:
    return service.list(offset, limit)


@router.get("/{major_id}", response_model=MajorResponse)
def get_major(
    major_id: UUID, service: MajorService = Depends(get_major_service)
) -> Major:
    return service.get(major_id)


@router.post("", response_model=MajorResponse, status_code=201)
def create_major(
    data: MajorCreate,
    actor: User = Depends(require_admin),
    session: Session = Depends(get_db),
    service: MajorService = Depends(get_major_service),
) -> Major:
    major = service.create(data)
    AuditLog(session).record(
        actor, "major.create", "major", major.id, f"Tạo ngành {major.code} – {major.name}"
    )
    return major


@router.put("/{major_id}", response_model=MajorResponse)
def update_major(
    major_id: UUID,
    data: MajorUpdate,
    actor: User = Depends(require_admin),
    session: Session = Depends(get_db),
    service: MajorService = Depends(get_major_service),
) -> Major:
    major = service.update(major_id, data)
    AuditLog(session).record(
        actor, "major.update", "major", major.id, f"Sửa ngành {major.code} – {major.name}"
    )
    return major


@router.delete("/{major_id}", status_code=204)
def delete_major(
    major_id: UUID,
    actor: User = Depends(require_admin),
    session: Session = Depends(get_db),
    service: MajorService = Depends(get_major_service),
) -> Response:
    major = service.get(major_id)
    label = f"{major.code} – {major.name}"
    service.delete(major_id)
    AuditLog(session).record(actor, "major.delete", "major", major_id, f"Xóa ngành {label}")
    return Response(status_code=204)
