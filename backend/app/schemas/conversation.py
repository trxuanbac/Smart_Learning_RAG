"""Conversation scopes and persisted chat responses with authoritative sources."""

from datetime import datetime
from uuid import UUID
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator
from app.core.enums import ConversationScope, MessageRole
from app.rag.language import AnswerLanguage


class ConversationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(default="Cuộc trò chuyện mới", min_length=1, max_length=200)
    scope: ConversationScope
    subject_id: UUID | None = None
    document_id: UUID | None = None
    selected_document_ids: list[UUID] | None = Field(default=None, max_length=50)

    @model_validator(mode="after")
    def validate_scope(self) -> "ConversationCreate":
        if self.scope == ConversationScope.SUBJECT:
            if self.subject_id is None or self.document_id is not None:
                raise ValueError("SUBJECT requires subject_id and no document_id")
            if self.selected_document_ids is not None:
                if len(self.selected_document_ids) == 0:
                    raise ValueError(
                        "selected_document_ids must contain at least one document or be null"
                    )
                self.selected_document_ids = list(dict.fromkeys(self.selected_document_ids))
        else:
            if self.document_id is None:
                raise ValueError("Document conversation requires document_id")
            if self.selected_document_ids is not None:
                raise ValueError(
                    "selected_document_ids is only supported for SUBJECT conversations"
                )
        return self


class ConversationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    selected_document_ids: list[UUID] | None = Field(default=None, max_length=50)

    @model_validator(mode="after")
    def validate_patch(self) -> "ConversationUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided")
        if "title" in self.model_fields_set and self.title is None:
            raise ValueError("title must not be null")
        if (
            "selected_document_ids" in self.model_fields_set
            and self.selected_document_ids is not None
        ):
            if len(self.selected_document_ids) == 0:
                raise ValueError(
                    "selected_document_ids must contain at least one document or be null"
                )
            self.selected_document_ids = list(dict.fromkeys(self.selected_document_ids))
        return self


class ConversationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    user_id: UUID
    title: str
    scope: ConversationScope
    subject_id: UUID | None
    document_id: UUID | None
    selected_document_ids: list[UUID] | None = None
    created_at: datetime
    updated_at: datetime


class MessageSourceResponse(BaseModel):
    id: UUID
    document_id: UUID
    document_chunk_id: UUID | None
    document_name: str
    chunk_id: str | None
    page_number: int
    score: float
    rank: int
    text: str | None = None

    @computed_field
    @property
    def location_type(self) -> Literal["PAGE", "SEGMENT"]:
        """Disambiguate the retained locator field for original Word sources."""
        from app.rag.source_locations import is_word_document

        return "SEGMENT" if is_word_document(self.document_name) else "PAGE"


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    conversation_id: UUID
    role: MessageRole
    content: str
    created_at: datetime
    sources: list[MessageSourceResponse] = Field(default_factory=list)
    feedback_rating: Literal["HELPFUL", "UNHELPFUL"] | None = None
    feedback_reason: (
        Literal["INCORRECT", "MISSING_CONTEXT", "WRONG_SOURCES", "UNCLEAR", "OTHER"] | None
    ) = None
    feedback_note: str | None = None
    feedback_updated_at: datetime | None = None

    @computed_field
    @property
    def evidence_status(self) -> Literal["CITED", "RETRIEVED_ONLY", "NO_SOURCES"]:
        """Describe source attribution, never semantic correctness or confidence."""
        if not self.sources:
            return "NO_SOURCES"
        from app.core.exceptions import LLMError
        from app.rag.context_selection import _citation_ids

        try:
            cited = _citation_ids(self.content)
        except LLMError:
            return "RETRIEVED_ONLY"
        known = {source.chunk_id for source in self.sources if source.chunk_id}
        explicit = (
            bool(cited)
            and cited == known
            and all(source.chunk_id in cited for source in self.sources)
        )
        return "CITED" if explicit else "RETRIEVED_ONLY"


class ConversationDetail(ConversationResponse):
    messages: list[MessageResponse] = Field(default_factory=list)


class MessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    content: str = Field(min_length=1, max_length=10000)
    answer_language: AnswerLanguage = "vi"


class MessageFeedbackUpdate(BaseModel):
    """An owner's subjective answer opinion, separate from research scoring."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    rating: Literal["HELPFUL", "UNHELPFUL"]
    reason: Literal["INCORRECT", "MISSING_CONTEXT", "WRONG_SOURCES", "UNCLEAR", "OTHER"] | None = (
        None
    )
    note: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_details(self) -> "MessageFeedbackUpdate":
        self.note = self.note or None
        if self.rating == "HELPFUL" and (self.reason is not None or self.note is not None):
            raise ValueError("Details are only accepted for UNHELPFUL feedback")
        return self


class ChatResponse(BaseModel):
    user_message: MessageResponse
    assistant_message: MessageResponse
