"""Class groups of a subject and their students.

A lecturer who manages a subject's study sets also manages its groups. Only
active student accounts that may read the subject can be members. Deleting a
group hands its study sets back to the whole subject.
"""

from __future__ import annotations

from uuid import UUID
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session
from app.core.enums import UserRole
from app.core.exceptions import ConflictError, DomainError, ForbiddenError, NotFoundError
from app.models.class_group import ClassGroup, ClassGroupMember
from app.models.study_set import StudySet
from app.models.user import User
from app.schemas.learning import ClassGroupMemberResponse, ClassGroupResponse
from app.services.study_set_service import StudySetService

CANDIDATE_LIMIT = 20


class ClassGroupService:
    def __init__(self, session: Session, study_sets: StudySetService) -> None:
        self.session = session
        self.study_sets = study_sets
        self.memberships = study_sets.memberships

    def _require_manager(self, subject_id: UUID, user: User) -> None:
        self.study_sets.subject(subject_id)
        if not self.study_sets.can_manage(subject_id, user):
            raise ForbiddenError("Chỉ giảng viên phụ trách môn hoặc quản trị viên mới quản lý nhóm lớp.")

    def _managed(self, group_id: UUID, user: User) -> ClassGroup:
        group = self.session.get(ClassGroup, group_id)
        if group is None:
            raise NotFoundError("Class group not found")
        self._require_manager(group.subject_id, user)
        return group

    @staticmethod
    def _member(user: User) -> ClassGroupMemberResponse:
        return ClassGroupMemberResponse(id=user.id, full_name=user.full_name, email=user.email)

    def response(self, group: ClassGroup) -> ClassGroupResponse:
        members = list(
            self.session.scalars(
                select(User)
                .join(ClassGroupMember, ClassGroupMember.user_id == User.id)
                .where(ClassGroupMember.group_id == group.id)
                .order_by(User.full_name, User.email)
            )
        )
        sets = self.session.scalar(
            select(func.count()).select_from(StudySet).where(StudySet.class_group_id == group.id, StudySet.kind == "set", StudySet.deleted_at.is_(None))
        )
        return ClassGroupResponse(
            id=group.id,
            subject_id=group.subject_id,
            name=group.name,
            member_count=len(members),
            study_set_count=sets or 0,
            members=[self._member(member) for member in members],
            created_at=group.created_at,
        )

    def list(self, subject_id: UUID, user: User) -> list[ClassGroup]:
        self._require_manager(subject_id, user)
        return list(
            self.session.scalars(
                select(ClassGroup).where(ClassGroup.subject_id == subject_id).order_by(ClassGroup.name)
            )
        )

    def _name_free(self, subject_id: UUID, name: str, exclude: UUID | None = None) -> None:
        query = select(ClassGroup.id).where(
            ClassGroup.subject_id == subject_id, func.lower(ClassGroup.name) == name.lower()
        )
        if exclude is not None:
            query = query.where(ClassGroup.id != exclude)
        if self.session.scalar(query) is not None:
            raise ConflictError("Môn này đã có nhóm lớp cùng tên.")

    def create(self, subject_id: UUID, name: str, user: User) -> ClassGroup:
        self._require_manager(subject_id, user)
        self._name_free(subject_id, name)
        group = ClassGroup(subject_id=subject_id, name=name, created_by=user.id)
        self.session.add(group)
        self.session.commit()
        return group

    def rename(self, group_id: UUID, name: str, user: User) -> ClassGroup:
        group = self._managed(group_id, user)
        self._name_free(group.subject_id, name, exclude=group.id)
        group.name = name
        self.session.commit()
        return group

    def delete(self, group_id: UUID, user: User) -> tuple[str, UUID]:
        """Delete and return (name, subject_id) for the audit log."""
        group = self._managed(group_id, user)
        snapshot = (group.name, group.subject_id)
        # Explicit, so SQLite without foreign-key enforcement behaves the same.
        self.session.execute(
            update(StudySet).where(StudySet.class_group_id == group.id).values(class_group_id=None)
        )
        self.session.query(ClassGroupMember).filter(ClassGroupMember.group_id == group.id).delete()
        self.session.delete(group)
        self.session.commit()
        return snapshot

    def _eligible(self, user: User, subject_id: UUID) -> bool:
        return (
            user.role == UserRole.STUDENT
            and user.is_active
            and self.memberships.can_access_subject_content(subject_id, user)
        )

    def set_members(self, group_id: UUID, user_ids: list[UUID], user: User) -> ClassGroup:
        group = self._managed(group_id, user)
        wanted = list(dict.fromkeys(user_ids))
        accounts = {
            account.id: account
            for account in self.session.scalars(select(User).where(User.id.in_(wanted)))
        } if wanted else {}
        refused = [uid for uid in wanted if uid not in accounts or not self._eligible(accounts[uid], group.subject_id)]
        if refused:
            raise DomainError(
                "Chỉ thêm được tài khoản sinh viên đang hoạt động và được học môn này."
            )
        self.session.query(ClassGroupMember).filter(ClassGroupMember.group_id == group.id).delete()
        for uid in wanted:
            self.session.add(ClassGroupMember(group_id=group.id, user_id=uid))
        self.session.commit()
        return group

    def candidates(self, subject_id: UUID, query: str | None, user: User) -> list[ClassGroupMemberResponse]:
        """Students to add: those enrolled in the subject, or a name/email search."""
        self._require_manager(subject_id, user)
        statement = select(User).where(User.role == UserRole.STUDENT, User.is_active.is_(True))
        text = (query or "").strip()
        if len(text) >= 2:
            pattern = f"%{text.lower()}%"
            statement = statement.where(
                or_(func.lower(User.email).like(pattern), func.lower(User.full_name).like(pattern))
            )
        else:
            enrolled = self.memberships.get_policy(subject_id).student_ids
            if not enrolled:
                return []
            statement = statement.where(User.id.in_(enrolled))
        found = self.session.scalars(statement.order_by(User.full_name, User.email).limit(CANDIDATE_LIMIT * 3))
        eligible = [account for account in found if self._eligible(account, subject_id)]
        return [self._member(account) for account in eligible[:CANDIDATE_LIMIT]]
