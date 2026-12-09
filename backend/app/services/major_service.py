"""Major catalog rules, independent of HTTP serialization."""

from uuid import UUID
from app.core.exceptions import ConflictError, NotFoundError
from app.models.major import Major
from app.repositories.major_repository import MajorRepository
from app.schemas.major import MajorCreate, MajorUpdate


class MajorService:
    def __init__(self, repository: MajorRepository) -> None:
        self.repository = repository

    def list(self, offset: int = 0, limit: int = 100) -> list[Major]:
        return self.repository.list(offset=offset, limit=limit)

    def get(self, major_id: UUID) -> Major:
        major = self.repository.get(major_id)
        if major is None:
            raise NotFoundError("Major not found")
        return major

    def create(self, data: MajorCreate) -> Major:
        if self.repository.get_by_code(data.code):
            raise ConflictError("Major code already exists")
        major = self.repository.add(Major(**data.model_dump()))
        self.repository.session.commit()
        return major

    def update(self, major_id: UUID, data: MajorUpdate) -> Major:
        major = self.get(major_id)
        duplicate = self.repository.get_by_code(data.code)
        if duplicate and duplicate.id != major_id:
            raise ConflictError("Major code already exists")
        for key, value in data.model_dump().items():
            setattr(major, key, value)
        self.repository.session.commit()
        return major

    def delete(self, major_id: UUID) -> None:
        self.repository.delete(self.get(major_id))
        self.repository.session.commit()
