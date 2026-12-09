"""Grounded active-learning quiz and flashcard schemas."""

from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field
from app.rag.language import AnswerLanguage
from app.schemas.conversation import MessageSourceResponse


class QuizGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    question_count: int = Field(default=5, ge=3, le=8)
    answer_language: AnswerLanguage = "vi"
    topic: str | None = Field(default=None, max_length=300)


class QuizItemResponse(BaseModel):
    id: str
    question: str
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str
    source: MessageSourceResponse


class QuizGenerateResponse(BaseModel):
    conversation_id: UUID
    answer_language: AnswerLanguage
    topic: str | None = None
    items: list[QuizItemResponse]
