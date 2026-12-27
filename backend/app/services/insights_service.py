"""Aggregate learning activity per subject, never exposing who asked what.

- teaching(): the subjects a lecturer teaches (assigned to it, or has shared
  documents in it) with document, class and activity counts;
- subject_insights(): what one class asks about: counts, the busiest days, the
  most cited pages, frequent terms and anonymous question texts. Question
  texts are only returned once at least PRIVACY_FLOOR learners have asked, so
  a lecturer cannot tell a single learner's questions apart;
- usage(): per-subject totals for administrators.
Only learners' (STUDENT) conversations are counted.
"""

import re
import unicodedata
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from uuid import UUID
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session
from app.core.enums import (
    DocumentProcessingStatus,
    DocumentVisibility,
    MessageRole,
    UserRole,
)
from app.core.exceptions import ForbiddenError, NotFoundError
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.message import Message
from app.models.message_source import MessageSource
from app.models.pinned_question import PinnedQuestion
from app.models.study_set import StudySet
from app.models.subject import Subject
from app.models.user import User
from app.schemas.learning import (
    CitedPage,
    ClassQuestion,
    CountPoint,
    KeywordCount,
    SubjectInsightsResponse,
    SubjectUsageRow,
    TeachingSubjectSummary,
)
from app.services.subject_membership_service import SubjectMembershipService

PRIVACY_FLOOR = 3

# Function words that say nothing about the topic of a question.
STOPWORDS = frozenset(
    """
    a à á ạ ả ai anh bao bằng bị bởi các cách cái cần chỉ cho chúng có của cùng cũng
    đã đang đây để đến đều điều đó được gì giải giúp hãy hay hơn khi không là làm lại
    lên mà mấy mình mỗi một nào này nên nếu nêu ngoài người nhau nhiều như nhưng những
    nói ở phải qua ra rằng rất rồi sao sau sẽ so sự tại tôi trên trong trước từ và vào
    về vì việc với vậy theo thế thì tại sao gồm bước hoạt động thế nào là gì ví dụ
    em bạn chương trang tài liệu hỏi giải thích trình bày cho biết hai chính chọn
    the a an of to in on for and or is are what how why which with by from be this that
    explain describe
    """.split()
)
# Wording of the built-in starter prompts, not the subject's topics.
BOILERPLATE = frozenset(
    {"tóm tắt", "nội dung", "khái niệm", "quan trọng", "phạm vi", "dàn ý", "ôn tập", "so sánh"}
)
WORD = re.compile(r"[\w]+", re.UNICODE)


def _normalise(text: str) -> list[str]:
    text = unicodedata.normalize("NFC", text.lower())
    return [token for token in WORD.findall(text) if not token.isdigit()]


def keywords(questions: list[str], limit: int = 12) -> list[KeywordCount]:
    """Frequent two-syllable terms (Vietnamese words are mostly two syllables)
    plus standalone acronyms or long words such as DHCP or "subnetting"."""
    def usable(first: str, second: str) -> bool:
        return (
            first not in STOPWORDS
            and second not in STOPWORDS
            and f"{first} {second}" not in BOILERPLATE
        )

    tokenised = [_normalise(question) for question in questions]
    # Acronyms as typed (DHCP, OSPF) and long Latin terms (subnetting) stand
    # alone; short unaccented syllables are usually Vietnamese typed without marks.
    acronyms = {
        token.lower()
        for question in questions
        for token in WORD.findall(question)
        if len(token) >= 2 and token.isascii() and token.isupper()
    }
    # Every candidate pair, to decide where one word ends and the next begins:
    # "tóm tắt nội dung" is "tóm tắt" + "nội dung", not "tắt nội".
    pair_counts: Counter[str] = Counter(
        f"{a} {b}" for tokens in tokenised for a, b in zip(tokens, tokens[1:]) if usable(a, b)
    )
    counts: Counter[str] = Counter()
    for tokens in tokenised:
        seen: set[str] = set()
        index = 0
        while index < len(tokens) - 1:
            first, second = tokens[index], tokens[index + 1]
            if f"{first} {second}" in BOILERPLATE:
                index += 2  # consume the whole prompt phrase
                continue
            if not usable(first, second):
                index += 1
                continue
            here = pair_counts[f"{first} {second}"]
            ahead = (
                pair_counts[f"{second} {tokens[index + 2]}"] if index + 2 < len(tokens) else 0
            )
            if ahead > here:  # the next pair is the likelier word
                index += 1
                continue
            seen.add(f"{first} {second}")
            index += 2
        for token in tokens:
            if token in STOPWORDS:
                continue
            if token in acronyms or (token.isascii() and token.isalpha() and len(token) >= 6):
                seen.add(token)
        counts.update(seen)  # one vote per question
    ranked = [
        (term, count)
        for term, count in counts.most_common()
        if count >= 2 or len(questions) < 4
    ]
    # Drop single words already covered by a frequent pair.
    pairs = {term for term, _ in ranked if " " in term}
    result = [
        KeywordCount(term=term, count=count)
        for term, count in ranked
        if " " in term or not any(term in pair.split() for pair in pairs)
    ]
    return result[:limit]


class InsightsService:
    def __init__(self, session: Session, memberships: SubjectMembershipService) -> None:
        self.session = session
        self.memberships = memberships

    # ---------- shared pieces ----------
    def _subject(self, subject_id: UUID) -> Subject:
        subject = self.session.get(Subject, subject_id)
        if subject is None:
            raise NotFoundError("Subject not found")
        return subject

    @staticmethod
    def _in_subject(subject_id: UUID):
        """Conversations about a subject: subject scope, or a document of it."""
        documents = select(Document.id).where(Document.subject_id == subject_id)
        return or_(Conversation.subject_id == subject_id, Conversation.document_id.in_(documents))

    def _learner_conversations(self, subject_id: UUID):
        learners = select(User.id).where(User.role == UserRole.STUDENT)
        return select(Conversation.id).where(
            self._in_subject(subject_id), Conversation.user_id.in_(learners)
        )

    def can_view_insights(self, subject_id: UUID, user: User) -> bool:
        if user.role == UserRole.ADMIN:
            return True
        if user.role != UserRole.LECTURER:
            return False
        record = self.memberships.get_policy(subject_id)
        if user.id in record.lecturer_ids:
            return True
        return not record.restricted and self._has_shared(subject_id, user)

    def _has_shared(self, subject_id: UUID, user: User) -> bool:
        return (
            self.session.scalar(
                select(func.count()).where(
                    Document.subject_id == subject_id,
                    Document.uploader_id == user.id,
                    Document.visibility == DocumentVisibility.SUBJECT,
                )
            )
            or 0
        ) > 0

    def _question_count(self, subject_id: UUID, since: datetime | None = None) -> int:
        query = select(func.count()).where(
            Message.role == MessageRole.USER,
            Message.conversation_id.in_(self._learner_conversations(subject_id)),
        )
        if since is not None:
            query = query.where(Message.created_at >= since)
        return self.session.scalar(query) or 0

    # ---------- lecturer: subjects I teach ----------
    def teaching(self, user: User) -> list[TeachingSubjectSummary]:
        if user.role not in (UserRole.LECTURER, UserRole.ADMIN):
            raise ForbiddenError("Chỉ giảng viên mới có danh sách môn phụ trách.")
        shared = set(
            self.session.scalars(
                select(Document.subject_id).where(
                    Document.uploader_id == user.id,
                    Document.visibility == DocumentVisibility.SUBJECT,
                    Document.subject_id.is_not(None),
                )
            )
        )
        subjects = list(self.session.scalars(select(Subject).order_by(Subject.code)))
        week_ago = datetime.now(UTC) - timedelta(days=7)
        rows: list[TeachingSubjectSummary] = []
        for subject in subjects:
            record = self.memberships.get_policy(subject.id)
            assigned = user.id in record.lecturer_ids
            if not assigned and subject.id not in shared:
                continue
            statuses = dict(
                self.session.execute(
                    select(Document.processing_status, func.count())
                    .where(
                        Document.subject_id == subject.id,
                        Document.visibility == DocumentVisibility.SUBJECT,
                    )
                    .group_by(Document.processing_status)
                ).all()
            )
            rows.append(
                TeachingSubjectSummary(
                    subject_id=subject.id,
                    subject_code=subject.code,
                    subject_name=subject.name,
                    is_assigned=assigned,
                    restricted=record.restricted,
                    student_count=len(record.student_ids),
                    document_count=sum(statuses.values()),
                    ready_count=statuses.get(DocumentProcessingStatus.READY, 0),
                    processing_count=statuses.get(DocumentProcessingStatus.PROCESSING, 0)
                    + statuses.get(DocumentProcessingStatus.UPLOADED, 0),
                    failed_count=statuses.get(DocumentProcessingStatus.FAILED, 0),
                    question_count_7d=self._question_count(subject.id, week_ago),
                    study_set_count=self.session.scalar(
                        select(func.count()).where(StudySet.subject_id == subject.id, StudySet.kind == "set", StudySet.deleted_at.is_(None))
                    )
                    or 0,
                    pinned_count=self.session.scalar(
                        select(func.count()).where(PinnedQuestion.subject_id == subject.id)
                    )
                    or 0,
                )
            )
        return rows

    # ---------- lecturer: what my class asks ----------
    def subject_insights(self, subject_id: UUID, user: User, days: int = 30) -> SubjectInsightsResponse:
        subject = self._subject(subject_id)
        if not self.can_view_insights(subject_id, user):
            raise ForbiddenError("Chỉ giảng viên phụ trách môn hoặc quản trị viên mới xem được thống kê lớp.")
        since = datetime.now(UTC) - timedelta(days=days)
        conversations = self._learner_conversations(subject_id)
        questions = list(
            self.session.execute(
                select(Message.content, Message.created_at, Conversation.user_id)
                .join(Conversation, Conversation.id == Message.conversation_id)
                .where(
                    Message.role == MessageRole.USER,
                    Message.conversation_id.in_(conversations),
                    Message.created_at >= since,
                )
                .order_by(Message.created_at.desc())
            ).all()
        )
        learner_count = len({row.user_id for row in questions})
        answers = and_(
            Message.role == MessageRole.ASSISTANT,
            Message.conversation_id.in_(conversations),
            Message.created_at >= since,
        )
        answer_count = self.session.scalar(select(func.count()).where(answers)) or 0
        sourced = (
            self.session.scalar(
                select(func.count(func.distinct(MessageSource.message_id)))
                .join(Message, Message.id == MessageSource.message_id)
                .where(answers)
            )
            or 0
        )
        ratings = dict(
            self.session.execute(
                select(Message.feedback_rating, func.count())
                .where(answers, Message.feedback_rating.is_not(None))
                .group_by(Message.feedback_rating)
            ).all()
        )
        top = self.session.execute(
            select(
                MessageSource.document_id,
                Document.file_name,
                MessageSource.page_number,
                func.count().label("uses"),
            )
            .join(Message, Message.id == MessageSource.message_id)
            .join(Document, Document.id == MessageSource.document_id)
            .where(answers, Document.visibility != DocumentVisibility.PRIVATE)
            .group_by(MessageSource.document_id, Document.file_name, MessageSource.page_number)
            .order_by(func.count().desc(), MessageSource.page_number)
            .limit(8)
        ).all()
        by_day: Counter[date] = Counter(
            (row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=UTC))
            .astimezone(UTC)
            .date()
            for row in questions
        )
        today = datetime.now(UTC).date()
        span = min(days, 30)
        daily = [
            CountPoint(day=today - timedelta(days=offset), count=by_day.get(today - timedelta(days=offset), 0))
            for offset in range(span - 1, -1, -1)
        ]
        open_texts = learner_count >= PRIVACY_FLOOR
        unhelpful: list[ClassQuestion] = []
        if open_texts:
            disliked = self.session.execute(
                select(Message.conversation_id, Message.created_at).where(
                    answers, Message.feedback_rating == "UNHELPFUL"
                )
                .order_by(Message.created_at.desc())
                .limit(10)
            ).all()
            for conversation_id, answered_at in disliked:
                asked = self.session.execute(
                    select(Message.content, Message.created_at)
                    .where(
                        Message.conversation_id == conversation_id,
                        Message.role == MessageRole.USER,
                        Message.created_at <= answered_at,
                    )
                    .order_by(Message.created_at.desc())
                    .limit(1)
                ).first()
                if asked:
                    unhelpful.append(ClassQuestion(text=asked.content[:500], asked_at=asked.created_at))
        return SubjectInsightsResponse(
            subject_id=subject.id,
            subject_code=subject.code,
            subject_name=subject.name,
            days=days,
            question_count=len(questions),
            learner_count=learner_count,
            answer_count=answer_count,
            sourced_answer_count=sourced,
            helpful_count=ratings.get("HELPFUL", 0),
            unhelpful_count=ratings.get("UNHELPFUL", 0),
            daily_questions=daily,
            top_pages=[
                CitedPage(
                    document_id=row.document_id,
                    document_name=row.file_name,
                    page_number=row.page_number,
                    count=row.uses,
                )
                for row in top
            ],
            keywords=keywords([row.content for row in questions]),
            recent_questions=[
                ClassQuestion(text=row.content[:500], asked_at=row.created_at)
                for row in questions[:15]
            ]
            if open_texts
            else [],
            unhelpful_questions=unhelpful,
            privacy_floor=PRIVACY_FLOOR,
        )

    # ---------- admin: usage per subject ----------
    def usage(self) -> list[SubjectUsageRow]:
        rows: list[SubjectUsageRow] = []
        for subject in self.session.scalars(select(Subject).order_by(Subject.code)):
            conversations = self._learner_conversations(subject.id)
            answers = and_(
                Message.role == MessageRole.ASSISTANT, Message.conversation_id.in_(conversations)
            )
            ratings = dict(
                self.session.execute(
                    select(Message.feedback_rating, func.count())
                    .where(answers, Message.feedback_rating.is_not(None))
                    .group_by(Message.feedback_rating)
                ).all()
            )
            rows.append(
                SubjectUsageRow(
                    subject_id=subject.id,
                    subject_code=subject.code,
                    subject_name=subject.name,
                    document_count=self.session.scalar(
                        select(func.count()).where(Document.subject_id == subject.id)
                    )
                    or 0,
                    failed_count=self.session.scalar(
                        select(func.count()).where(
                            Document.subject_id == subject.id,
                            Document.processing_status == DocumentProcessingStatus.FAILED,
                        )
                    )
                    or 0,
                    conversation_count=self.session.scalar(
                        select(func.count()).select_from(conversations.subquery())
                    )
                    or 0,
                    question_count=self._question_count(subject.id),
                    answer_count=self.session.scalar(select(func.count()).where(answers)) or 0,
                    sourced_answer_count=self.session.scalar(
                        select(func.count(func.distinct(MessageSource.message_id)))
                        .join(Message, Message.id == MessageSource.message_id)
                        .where(answers)
                    )
                    or 0,
                    helpful_count=ratings.get("HELPFUL", 0),
                    unhelpful_count=ratings.get("UNHELPFUL", 0),
                    study_set_count=self.session.scalar(
                        select(func.count()).where(StudySet.subject_id == subject.id, StudySet.kind == "set", StudySet.deleted_at.is_(None))
                    )
                    or 0,
                )
            )
        return rows
