"""Subject belongs to one major and has a code unique within that major."""

import uuid
from sqlalchemy import ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base, IdentityMixin, UpdatedAtMixin


class Subject(IdentityMixin, UpdatedAtMixin, Base):
    """Subject with a code unique within its major."""

    __tablename__ = "subjects"
    __table_args__ = (UniqueConstraint("major_id", "code"),)
    major_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("majors.id", ondelete="RESTRICT"), index=True
    )
    code: Mapped[str] = mapped_column(String(50))
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
