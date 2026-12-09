"""Evidence attribution must not imply that retrieved context was cited."""

from datetime import datetime, timezone
from uuid import uuid4

import pytest

from app.core.config import Settings
from app.core.exceptions import LLMError
from app.rag.context_selection import select_qa_context
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER, RAGPromptBuilder
from app.rag.schemas import RetrievedChunk
from app.rag.service import RAGService
from app.schemas.conversation import MessageResponse, MessageSourceResponse


def source(chunk_id: str, score: float, rank: int) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        document_id="doc",
        document_name="AI.pdf",
        page_number=rank,
        chunk_index=rank - 1,
        text=f"The complete academic evidence for source {chunk_id}.",
        score=score,
        rank=rank,
    )


def test_hybrid_context_keeps_fused_candidate_priority_instead_of_sorting_cosine() -> None:
    chunks = [source("exact-term", 0.6, 1), source("generic", 0.95, 2)]
    result = select_qa_context("technical term", chunks, 1, preserve_candidate_order=True)
    assert [item.chunk_id for item in result] == ["exact-term"]
    assert result[0].score == 0.6


@pytest.mark.parametrize(
    ("answer", "expected"),
    [
        ("An answer without an explicit link.", "RETRIEVED_ONLY"),
        ("An answer [source](source:known).", "CITED"),
        ("An answer `[source](source:known)`.", "RETRIEVED_ONLY"),
        ("![image](source:known)", "RETRIEVED_ONLY"),
        ("An answer [source](source:invented).", "RETRIEVED_ONLY"),
        ("An answer [source][s].\n\n[s]: source:known", "CITED"),
    ],
)
def test_message_evidence_status_uses_actual_commonmark_sources(answer: str, expected: str) -> None:
    message = MessageResponse(
        id=uuid4(),
        conversation_id=uuid4(),
        role="ASSISTANT",
        content=answer,
        created_at=datetime.now(timezone.utc),
        sources=[
            MessageSourceResponse(
                id=uuid4(),
                document_id=uuid4(),
                document_chunk_id=None,
                document_name="AI.pdf",
                chunk_id="known",
                page_number=1,
                score=0.8,
                rank=1,
            )
        ],
    )
    assert message.model_dump()["evidence_status"] == expected


def test_strict_qa_does_not_return_uncited_answer_as_verified() -> None:
    class Retrieval:
        def retrieve(self, *args, **kwargs):
            return [source("known", 0.8, 1)]

    class Provider:
        def generate(self, *args):
            return "No explicit evidence citation."

    service = RAGService(
        Retrieval(),
        Provider(),
        RAGPromptBuilder(),
        settings=Settings(_env_file=None, rag_require_citations=True),
    )
    with pytest.raises(LLMError, match="omitted"):
        service.ask("What is AI?")


def test_strict_qa_accepts_exact_refusal_without_fabricating_sources() -> None:
    class Retrieval:
        def retrieve(self, *args, **kwargs):
            return [source("known", 0.8, 1)]

    class Provider:
        def generate(self, *args):
            return INSUFFICIENT_CONTEXT_ANSWER

    service = RAGService(
        Retrieval(),
        Provider(),
        RAGPromptBuilder(),
        settings=Settings(_env_file=None, rag_require_citations=True),
    )
    assert service.ask("Unknown information?").sources == []
