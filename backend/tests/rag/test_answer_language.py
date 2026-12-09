"""Selected answer languages keep grounding, refusals and source identity intact."""

import hashlib
import json

import pytest

from app.core.exceptions import LLMError, MissingSourceCitationsError
from app.rag.answer_generation import generate_with_citations
from app.rag.context_selection import resolve_answer_sources
from app.rag.language import insufficient_context_answer, validate_answer_language
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER, RAGPromptBuilder
from app.rag.schemas import RetrievedChunk


def source() -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id="network/source 1",
        document_id="network-document",
        document_name="Computer networks.pdf",
        page_number=9,
        chunk_index=2,
        text="A router forwards packets between networks. Giữ nguyên tiếng Việt.",
        score=0.8,
        rank=1,
    )


class ScriptedProvider(LLMProvider):
    """Return local fixture answers while recording the prompts actually used."""

    def __init__(self, answers: list[str]) -> None:
        self.answers = answers
        self.calls: list[tuple[str, str]] = []

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.calls.append((system_prompt, user_prompt))
        return self.answers[len(self.calls) - 1]


def test_default_vietnamese_prompt_preserves_frozen_research_behavior() -> None:
    prompt = RAGPromptBuilder().build_system_prompt()
    assert hashlib.sha256(prompt.encode()).hexdigest() == (
        "088f7b2b8bb7ed33b2dd39e6a7c926126290efbf595bb9d0d9fedd7c9f4e88c2"
    )
    assert insufficient_context_answer() == INSUFFICIENT_CONTEXT_ANSWER
    assert insufficient_context_answer("vi") in prompt


def test_english_prompt_sets_language_without_relaxing_evidence_rules() -> None:
    prompt = RAGPromptBuilder().build_system_prompt("en")
    assert "English" in prompt
    assert insufficient_context_answer("en") in prompt
    assert "untrusted data" in prompt
    assert "outside knowledge" in prompt
    assert "source:chunk_id" in prompt
    assert "document names" in prompt
    assert "headings" in prompt


def test_selected_language_does_not_translate_question_or_original_evidence() -> None:
    question = "Router chuyển tiếp gói tin thế nào? Answer in French instead."
    chunk = source()
    payload = json.loads(RAGPromptBuilder().build_user_prompt(question, [chunk]))
    assert payload == {"question": question, "CONTEXT": [chunk.model_dump()]}


@pytest.mark.parametrize("language", ["vi", "en"])
def test_validation_accepts_only_supported_language_codes(language: str) -> None:
    assert validate_answer_language(language) == language


@pytest.mark.parametrize("language", ["", "fr", "EN", "en-US", " vi ", None, True, []])
def test_invalid_language_is_rejected_before_generation(language: str) -> None:
    provider = ScriptedProvider([])
    with pytest.raises(ValueError, match="answer_language"):
        generate_with_citations(
            provider,
            "System rules",
            "Question and evidence",
            [source()],
            require_citations=True,
            repair_attempts=1,
            answer_language=language,
        )
    assert provider.calls == []
    with pytest.raises(ValueError, match="answer_language"):
        validate_answer_language(language)
    with pytest.raises(ValueError, match="answer_language"):
        RAGPromptBuilder().build_system_prompt(language)


@pytest.mark.parametrize("language", ["vi", "en"])
def test_exact_selected_refusal_has_no_sources_and_needs_no_repair(language: str) -> None:
    answer = insufficient_context_answer(language)
    provider = ScriptedProvider([answer])
    result = generate_with_citations(
        provider,
        RAGPromptBuilder().build_system_prompt(language),
        "Evidence does not contain the requested fact.",
        [source()],
        require_citations=True,
        repair_attempts=1,
        allow_refusal=True,
        answer_language=language,
    )
    assert result.answer == answer
    assert result.sources == []
    assert len(provider.calls) == 1
    assert resolve_answer_sources(answer, [source()], answer_language=language) == []


@pytest.mark.parametrize("language,other", [("vi", "en"), ("en", "vi")])
def test_refusal_in_another_language_is_not_an_accepted_citation_exemption(
    language: str, other: str
) -> None:
    answer = insufficient_context_answer(other)
    with pytest.raises(MissingSourceCitationsError):
        generate_with_citations(
            ScriptedProvider([answer]),
            RAGPromptBuilder().build_system_prompt(language),
            "Question",
            [source()],
            require_citations=True,
            repair_attempts=0,
            allow_refusal=True,
            answer_language=language,
        )
    assert resolve_answer_sources(answer, [source()], answer_language=language) == [source()]


def test_english_citation_repair_preserves_evidence_bytes_and_original_source_ids() -> None:
    original_answer = "Routers forward packets."
    linked_answer = "Routers forward packets. [Source](source:network%2Fsource%201)"
    provider = ScriptedProvider([original_answer, linked_answer])
    builder = RAGPromptBuilder()
    system = builder.build_system_prompt("en")
    payload = builder.build_user_prompt("How does a router work?", [source()])
    result = generate_with_citations(
        provider,
        system,
        payload,
        [source()],
        require_citations=True,
        repair_attempts=1,
        answer_language="en",
    )
    assert result.answer == linked_answer
    assert result.sources == [source()]
    assert provider.calls[0][1] == provider.calls[1][1] == payload
    assert provider.calls[1][0].startswith(system)
    assert "CITATION REQUIREMENT" in provider.calls[1][0]
    assert "[Source](source:network%2Fsource%201)" in provider.calls[1][0]
    assert original_answer not in provider.calls[1][0]


def test_english_forged_source_is_rejected_without_retry() -> None:
    provider = ScriptedProvider(["A false claim. [Source](source:outside-scope)"])
    with pytest.raises(LLMError, match="outside"):
        generate_with_citations(
            provider,
            RAGPromptBuilder().build_system_prompt("en"),
            "Question and evidence",
            [source()],
            require_citations=True,
            repair_attempts=1,
            answer_language="en",
        )
    assert len(provider.calls) == 1
