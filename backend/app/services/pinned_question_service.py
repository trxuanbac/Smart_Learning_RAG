"""Starter questions a lecturer pins on a subject.

Whoever may manage the subject's study sets (an administrator, or a lecturer
allowed to share documents in the subject) replaces the whole ordered list at
once; anyone who can read the subject's content sees it.
"""

from __future__ import annotations

from uuid import UUID
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from app.core.enums import UserRole
from app.core.exceptions import ForbiddenError, NotFoundError
from app.models.pinned_question import PinnedQuestion
from app.models.subject import Subject
from app.models.user import User
from app.services.subject_membership_service import SubjectMembershipService


class PinnedQuestionService:
    def __init__(self, session: Session, memberships: SubjectMembershipService) -> None:
        self.session = session
        self.memberships = memberships

    def _subject(self, subject_id: UUID) -> Subject:
        subject = self.session.get(Subject, subject_id)
        if subject is None:
            raise NotFoundError("Subject not found")
        return subject

    def can_manage(self, subject_id: UUID, user: User) -> bool:
        if user.role == UserRole.ADMIN:
            return True
        return user.role == UserRole.LECTURER and self.memberships.can_upload_subject_document(
            subject_id, user
        )

    def list(self, subject_id: UUID, user: User) -> list[PinnedQuestion]:
        self._subject(subject_id)
        if not (
            self.can_manage(subject_id, user)
            or self.memberships.can_access_subject_content(subject_id, user)
        ):
            raise ForbiddenError("Bạn chưa có quyền xem nội dung môn học này.")
        return list(
            self.session.scalars(
                select(PinnedQuestion)
                .where(PinnedQuestion.subject_id == subject_id)
                .order_by(PinnedQuestion.position, PinnedQuestion.created_at)
            )
        )

    def replace(self, subject_id: UUID, questions: list[str], user: User) -> list[PinnedQuestion]:
        self._subject(subject_id)
        if not self.can_manage(subject_id, user):
            raise ForbiddenError("Chỉ giảng viên phụ trách môn hoặc quản trị viên mới ghim được câu hỏi.")
        self.session.execute(delete(PinnedQuestion).where(PinnedQuestion.subject_id == subject_id))
        rows = [
            PinnedQuestion(subject_id=subject_id, created_by=user.id, text=text, position=index)
            for index, text in enumerate(questions)
        ]
        self.session.add_all(rows)
        self.session.commit()
        for row in rows:
            self.session.refresh(row)
        return rows
