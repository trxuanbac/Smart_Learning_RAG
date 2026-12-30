"""Lecturer-curated study sets for a subject and learners' practice results."""

import uuid
from datetime import datetime
from typing import Any
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base, IdentityMixin, UpdatedAtMixin


class StudySet(IdentityMixin, UpdatedAtMixin, Base):
    """Grounded quiz items a lecturer reviewed and shares with one subject.

    Items keep the generated question, options, answer, explanation and the
    source locator, so learners can practise them as a quiz or as flashcards
    and open the cited page. Only published sets are visible to learners.
    """

    __tablename__ = "study_sets"
    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), index=True
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    published: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Bank entries and immutable snapshots share the grounded item format.
    kind: Mapped[str] = mapped_column(String(16), default="set", server_default="set")
    version_of: Mapped[uuid.UUID | None] = mapped_column(index=True)
    opens_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempt_limit: Mapped[int | None] = mapped_column(Integer)
    shuffle_questions: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false()
    )
    # Assigned to one class group, or to the whole subject when NULL. Deleting
    # the group hands the set back to the whole subject.
    class_group_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("class_groups.id", ondelete="SET NULL"), index=True, nullable=True
    )
    # A timed set is an exam round: answers are shown only after submitting.
    time_limit_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class StudyAttempt(IdentityMixin, Base):
    """One finished practice round: a score plus the items to review again."""

    __tablename__ = "study_attempts"
    __table_args__ = (
        CheckConstraint("total_count > 0", name="positive_total"),
        CheckConstraint(
            "correct_count >= 0 AND correct_count <= total_count", name="valid_score"
        ),
        CheckConstraint(
            "duration_seconds IS NULL OR duration_seconds >= 0", name="valid_duration"
        ),
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    study_set_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("study_sets.id", ondelete="SET NULL"), index=True, nullable=True
    )
    conversation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("conversations.id", ondelete="SET NULL"), index=True, nullable=True
    )
    subject_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subjects.id", ondelete="SET NULL"), index=True, nullable=True
    )
    mode: Mapped[str] = mapped_column(String(16))
    title: Mapped[str] = mapped_column(String(200))
    correct_count: Mapped[int] = mapped_column(Integer)
    total_count: Mapped[int] = mapped_column(Integer)
    review_items: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    # Each answered item: {study_set_id, item_id, question, chosen, correct}.
    # It drives the per-question analysis and the spaced review schedule.
    answers: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Submitted after the set's due date.
    late: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
