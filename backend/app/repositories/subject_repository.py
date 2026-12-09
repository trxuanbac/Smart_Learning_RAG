"""Subject persistence and major-scoped queries."""

from uuid import UUID
from sqlalchemy import select
from app.models.subject import Subject
from app.repositories.base import BaseRepository


class SubjectRepository(BaseRepository[Subject]):
    model = Subject

    def list(
        self, *, major_id: UUID | None = None, offset: int = 0, limit: int = 100
    ) -> list[Subject]:
        query = select(Subject)
        if major_id is not None:
            query = query.where(Subject.major_id == major_id)
        return list(
            self.session.scalars(
                query.order_by(Subject.name, Subject.id).offset(offset).limit(limit)
            )
        )

    def get_by_code(self, major_id: UUID, code: str) -> Subject | None:
        return self.session.scalar(
            select(Subject).where(Subject.major_id == major_id, Subject.code == code)
        )
