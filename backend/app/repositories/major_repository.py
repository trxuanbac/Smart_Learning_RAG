"""Major persistence queries."""

from sqlalchemy import select
from app.models.major import Major
from app.repositories.base import BaseRepository


class MajorRepository(BaseRepository[Major]):
    model = Major

    def get_by_code(self, code: str) -> Major | None:
        return self.session.scalar(select(Major).where(Major.code == code))
