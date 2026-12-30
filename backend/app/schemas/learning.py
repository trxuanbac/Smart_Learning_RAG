"""Role features: study sets, practice attempts, the citation notebook, pinned
questions, class insights, subject usage and the audit log."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from app.rag.language import AnswerLanguage
from app.schemas.quiz import QuestionLevel, QuizItemResponse


# ---------- Study sets ----------
MAX_STUDY_ITEMS = 100
# One request; the service asks the model in rounds of at most 10.
MAX_DRAFT_QUESTIONS = 30


class StudySourceRef(BaseModel):
    """Where a study item came from, so learners can open the cited page."""

    model_config = ConfigDict(extra="ignore")
    document_id: UUID
    document_name: str = Field(min_length=1, max_length=255)
    page_number: int = Field(ge=1)
    chunk_id: str | None = Field(default=None, max_length=255)
    text: str | None = Field(default=None, max_length=8000)


class StudyItem(BaseModel):
    """One grounded multiple-choice item; it is also shown as a flashcard."""

    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)
    id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=1, max_length=1000)
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str = Field(default="", max_length=3000)
    source: StudySourceRef
    level: QuestionLevel | None = None

    @field_validator("options")
    @classmethod
    def options_have_text(cls, options: list[str]) -> list[str]:
        cleaned = [option.strip() for option in options]
        if any(not option or len(option) > 500 for option in cleaned):
            raise ValueError("Each option needs 1-500 characters")
        return cleaned


MAX_TIME_LIMIT_MINUTES = 180


class StudySetTiming(BaseModel):
    """Optional class group, exam time limit and due date of a set."""

    class_group_id: UUID | None = None
    time_limit_minutes: int | None = Field(default=None, ge=1, le=MAX_TIME_LIMIT_MINUTES)
    due_at: datetime | None = None

    opens_at: datetime | None = None
    attempt_limit: int | None = Field(default=None, ge=1, le=100)
    shuffle_questions: bool | None = None

    @field_validator("due_at", "opens_at")
    @classmethod
    def due_at_has_timezone(cls, value: datetime | None) -> datetime | None:
        if value is not None and value.tzinfo is None:
            raise ValueError("due_at needs a timezone offset")
        return value


class StudySetAssignment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    group_ids: list[UUID] = Field(min_length=1, max_length=50)


class StudySetCreate(StudySetTiming):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    subject_id: UUID
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    items: list[StudyItem] = Field(min_length=1, max_length=MAX_STUDY_ITEMS)
    published: bool = False


class StudySetDraftRequest(BaseModel):
    """Generate candidate items from a subject's shared documents, without a chat.

    Nothing is stored: the lecturer edits the draft and saves it as a study set."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    subject_id: UUID
    document_ids: list[UUID] = Field(default_factory=list, max_length=20)
    topic: str | None = Field(default=None, max_length=300)
    page_from: int | None = Field(default=None, ge=1)
    page_to: int | None = Field(default=None, ge=1)
    question_count: int = Field(default=10, ge=3, le=MAX_DRAFT_QUESTIONS)
    answer_language: AnswerLanguage = "vi"
    # "mixed" spreads questions over the three levels.
    level: QuestionLevel | Literal["mixed"] = "mixed"
    # Questions already in the set, so a new round asks about other facts.
    avoid_questions: list[Annotated[str, Field(max_length=1000)]] = Field(
        default_factory=list, max_length=MAX_STUDY_ITEMS
    )
    # Passages those questions cite; a new round reads other passages first.
    used_chunk_ids: list[Annotated[str, Field(max_length=255)]] = Field(
        default_factory=list, max_length=MAX_STUDY_ITEMS
    )

    @model_validator(mode="after")
    def page_range_needs_one_document(self) -> "StudySetDraftRequest":
        if self.page_from is None and self.page_to is None:
            return self
        if len(self.document_ids) != 1:
            raise ValueError("A page range needs exactly one selected document")
        if self.page_from and self.page_to and self.page_from > self.page_to:
            raise ValueError("page_from must not exceed page_to")
        return self


class StudySetDraftResponse(BaseModel):
    subject_id: UUID
    answer_language: AnswerLanguage
    topic: str | None = None
    items: list[QuizItemResponse]


class StudySetUpdate(StudySetTiming):
    """Partial edit: rename, describe, reorder or trim items, publish."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    items: list[StudyItem] | None = Field(
        default=None, min_length=1, max_length=MAX_STUDY_ITEMS
    )
    published: bool | None = None


class StudySetResponse(BaseModel):
    id: UUID
    subject_id: UUID
    subject_name: str
    subject_code: str
    title: str
    description: str | None
    published: bool
    item_count: int
    created_by: UUID | None
    created_by_name: str | None
    can_manage: bool
    created_at: datetime
    updated_at: datetime
    class_group_id: UUID | None = None
    class_group_name: str | None = None
    time_limit_minutes: int | None = None
    due_at: datetime | None = None
    opens_at: datetime | None = None
    attempt_limit: int | None = None
    shuffle_questions: bool = False
    deleted_at: datetime | None = None
    # Students who made at least one round; only managers of the subject see it.
    taker_count: int | None = None
    # The caller's own finished quiz rounds on the set; only in the list.
    my_attempt_count: int | None = None
    my_best_percent: int | None = None
    items: list[StudyItem] | None = None


# ---------- Practice attempts ----------
class StudyAnswer(BaseModel):
    """One answered item. ``chosen`` is None when time ran out first."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    study_set_id: UUID | None = None
    item_id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=1, max_length=1000)
    chosen: int | None = Field(default=None, ge=0, le=3)
    correct: bool


class StudyAttemptCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    study_set_id: UUID | None = None
    conversation_id: UUID | None = None
    # "review" is a round of due missed questions from several sets.
    mode: Literal["quiz", "flashcards", "review"] = "quiz"
    title: str = Field(min_length=1, max_length=200)
    correct_count: int = Field(ge=0)
    total_count: int = Field(ge=1, le=MAX_STUDY_ITEMS)
    review_items: list[StudyItem] = Field(default_factory=list, max_length=MAX_STUDY_ITEMS)
    answers: list[StudyAnswer] = Field(default_factory=list, max_length=MAX_STUDY_ITEMS)
    duration_seconds: int | None = Field(default=None, ge=0, le=MAX_TIME_LIMIT_MINUTES * 60 + 600)

    @model_validator(mode="after")
    def consistent(self) -> "StudyAttemptCreate":
        if self.correct_count > self.total_count:
            raise ValueError("correct_count cannot exceed total_count")
        if self.mode == "review":
            if not self.answers:
                raise ValueError("A review round lists its answers")
        elif self.study_set_id is None and self.conversation_id is None:
            raise ValueError("An attempt belongs to a study set or a conversation")
        return self


class StudyAttemptResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    study_set_id: UUID | None
    conversation_id: UUID | None
    subject_id: UUID | None
    mode: str
    title: str
    correct_count: int
    total_count: int
    review_count: int
    duration_seconds: int | None = None
    late: bool = False
    created_at: datetime


class ReviewEntry(BaseModel):
    """A missed question in the spaced review schedule.

    ``box`` counts correct answers in a row since the last miss: a missed
    question is due at once, then waits 1, 3 and 7 days, and four correct
    answers in a row mark it learnt."""

    item: StudyItem
    study_set_id: UUID | None
    box: int
    due_at: datetime


class StudyProgressResponse(BaseModel):
    """A learner's own progress: totals, recent rounds and items to revisit."""

    attempt_count: int
    average_percent: int | None
    best_percent: int | None
    recent: list[StudyAttemptResponse]
    # Missed questions due for review now (kept name for older clients).
    review_items: list[StudyItem]
    review_queue: list[ReviewEntry] = Field(default_factory=list)
    upcoming_count: int = 0
    next_review_at: datetime | None = None
    mastered_count: int = 0


# ---------- Results per question (lecturer) ----------
class ItemAnalysis(BaseModel):
    item_id: str
    position: int
    question: str
    options: list[str]
    correct_index: int
    level: QuestionLevel | None = None
    source: StudySourceRef
    answered: int
    correct: int
    correct_percent: int | None
    # How many picked A, B, C, D; the last slot counts unanswered (timed out).
    choices: list[int]


class StudySetAnalysis(BaseModel):
    """Anonymous results of one set: students only, no names."""

    study_set_id: UUID
    class_group_id: UUID | None
    attempt_count: int
    student_count: int
    average_percent: int | None
    late_count: int
    average_duration_seconds: int | None
    items: list[ItemAnalysis]


# ---------- Class groups ----------
class ClassGroupMemberResponse(BaseModel):
    id: UUID
    full_name: str
    email: str


class ClassGroupResponse(BaseModel):
    id: UUID
    subject_id: UUID
    name: str
    member_count: int
    study_set_count: int
    members: list[ClassGroupMemberResponse]
    created_at: datetime


class ClassGroupCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=100)


class ClassGroupMembersUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_ids: list[UUID] = Field(default_factory=list, max_length=500)


# ---------- Citation notebook ----------
class SavedCitationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    message_source_id: UUID
    note: str | None = Field(default=None, max_length=4000)


class SavedCitationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    note: str | None = Field(default=None, max_length=4000)


class SavedCitationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    message_id: UUID
    message_source_id: UUID
    conversation_id: UUID
    document_id: UUID
    document_name: str
    page_number: int
    chunk_id: str | None
    question: str
    excerpt: str
    note: str | None
    created_at: datetime
    updated_at: datetime


# ---------- Pinned questions ----------
class PinnedQuestionsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    questions: list[str] = Field(default_factory=list, max_length=8)

    @field_validator("questions")
    @classmethod
    def clean(cls, questions: list[str]) -> list[str]:
        cleaned: list[str] = []
        for question in questions:
            text = " ".join(question.split())
            if not text:
                continue
            if len(text) > 300:
                raise ValueError("A pinned question has at most 300 characters")
            if text.casefold() not in {kept.casefold() for kept in cleaned}:
                cleaned.append(text)
        return cleaned


class PinnedQuestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    subject_id: UUID
    text: str
    position: int


# ---------- Lecturer: teaching overview and class insights ----------
class TeachingSubjectSummary(BaseModel):
    subject_id: UUID
    subject_code: str
    subject_name: str
    is_assigned: bool
    restricted: bool
    student_count: int
    document_count: int
    ready_count: int
    processing_count: int
    failed_count: int
    question_count_7d: int
    study_set_count: int
    pinned_count: int


class CountPoint(BaseModel):
    day: date
    count: int


class CitedPage(BaseModel):
    document_id: UUID
    document_name: str
    page_number: int
    count: int


class KeywordCount(BaseModel):
    term: str
    count: int


class ClassQuestion(BaseModel):
    """A learner question without any author identity."""

    text: str
    asked_at: datetime


class SubjectInsightsResponse(BaseModel):
    subject_id: UUID
    subject_code: str
    subject_name: str
    days: int
    question_count: int
    learner_count: int
    answer_count: int
    sourced_answer_count: int
    helpful_count: int
    unhelpful_count: int
    daily_questions: list[CountPoint]
    top_pages: list[CitedPage]
    keywords: list[KeywordCount]
    recent_questions: list[ClassQuestion]
    unhelpful_questions: list[ClassQuestion]
    privacy_floor: int


# ---------- Admin: usage per subject ----------
class SubjectUsageRow(BaseModel):
    subject_id: UUID
    subject_code: str
    subject_name: str
    document_count: int
    failed_count: int
    conversation_count: int
    question_count: int
    answer_count: int
    sourced_answer_count: int
    helpful_count: int
    unhelpful_count: int
    study_set_count: int


# ---------- Admin: audit log ----------
class AuditEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    actor_id: UUID | None
    actor_name: str
    actor_role: str
    action: str
    target_type: str
    target_id: str | None
    summary: str
    created_at: datetime
