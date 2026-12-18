"""Class groups: sections of one subject that a lecturer assigns study sets to."""

import uuid
from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base, IdentityMixin, UpdatedAtMixin


class ClassGroup(IdentityMixin, UpdatedAtMixin, Base):
    """A named section of a subject, such as one teaching group of the class.

    A study set assigned to a group is visible only to its members; a set with
    no group stays visible to everyone who may read the subject."""

    __tablename__ = "class_groups"
    __table_args__ = (UniqueConstraint("subject_id", "name", name="uq_class_groups_subject_name"),)
    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), index=True
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(100))


class ClassGroupMember(IdentityMixin, Base):
    """One student in one class group."""

    __tablename__ = "class_group_members"
    __table_args__ = (UniqueConstraint("group_id", "user_id", name="uq_class_group_members_group_user"),)
    group_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("class_groups.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
