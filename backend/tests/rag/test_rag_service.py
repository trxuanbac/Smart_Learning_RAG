"""RAG orchestration tests do not call an external model."""

from unittest.mock import create_autospec
import pytest
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder, INSUFFICIENT_CONTEXT_ANSWER
from app.rag.retriever import Retriever
from app.rag.schemas import RetrievedChunk
from app.rag.service import RAGService
from app.core.config import Settings


def dependencies() -> tuple:
    retriever = create_autospec(Retriever, instance=True)
    llm = create_autospec(LLMProvider, instance=True)
    return (
        retriever,
        llm,
        RAGService(retriever, llm, RAGPromptBuilder(), settings=Settings(_env_file=None)),
    )


def test_empty_retrieval_does_not_generate() -> None:
    retriever, llm, service = dependencies()
    retriever.retrieve.return_value = []
    result = service.ask("Ngoài phạm vi?")
    assert result.answer == INSUFFICIENT_CONTEXT_ANSWER
    assert result.sources == []
    llm.generate.assert_not_called()


def test_answer_keeps_backend_sources_and_forwards_filters() -> None:
    retriever, llm, service = dependencies()
    chunk = RetrievedChunk(
        chunk_id="c1",
        document_id="d1",
        document_name="Thật.pdf",
        page_number=3,
        chunk_index=0,
        text="Kiến thức.",
        score=0.9,
        rank=1,
    )
    retriever.retrieve.return_value = [chunk]
    llm.generate.return_value = "Nội dung trả lời."
    result = service.ask("Câu hỏi?", top_k=3, document_ids=["d1"], score_threshold=0.5)
    retriever.retrieve.assert_called_once_with(
        "Câu hỏi?", top_k=9, document_ids=["d1"], score_threshold=0.5
    )
    assert result.answer == "Nội dung trả lời."
    assert result.sources == [chunk]
    assert "Kiến thức." in llm.generate.call_args.args[1]


@pytest.mark.parametrize("question", ["", " \n "])
def test_blank_question_never_reaches_dependencies(question: str) -> None:
    retriever, llm, service = dependencies()
    with pytest.raises(ValueError):
        service.ask(question)
    retriever.retrieve.assert_not_called()
    llm.generate.assert_not_called()


def test_provider_error_propagates() -> None:
    retriever, llm, service = dependencies()
    retriever.retrieve.side_effect = RuntimeError("unavailable")
    with pytest.raises(RuntimeError):
        service.ask("Question")
    llm.generate.assert_not_called()


def test_context_budget_limits_prompt_and_returned_evidence() -> None:
    from app.core.config import Settings
    import json

    retriever = create_autospec(Retriever, instance=True)
    llm = create_autospec(LLMProvider, instance=True)
    llm.generate.return_value = "Grounded answer"
    chunks = [
        RetrievedChunk(
            chunk_id=f"c{i}",
            document_id="d",
            document_name="AI.pdf",
            page_number=1,
            chunk_index=i,
            text=text,
            score=0.9,
            rank=i + 1,
        )
        for i, text in enumerate(("abcdefghij", "klmnopqrst", "uvwxyzABCD"))
    ]
    retriever.retrieve.return_value = chunks
    service = RAGService(
        retriever,
        llm,
        RAGPromptBuilder(),
        settings=Settings(_env_file=None, rag_max_context_characters=15),
    )
    result = service.ask("Question")
    context = json.loads(llm.generate.call_args.args[1])["CONTEXT"]
    assert [item["text"] for item in context] == ["abcdefghij", "klmno"]
    assert [item.text for item in result.sources] == ["abcdefghij", "klmno"]
    assert chunks[1].text == "klmnopqrst"


@pytest.mark.parametrize("question,top_k", [("x" * 10001, 5), ("Question", 21)])
def test_oversized_requests_never_call_providers(question: str, top_k: int) -> None:
    retriever, llm, service = dependencies()
    with pytest.raises(ValueError):
        service.ask(question, top_k=top_k)
    retriever.retrieve.assert_not_called()
    llm.generate.assert_not_called()
