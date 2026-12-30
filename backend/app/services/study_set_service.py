"""Study sets a lecturer shares with a subject, and learners' practice rounds.

Who may do what:
- manage (create, edit, publish, delete): an administrator, or a lecturer who
  may upload documents to that subject (assigned to it when it is restricted);
- view: anyone who may read the subject's content, published sets only; a set
  assigned to a class group only to that group's members.
Items may only cite shared documents (never someone's private file), so a set
cannot leak a private document to the class.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.core.enums import DocumentVisibility, UserRole
from app.core.exceptions import ConflictError, DomainError, ForbiddenError, NotFoundError
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.models.class_group import ClassGroup, ClassGroupMember
from app.models.study_set import StudyAttempt, StudySet
from app.models.subject import Subject
from app.models.user import User
from app.schemas.learning import (
    ItemAnalysis,
    ReviewEntry,
    StudyAnswer,
    StudyAttemptCreate,
    StudyAttemptResponse,
    StudyItem,
    StudyProgressResponse,
    StudySetAssignment,
    StudySetCreate,
    StudySetAnalysis,
    StudySetResponse,
    StudySetUpdate,
)
from app.services.subject_membership_service import SubjectMembershipService

REVIEW_LIMIT = 30
# Spaced review: after a miss the question is due at once; each correct answer
# in a row waits longer, and MASTERED_BOX correct answers in a row retire it.
REVIEW_WAIT_DAYS = (0, 1, 3, 7)
MASTERED_BOX = len(REVIEW_WAIT_DAYS)
HISTORY_LIMIT = 300


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    """SQLite returns naive UTC timestamps; PostgreSQL returns aware ones."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _question_key(text: str) -> str:
    return "q:" + " ".join(text.split()).casefold()


@dataclass
class _Track:
    """Answer history of one question for one learner."""

    study_set_id: str | None
    item_id: str | None
    question: str
    missed: bool = False
    box: int = 0
    last_at: datetime | None = None
    snapshot: dict | None = None


class StudySetService:
    def __init__(self, session: Session, memberships: SubjectMembershipService) -> None:
        self.session = session
        self.memberships = memberships

    # ---------- permissions ----------
    def can_manage(self, subject_id: UUID, user: User) -> bool:
        if user.role == UserRole.ADMIN:
            return True
        return user.role == UserRole.LECTURER and self.memberships.can_upload_subject_document(
            subject_id, user
        )

    def can_view(self, study_set: StudySet, user: User) -> bool:
        if study_set.kind != "set" or study_set.deleted_at:
            return False
        if self.can_manage(study_set.subject_id, user):
            return True
        if study_set.opens_at and _aware(study_set.opens_at) > _now():
            return False
        if not study_set.published or not self.memberships.can_access_subject_content(
            study_set.subject_id, user
        ):
            return False
        return study_set.class_group_id is None or study_set.class_group_id in self._groups_of(user)

    def _groups_of(self, user: User) -> set[UUID]:
        cache = self.__dict__.setdefault("_group_cache", {})
        if user.id not in cache:
            cache[user.id] = set(
                self.session.scalars(
                    select(ClassGroupMember.group_id).where(ClassGroupMember.user_id == user.id)
                )
            )
        return cache[user.id]

    # ---------- helpers ----------
    def subject(self, subject_id: UUID) -> Subject:
        """The subject, or NotFound."""
        return self._subject(subject_id)

    def _subject(self, subject_id: UUID) -> Subject:
        subject = self.session.get(Subject, subject_id)
        if subject is None:
            raise NotFoundError("Subject not found")
        return subject

    def _check_items(self, items: list[StudyItem], subject_id: UUID) -> list[dict]:
        """Every item cites a shared document of this subject, on a page it has."""
        ids = {item.source.document_id for item in items}
        documents = {
            document.id: document
            for document in self.session.scalars(select(Document).where(Document.id.in_(ids)))
        }
        last_page = dict(
            self.session.execute(
                select(DocumentChunk.document_id, func.max(DocumentChunk.page_number))
                .where(DocumentChunk.document_id.in_(ids))
                .group_by(DocumentChunk.document_id)
            ).all()
        )
        for number, item in enumerate(items, start=1):
            document = documents.get(item.source.document_id)
            if document is None:
                raise DomainError("A study item cites a document that no longer exists")
            if document.visibility == DocumentVisibility.PRIVATE:
                raise ForbiddenError(
                    "Bộ ôn tập chỉ được trích từ tài liệu chia sẻ, không dùng tài liệu riêng tư."
                )
            if document.subject_id is not None and document.subject_id != subject_id:
                raise DomainError(f"Câu {number} trích tài liệu của môn khác.")
            pages = last_page.get(document.id)
            if pages is not None and item.source.page_number > pages:
                raise DomainError(
                    f"Câu {number}: tài liệu “{document.file_name}” chỉ có {pages} trang/đoạn."
                )
        if len({item.id for item in items}) != len(items):
            raise DomainError("Mã câu hỏi trong bộ không được trùng nhau.")
        return [item.model_dump(mode="json") for item in items]

    def _group(self, group_id: UUID | None, subject_id: UUID) -> ClassGroup | None:
        if group_id is None:
            return None
        group = self.session.get(ClassGroup, group_id)
        if group is None or group.subject_id != subject_id:
            raise DomainError("Nhóm lớp không thuộc môn của bộ ôn tập.")
        return group

    def taker_counts(self, study_sets: list[StudySet], user: User) -> dict[UUID, int]:
        """Distinct students per set, for the sets ``user`` manages (one query)."""
        managed = [item.id for item in study_sets if self.can_manage(item.subject_id, user)]
        if not managed:
            return {}
        rows = self.session.execute(
            select(StudyAttempt.study_set_id, func.count(func.distinct(StudyAttempt.user_id)))
            .join(User, User.id == StudyAttempt.user_id)
            .where(StudyAttempt.study_set_id.in_(managed), User.role == UserRole.STUDENT)
            .group_by(StudyAttempt.study_set_id)
        )
        counts = {set_id: 0 for set_id in managed}
        counts.update({set_id: int(count) for set_id, count in rows})
        return counts

    def own_results(self, study_sets: list[StudySet], user: User) -> dict[UUID, tuple[int, int]]:
        """Quiz rounds ``user`` finished on each set and the best score in percent."""
        ids = [item.id for item in study_sets]
        if not ids:
            return {}
        ratio = StudyAttempt.correct_count * 100.0 / func.nullif(StudyAttempt.total_count, 0)
        rows = self.session.execute(
            select(StudyAttempt.study_set_id, func.count(), func.max(ratio))
            .where(
                StudyAttempt.study_set_id.in_(ids),
                StudyAttempt.user_id == user.id,
                StudyAttempt.mode == "quiz",
            )
            .group_by(StudyAttempt.study_set_id)
        )
        return {
            set_id: (int(count), round(float(best or 0)))
            for set_id, count, best in rows
        }

    def response(
        self,
        study_set: StudySet,
        user: User,
        *,
        with_items: bool = False,
        takers: dict[UUID, int] | None = None,
        own: dict[UUID, tuple[int, int]] | None = None,
    ) -> StudySetResponse:
        subject = self._subject(study_set.subject_id)
        author = self.session.get(User, study_set.created_by) if study_set.created_by else None
        group = (
            self.session.get(ClassGroup, study_set.class_group_id)
            if study_set.class_group_id
            else None
        )
        return StudySetResponse(
            id=study_set.id,
            subject_id=subject.id,
            subject_name=subject.name,
            subject_code=subject.code,
            title=study_set.title,
            description=study_set.description,
            published=study_set.published,
            item_count=len(study_set.items or []),
            created_by=study_set.created_by,
            created_by_name=author.full_name if author else None,
            can_manage=self.can_manage(study_set.subject_id, user),
            created_at=study_set.created_at,
            updated_at=study_set.updated_at,
            class_group_id=group.id if group else None,
            class_group_name=group.name if group else None,
            time_limit_minutes=study_set.time_limit_minutes,
            due_at=_aware(study_set.due_at) if study_set.due_at else None,
            opens_at=_aware(study_set.opens_at) if study_set.opens_at else None,
            attempt_limit=study_set.attempt_limit,
            shuffle_questions=bool(study_set.shuffle_questions),
            deleted_at=_aware(study_set.deleted_at) if study_set.deleted_at else None,
            taker_count=(takers or {}).get(study_set.id),
            my_attempt_count=None if own is None else own.get(study_set.id, (0, 0))[0],
            my_best_percent=(
                None if own is None or study_set.id not in own else own[study_set.id][1]
            ),
            items=[StudyItem.model_validate(item) for item in study_set.items] if with_items else None,
        )

    # ---------- study sets ----------
    def list(self, user: User, subject_id: UUID | None = None) -> list[StudySet]:
        query = select(StudySet).where(StudySet.kind == "set", StudySet.deleted_at.is_(None)).order_by(StudySet.updated_at.desc(), StudySet.id)
        if subject_id is not None:
            query = query.where(StudySet.subject_id == subject_id)
        return [item for item in self.session.scalars(query) if self.can_view(item, user)]

    def get(self, study_set_id: UUID, user: User) -> StudySet:
        study_set = self.session.get(StudySet, study_set_id)
        if study_set is None or not self.can_view(study_set, user):
            raise NotFoundError("Study set not found")
        return study_set

    def create(self, data: StudySetCreate, user: User) -> StudySet:
        self._subject(data.subject_id)
        if not self.can_manage(data.subject_id, user):
            raise ForbiddenError("Chỉ giảng viên phụ trách môn hoặc quản trị viên mới tạo được bộ ôn tập.")
        self._group(data.class_group_id, data.subject_id)
        study_set = StudySet(
            subject_id=data.subject_id,
            created_by=user.id,
            title=data.title,
            description=data.description or None,
            items=self._check_items(data.items, data.subject_id),
            published=data.published,
            opens_at=data.opens_at,
            attempt_limit=data.attempt_limit,
            shuffle_questions=bool(data.shuffle_questions),
            class_group_id=data.class_group_id,
            time_limit_minutes=data.time_limit_minutes,
            due_at=data.due_at,
        )
        self._validate_window(study_set)
        self.session.add(study_set)
        self.session.commit()
        return study_set

    @staticmethod
    def _validate_window(row: StudySet) -> None:
        if row.opens_at and row.due_at and _aware(row.opens_at) >= _aware(row.due_at):
            raise DomainError("Giờ mở phải trước hạn nộp.")

    def _managed(self, study_set_id: UUID, user: User, *, lock: bool = False) -> StudySet:
        study_set = self.session.get(StudySet, study_set_id, with_for_update=lock)
        if study_set is None or study_set.kind != "set" or study_set.deleted_at:
            raise NotFoundError("Study set not found")
        if not self.can_manage(study_set.subject_id, user):
            raise ForbiddenError("Chỉ giảng viên phụ trách môn hoặc quản trị viên mới sửa được bộ ôn tập.")
        return study_set

    def assign(self, study_set_id: UUID, data: StudySetAssignment, user: User) -> list[StudySet]:
        """Publish independent copies together, leaving the template untouched."""
        original = self._managed(study_set_id, user)
        if len(set(data.group_ids)) != len(data.group_ids):
            raise DomainError("Nhóm lớp bị trùng.")
        for group_id in data.group_ids:
            self._group(group_id, original.subject_id)
        items = self._check_items(
            [StudyItem.model_validate(item) for item in original.items], original.subject_id
        )
        copies = [
            StudySet(
                subject_id=original.subject_id, created_by=user.id,
                title=original.title, description=original.description, items=items,
                class_group_id=group_id, published=True, due_at=original.due_at,
                time_limit_minutes=original.time_limit_minutes,
                opens_at=original.opens_at, attempt_limit=original.attempt_limit,
                shuffle_questions=bool(original.shuffle_questions),
            )
            for group_id in data.group_ids
        ]
        self.session.add_all(copies)
        self.session.commit()
        return copies

    def update(self, study_set_id: UUID, data: StudySetUpdate, user: User) -> StudySet:
        study_set = self._managed(study_set_id, user, lock=True)
        previous = StudySet(
            kind="version", version_of=study_set.id, subject_id=study_set.subject_id,
            created_by=user.id, items=study_set.items, title=study_set.title,
            description=study_set.description, published=study_set.published,
            time_limit_minutes=study_set.time_limit_minutes, due_at=study_set.due_at,
            opens_at=study_set.opens_at, attempt_limit=study_set.attempt_limit,
            shuffle_questions=bool(study_set.shuffle_questions),
            class_group_id=study_set.class_group_id,
        )
        if data.items is not None or "class_group_id" in data.model_fields_set:
            changed_group = (
                "class_group_id" in data.model_fields_set
                and data.class_group_id != study_set.class_group_id
            )
            changed_items = data.items is not None and data.items != [
                StudyItem.model_validate(item) for item in study_set.items
            ]
            if (changed_items or changed_group) and self.taker_counts([study_set], user).get(study_set.id):
                raise ConflictError("Đã có bài nộp. Hãy lưu thành bản mới để giữ nguyên kết quả cũ.")
        if data.title is not None:
            study_set.title = data.title
        if "description" in data.model_fields_set:
            study_set.description = data.description or None
        if data.items is not None:
            study_set.items = self._check_items(data.items, study_set.subject_id)
        if data.published is not None:
            study_set.published = data.published
        if "class_group_id" in data.model_fields_set:
            self._group(data.class_group_id, study_set.subject_id)
            study_set.class_group_id = data.class_group_id
        if "time_limit_minutes" in data.model_fields_set:
            study_set.time_limit_minutes = data.time_limit_minutes
        if "due_at" in data.model_fields_set:
            study_set.due_at = data.due_at
        if "opens_at" in data.model_fields_set:
            study_set.opens_at = data.opens_at
        if "attempt_limit" in data.model_fields_set:
            study_set.attempt_limit = data.attempt_limit
        if "shuffle_questions" in data.model_fields_set and data.shuffle_questions is not None:
            study_set.shuffle_questions = data.shuffle_questions
        self._validate_window(study_set)
        if any(getattr(previous, field) != getattr(study_set, field)
               for field in data.model_fields_set):
            self.session.add(previous)
        self.session.commit()
        return study_set

    def delete(self, study_set_id: UUID, user: User) -> tuple[str, UUID]:
        """Delete and return (title, subject_id) for the audit log."""
        study_set = self._managed(study_set_id, user, lock=True)
        snapshot = (study_set.title, study_set.subject_id)
        study_set.deleted_at = _now()
        study_set.published = False
        self.session.commit()
        return snapshot

    # ---------- practice attempts ----------
    def _scored(self, answers: list[StudyAnswer], user: User) -> list[dict]:
        """Answers with ``correct`` recomputed from the sets' current items.

        The client cannot raise its own score: an answer to a set's item is
        checked against that item; an item the set no longer has is refused."""
        sets: dict[UUID, dict[str, dict]] = {}
        scored = []
        for answer in answers:
            entry = answer.model_dump(mode="json")
            if answer.study_set_id is not None:
                if answer.study_set_id not in sets:
                    study_set = self.get(answer.study_set_id, user)
                    sets[answer.study_set_id] = {item["id"]: item for item in study_set.items}
                item = sets[answer.study_set_id].get(answer.item_id)
                if item is None:
                    raise DomainError("Câu trả lời không khớp câu nào trong bộ ôn tập.")
                entry["correct"] = answer.chosen is not None and answer.chosen == item["correct_index"]
            scored.append(entry)
        return scored

    def record_attempt(self, data: StudyAttemptCreate, user: User) -> StudyAttempt:
        subject_id: UUID | None = None
        study_set: StudySet | None = None
        if data.study_set_id is not None:
            study_set = self.get(data.study_set_id, user)
            self.session.refresh(study_set, with_for_update=True)
            if not self.can_view(study_set, user):
                raise NotFoundError("Study set not found")
            if data.mode == "quiz" and study_set.attempt_limit is not None:
                used = self.own_results([study_set], user).get(study_set.id, (0, 0))[0]
                if used >= study_set.attempt_limit:
                    raise ConflictError("Bạn đã hết lượt làm bài cho bộ này.")
                if len(data.answers) != len(study_set.items) or {
                    a.item_id for a in data.answers
                } != {i["id"] for i in study_set.items}:
                    raise DomainError("Cần nộp đầy đủ danh sách câu hỏi của bộ đề.")
            subject_id = study_set.subject_id
        if data.conversation_id is not None:
            conversation = self.session.get(Conversation, data.conversation_id)
            if conversation is None or conversation.user_id != user.id:
                raise NotFoundError("Conversation not found")
            subject_id = subject_id or conversation.subject_id
            if subject_id is None and conversation.document_id is not None:
                document = self.session.get(Document, conversation.document_id)
                subject_id = document.subject_id if document else None
        answers = list(data.answers)
        if study_set is not None and data.mode == "quiz":
            answers = [
                answer.model_copy(update={"study_set_id": study_set.id}) for answer in answers
            ]
        scored = self._scored(answers, user) if answers else None
        correct_count, total_count = data.correct_count, data.total_count
        if scored:
            correct_count = sum(1 for entry in scored if entry["correct"])
            total_count = max(len(scored), 1)
        late = bool(
            study_set is not None
            and data.mode == "quiz"
            and study_set.due_at is not None
            and _now() > _aware(study_set.due_at)
        )
        attempt = StudyAttempt(
            user_id=user.id,
            study_set_id=data.study_set_id,
            conversation_id=data.conversation_id,
            subject_id=subject_id,
            mode=data.mode,
            title=data.title,
            correct_count=correct_count,
            total_count=total_count,
            review_items=[item.model_dump(mode="json") for item in data.review_items],
            answers=scored,
            duration_seconds=data.duration_seconds,
            late=late,
            # Set here, to the microsecond, so two rounds in the same second
            # keep their order (SQLite's CURRENT_TIMESTAMP has whole seconds).
            created_at=_now(),
        )
        self.session.add(attempt)
        self.session.commit()
        return attempt

    @staticmethod
    def attempt_response(attempt: StudyAttempt) -> StudyAttemptResponse:
        return StudyAttemptResponse(
            id=attempt.id,
            study_set_id=attempt.study_set_id,
            conversation_id=attempt.conversation_id,
            subject_id=attempt.subject_id,
            mode=attempt.mode,
            title=attempt.title,
            correct_count=attempt.correct_count,
            total_count=attempt.total_count,
            review_count=len(attempt.review_items or []),
            duration_seconds=attempt.duration_seconds,
            late=bool(attempt.late),
            created_at=attempt.created_at,
        )

    def progress(self, user: User, recent: int = 8) -> StudyProgressResponse:
        mine = StudyAttempt.user_id == user.id
        count = self.session.scalar(select(func.count()).where(mine)) or 0
        quiz = (StudyAttempt.user_id == user.id) & (StudyAttempt.mode == "quiz")
        ratio = StudyAttempt.correct_count * 100.0 / StudyAttempt.total_count
        average = self.session.scalar(select(func.avg(ratio)).where(quiz))
        best = self.session.scalar(select(func.max(ratio)).where(quiz))
        latest = list(
            self.session.scalars(
                select(StudyAttempt)
                .where(mine)
                .order_by(StudyAttempt.created_at.desc(), StudyAttempt.id.desc())
                .limit(max(recent, 40))
            )
        )
        queue, upcoming, next_at, mastered = self._review_schedule(user)
        return StudyProgressResponse(
            attempt_count=count,
            average_percent=None if average is None else round(float(average)),
            best_percent=None if best is None else round(float(best)),
            recent=[self.attempt_response(attempt) for attempt in latest[:recent]],
            review_items=[entry.item for entry in queue],
            review_queue=queue,
            upcoming_count=upcoming,
            next_review_at=next_at,
            mastered_count=mastered,
        )

    # ---------- spaced review ----------
    def _review_schedule(
        self, user: User
    ) -> tuple[list[ReviewEntry], int, datetime | None, int]:
        """Due missed questions, how many wait for later, and how many are learnt.

        Built from the learner's own answer history, so no extra table is needed:
        a question enters the schedule when it is missed, and each later correct
        answer in a row moves it to a longer wait."""
        attempts = list(
            self.session.scalars(
                select(StudyAttempt)
                .where(StudyAttempt.user_id == user.id)
                .order_by(StudyAttempt.created_at.desc(), StudyAttempt.id.desc())
                .limit(HISTORY_LIMIT)
            )
        )
        attempts.reverse()
        tracks: dict[str, _Track] = {}

        def track(set_id: str | None, item_id: str | None, question: str) -> _Track:
            key = f"{set_id}:{item_id}" if set_id and item_id else _question_key(question)
            if key not in tracks:
                tracks[key] = _Track(set_id, item_id if set_id else None, question)
            return tracks[key]

        for attempt in attempts:
            at = _aware(attempt.created_at)
            set_id = str(attempt.study_set_id) if attempt.study_set_id else None
            snapshots: dict[str, dict] = {}
            for raw in attempt.review_items or []:
                snapshots[_question_key(str(raw.get("question", "")))] = raw
            if attempt.answers:
                events = [
                    (entry.get("study_set_id"), entry.get("item_id"), entry.get("question", ""), entry.get("correct"))
                    for entry in attempt.answers
                ]
            else:
                # Older rounds only kept the missed items.
                events = [
                    (set_id, raw.get("id"), str(raw.get("question", "")), False)
                    for raw in attempt.review_items or []
                ]
            for event_set, item_id, question, correct in events:
                entry = track(event_set, item_id, question)
                entry.last_at = at
                snapshot = snapshots.get(_question_key(question))
                if snapshot is not None:
                    entry.snapshot = snapshot
                if correct:
                    entry.box += 1
                else:
                    entry.missed = True
                    entry.box = 0

        missed = [entry for entry in tracks.values() if entry.missed]
        set_ids = {UUID(entry.study_set_id) for entry in missed if entry.study_set_id}
        live_items: dict[str, dict[str, dict]] = {}
        if set_ids:
            for study_set in self.session.scalars(select(StudySet).where(StudySet.id.in_(set_ids))):
                if self.can_view(study_set, user):
                    live_items[str(study_set.id)] = {item["id"]: item for item in study_set.items}

        now = _now()
        due: list[ReviewEntry] = []
        upcoming = 0
        next_at: datetime | None = None
        mastered = 0
        for entry in missed:
            if entry.box >= MASTERED_BOX:
                mastered += 1
                continue
            # The set's current wording when the learner can still open it;
            # otherwise the copy saved with the missed answer.
            current = live_items.get(entry.study_set_id or "", {}).get(entry.item_id or "")
            raw = current or entry.snapshot
            if raw is None or entry.last_at is None:
                continue
            due_at = entry.last_at + timedelta(days=REVIEW_WAIT_DAYS[entry.box])
            if due_at > now:
                upcoming += 1
                next_at = due_at if next_at is None else min(next_at, due_at)
                continue
            due.append(
                ReviewEntry(
                    item=StudyItem.model_validate(raw),
                    study_set_id=UUID(entry.study_set_id) if entry.study_set_id else None,
                    box=entry.box,
                    due_at=due_at,
                )
            )
        due.sort(key=lambda entry: entry.due_at)
        return due[:REVIEW_LIMIT], upcoming + max(0, len(due) - REVIEW_LIMIT), next_at, mastered

    # ---------- results per question ----------
    def analysis(
        self, study_set_id: UUID, user: User, class_group_id: UUID | None = None
    ) -> StudySetAnalysis:
        """Anonymous per-question results from each student's first round.

        The first round shows what the class understood before practising the
        same questions again; later rounds still count in ``attempt_count``."""
        study_set = self._managed(study_set_id, user)
        query = (
            select(StudyAttempt)
            .join(User, User.id == StudyAttempt.user_id)
            .where(
                StudyAttempt.study_set_id == study_set.id,
                StudyAttempt.mode == "quiz",
                User.role == UserRole.STUDENT,
            )
            .order_by(StudyAttempt.created_at, StudyAttempt.id)
        )
        if class_group_id is not None:
            self._group(class_group_id, study_set.subject_id)
            query = query.where(
                StudyAttempt.user_id.in_(
                    select(ClassGroupMember.user_id).where(ClassGroupMember.group_id == class_group_id)
                )
            )
        attempts = list(self.session.scalars(query))
        first: dict[UUID, StudyAttempt] = {}
        for attempt in attempts:
            first.setdefault(attempt.user_id, attempt)
        counts: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0, 0])
        right: dict[str, int] = defaultdict(int)
        for attempt in first.values():
            for answer in attempt.answers or []:
                key = str(answer.get("item_id"))
                chosen = answer.get("chosen")
                counts[key][chosen if isinstance(chosen, int) and 0 <= chosen <= 3 else 4] += 1
                right[key] += 1 if answer.get("correct") else 0
        scores = [a.correct_count * 100 / a.total_count for a in first.values()]
        durations = [a.duration_seconds for a in first.values() if a.duration_seconds is not None]
        items = []
        for position, raw in enumerate(study_set.items, start=1):
            item = StudyItem.model_validate(raw)
            choices = counts[item.id]
            answered = sum(choices)
            items.append(
                ItemAnalysis(
                    item_id=item.id,
                    position=position,
                    question=item.question,
                    options=item.options,
                    correct_index=item.correct_index,
                    level=item.level,
                    source=item.source,
                    answered=answered,
                    correct=right[item.id],
                    correct_percent=round(right[item.id] * 100 / answered) if answered else None,
                    choices=choices,
                )
            )
        return StudySetAnalysis(
            study_set_id=study_set.id,
            class_group_id=class_group_id,
            attempt_count=len(attempts),
            student_count=len(first),
            average_percent=round(sum(scores) / len(scores)) if scores else None,
            late_count=sum(1 for attempt in first.values() if attempt.late),
            average_duration_seconds=round(sum(durations) / len(durations)) if durations else None,
            items=items,
        )

    def for_export(self, study_set_id: UUID, user: User) -> tuple[StudySet, Subject]:
        study_set = self._managed(study_set_id, user)
        return study_set, self._subject(study_set.subject_id)
