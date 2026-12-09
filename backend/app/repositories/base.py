"""Small reusable persistence operations; services own transaction boundaries."""

from typing import Generic, TypeVar
from uuid import UUID
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.db.base import Base

Model = TypeVar("Model", bound=Base)


class BaseRepository(Generic[Model]):
    """Query and write one SQLAlchemy model without committing business work."""

    model: type[Model]

    def __init__(self, session: Session) -> None:
        self.session = session

    def get(self, record_id: UUID) -> Model | None:
        return self.session.get(self.model, record_id)

    def add(self, record: Model) -> Model:
        self.session.add(record)
        self.session.flush()
        return record

    def delete(self, record: Model) -> None:
        self.session.delete(record)
        self.session.flush()

    def list(self, *, offset: int = 0, limit: int = 100) -> list[Model]:
        return list(
            self.session.scalars(
                select(self.model)
                .order_by(self.model.created_at, self.model.id)
                .offset(offset)
                .limit(limit)
            )
        )
