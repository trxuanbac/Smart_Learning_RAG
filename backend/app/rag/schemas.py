"""Shared Pydantic domain models for document processing and retrieval."""

from pydantic import BaseModel, Field, field_validator


class DocumentPage(BaseModel):
    """A document page with nonblank text and a one-based page number."""

    document_id: str
    document_name: str
    page_number: int = Field(ge=1)
    text: str = Field(min_length=1)

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        """Reject whitespace-only text while preserving valid content verbatim."""
        if not value.strip():
            raise ValueError("text must contain non-whitespace characters")
        return value


class DocumentChunk(DocumentPage):
    """A text chunk retaining its source page and a zero-based chunk index."""

    chunk_id: str
    chunk_index: int = Field(ge=0)


class RetrievedChunk(DocumentChunk):
    """A retrieved chunk enriched with a provider score and one-based rank."""

    score: float
    rank: int = Field(ge=1)


class IndexingResult(BaseModel):
    """Summary returned after chunks are stored successfully.

    page_count counts pages containing cleaned text, excluding blank PDF pages.
    """

    document_id: str
    document_name: str
    page_count: int = Field(ge=0)
    chunk_count: int = Field(ge=0)
    embedding_dimension: int = Field(gt=0)


class RAGAnswer(BaseModel):
    """Generated answer and trusted sources supplied by the retrieval pipeline."""

    answer: str
    sources: list[RetrievedChunk]
