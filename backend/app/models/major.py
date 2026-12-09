"""Major metadata; referenced subjects prevent accidental deletion."""

from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base, IdentityMixin, UpdatedAtMixin


class Major(IdentityMixin, UpdatedAtMixin, Base):
    """Academic major with a globally unique code."""

    __tablename__ = "majors"
    code: Mapped[str] = mapped_column(String(50), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
