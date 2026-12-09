"""Authenticated major reads and administrator catalog writes."""

from uuid import UUID
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session
from app.api.dependencies import get_db, get_current_user, require_admin
from app.models.major import Major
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


@router.post(
    "",
    response_model=MajorResponse,
    status_code=201,
    dependencies=[Depends(require_admin)],
)
def create_major(
    data: MajorCreate, service: MajorService = Depends(get_major_service)
) -> Major:
    return service.create(data)


@router.put(
    "/{major_id}", response_model=MajorResponse, dependencies=[Depends(require_admin)]
)
def update_major(
    major_id: UUID,
    data: MajorUpdate,
    service: MajorService = Depends(get_major_service),
) -> Major:
    return service.update(major_id, data)


@router.delete("/{major_id}", status_code=204, dependencies=[Depends(require_admin)])
def delete_major(
    major_id: UUID, service: MajorService = Depends(get_major_service)
) -> Response:
    service.delete(major_id)
    return Response(status_code=204)
