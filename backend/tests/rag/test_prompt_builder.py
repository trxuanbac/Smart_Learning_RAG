"""Prompts preserve context while leaving citation metadata under backend control."""

import json
from app.rag.prompt_builder import RAGPromptBuilder, INSUFFICIENT_CONTEXT_ANSWER
from app.rag.schemas import RetrievedChunk


def test_system_requires_grounded_vietnamese_answers() -> None:
    system = RAGPromptBuilder().build_system_prompt()
    assert INSUFFICIENT_CONTEXT_ANSWER in system
    assert "CONTEXT" in system
    assert "tiếng Việt" in system
    assert "không" in system.lower()


def test_user_prompt_preserves_question_and_source_metadata() -> None:
    chunk = RetrievedChunk(
        chunk_id="c1",
        document_id="d1",
        document_name="Giáo trình.pdf",
        page_number=7,
        chunk_index=0,
        text="Hàm f(x) = 2x.\nKhông xóa dấu!",
        score=0.8,
        rank=1,
    )
    prompt = RAGPromptBuilder().build_user_prompt("Hàm số là gì?", [chunk])
    payload = json.loads(prompt)
    assert payload["question"] == "Hàm số là gì?"
    assert payload["CONTEXT"][0]["text"] == chunk.text
    assert payload["CONTEXT"][0]["page_number"] == 7
    assert payload["CONTEXT"][0]["document_id"] == "d1"


def test_empty_context_stays_empty() -> None:
    assert (
        json.loads(RAGPromptBuilder().build_user_prompt("Câu hỏi", []))["CONTEXT"] == []
    )
