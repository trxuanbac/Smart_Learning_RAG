"""Subject catalog validation and persistence orchestration."""

from uuid import UUID
from app.core.exceptions import ConflictError, NotFoundError
from app.models.subject import Subject
from app.repositories.major_repository import MajorRepository
from app.repositories.subject_repository import SubjectRepository
from app.schemas.subject import SubjectCreate, SubjectUpdate


class SubjectService:
    def __init__(self, repository: SubjectRepository, majors: MajorRepository) -> None:
        self.repository, self.majors = repository, majors

    def list(
        self, major_id: UUID | None = None, offset: int = 0, limit: int = 100
    ) -> list[Subject]:
        return self.repository.list(major_id=major_id, offset=offset, limit=limit)

    def get(self, subject_id: UUID) -> Subject:
        subject = self.repository.get(subject_id)
        if subject is None:
            raise NotFoundError("Subject not found")
        return subject

    def _validate(self, data: SubjectCreate, subject_id: UUID | None = None) -> None:
        if self.majors.get(data.major_id) is None:
            raise NotFoundError("Major not found")
        duplicate = self.repository.get_by_code(data.major_id, data.code)
        if duplicate and duplicate.id != subject_id:
            raise ConflictError("Subject code already exists in this major")

    def create(self, data: SubjectCreate) -> Subject:
        self._validate(data)
        subject = self.repository.add(Subject(**data.model_dump()))
        self.repository.session.commit()
        return subject

    def update(self, subject_id: UUID, data: SubjectUpdate) -> Subject:
        subject = self.get(subject_id)
        self._validate(data, subject_id)
        for key, value in data.model_dump().items():
            setattr(subject, key, value)
        self.repository.session.commit()
        return subject

    def delete(self, subject_id: UUID) -> None:
        self.repository.delete(self.get(subject_id))
        self.repository.session.commit()
