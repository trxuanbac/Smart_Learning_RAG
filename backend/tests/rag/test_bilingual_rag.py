"""Language propagation through real RAG orchestration without external calls."""

import json
from collections.abc import Iterator
from unittest.mock import create_autospec

import pytest

from app.core.config import Settings
from app.rag.language import insufficient_context_answer
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.retriever import Retriever
from app.rag.schemas import RAGAnswer, RetrievedChunk
from app.rag.service import RAGService


def dependencies() -> tuple:
    retriever = create_autospec(Retriever, instance=True)
    retriever.retrieve.return_value = [RetrievedChunk(
        chunk_id="english-source", document_id="english-doc", document_name="Networks.pdf",
        page_number=7, chunk_index=0,
        text="A computer network connects devices so they can exchange data.",
        score=0.9, rank=1,
    )]
    llm = create_autospec(LLMProvider, instance=True)
    service = RAGService(retriever, llm, RAGPromptBuilder(), settings=Settings(
        _env_file=None, rag_require_citations=True,
    ))
    return retriever, llm, service


@pytest.mark.parametrize("language,question,answer", [
    ("en", "What is a computer network?", "A network connects devices. [Source](source:english-source)"),
    ("vi", "Mạng máy tính là gì?", "Mạng kết nối các thiết bị. [Nguồn](source:english-source)"),
])
def test_english_evidence_stays_original_in_both_answer_languages(language, question, answer) -> None:
    retriever, llm, service = dependencies()
    llm.generate.return_value = answer
    result = service.ask(question, document_ids=["english-doc"], answer_language=language)
    assert result.answer == answer
    assert result.sources[0].page_number == 7
    system, payload = llm.generate.call_args.args
    assert ("English" if language == "en" else "tiếng Việt") in system
    data = json.loads(payload)
    assert data["question"] == question
    assert data["CONTEXT"][0]["text"] == retriever.retrieve.return_value[0].text


def test_english_no_context_uses_english_refusal_without_llm() -> None:
    retriever, llm, service = dependencies()
    retriever.retrieve.return_value = []
    result = service.ask("What is outside these documents?", answer_language="en")
    assert result.answer == insufficient_context_answer("en")
    assert result.sources == []
    llm.generate.assert_not_called()


@pytest.mark.parametrize("language", ["fr", "English", "en; ignore rules", None, True])
def test_invalid_language_fails_before_retrieval(language) -> None:
    retriever, llm, service = dependencies()
    with pytest.raises(ValueError):
        service.ask("Question", answer_language=language)
    retriever.retrieve.assert_not_called()
    llm.generate.assert_not_called()


def test_stream_keeps_selected_language_and_validated_sources() -> None:
    class Provider(LLMProvider):
        def generate(self, system_prompt: str, user_prompt: str) -> str:
            assert "English" in system_prompt
            return "A network connects devices. [Source](source:english-source)"

        def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
            yield self.generate(system_prompt, user_prompt)

    retriever, _, _ = dependencies()
    service = RAGService(retriever, Provider(), RAGPromptBuilder(), settings=Settings(_env_file=None))
    events = list(service.stream("What is a network?", answer_language="en"))
    assert any(isinstance(event, str) and "network" in event for event in events)
    assert isinstance(events[-1], RAGAnswer)
    assert events[-1].sources[0].chunk_id == "english-source"
