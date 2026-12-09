"""Bounded citation recovery uses fixed evidence and never calls a real model."""

from collections.abc import Iterator
from threading import Event

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.core.exceptions import LLMError
from app.evaluation.research_io import research_settings_from_snapshot
from app.rag.answer_policy import answer_policy_metadata
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER, RAGPromptBuilder
from app.rag.schemas import RAGAnswer, RetrievedChunk
from app.rag.service import RAGService
from app.rag.summary_service import DocumentSummaryService


def source() -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id="vpn-source",
        document_id="vpn-document",
        document_name="Mạng.pdf",
        page_number=7,
        chunk_index=2,
        text="VPN tạo đường truyền riêng và mã hóa dữ liệu khi kết nối mạng.",
        score=0.82,
        rank=1,
    )


class Retrieval:
    def __init__(self, chunks: list[RetrievedChunk] | None = None) -> None:
        self.chunks = [source()] if chunks is None else chunks
        self.calls = 0

    def retrieve(self, *args: object, **kwargs: object) -> list[RetrievedChunk]:
        self.calls += 1
        return self.chunks


class ScriptedProvider(LLMProvider):
    def __init__(self, answers: list[str | Exception]) -> None:
        self.answers = answers
        self.calls: list[tuple[str, str]] = []

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.calls.append((system_prompt, user_prompt))
        assert len(self.calls) <= len(self.answers), "Unexpected extra provider request"
        answer = self.answers[len(self.calls) - 1]
        if isinstance(answer, Exception):
            raise answer
        return answer


def configuration(attempts: int = 1) -> Settings:
    return Settings(_env_file=None, rag_require_citations=True).model_copy(
        update={"rag_citation_repair_attempts": attempts}
    )


def qa(
    provider: LLMProvider, *, attempts: int = 1, retriever: Retrieval | None = None
) -> RAGService:
    return RAGService(
        retriever or Retrieval(), provider, RAGPromptBuilder(), settings=configuration(attempts)
    )


def test_missing_qa_citations_regenerate_once_with_same_evidence() -> None:
    retriever = Retrieval()
    provider = ScriptedProvider(
        ["VPN mã hóa dữ liệu.", "VPN mã hóa dữ liệu. [Nguồn](source:vpn-source)"]
    )
    result = qa(provider, retriever=retriever).ask(
        "VPN bảo vệ dữ liệu thế nào?", document_ids=["vpn-document"]
    )
    assert result.answer == provider.answers[1]
    assert result.sources == [source()]
    assert retriever.calls == 1
    assert len(provider.calls) == 2
    assert provider.calls[0][1] == provider.calls[1][1]
    assert provider.calls[0][0] != provider.calls[1][0]
    assert "[Nguồn](source:vpn-source)" in provider.calls[1][0]
    assert str(provider.answers[0]) not in provider.calls[1][0]


def test_summary_missing_citations_regenerate_but_keep_document_coverage() -> None:
    provider = ScriptedProvider(
        ["VPN mã hóa dữ liệu.", "VPN mã hóa dữ liệu. [Nguồn](source:vpn-source)"]
    )
    service = DocumentSummaryService(Retrieval(), provider, configuration())
    result = service.summarize("Tóm tắt tài liệu", ["vpn-document"])
    assert len(provider.calls) == 2
    assert "1 tài liệu" in result.answer
    assert result.answer.endswith(str(provider.answers[1]))
    assert result.sources[0].page_number == 7


def test_still_missing_citations_after_repair_is_rejected_after_two_calls() -> None:
    provider = ScriptedProvider(["Không trích dẫn.", "Vẫn thiếu trích dẫn."])
    with pytest.raises(LLMError, match="omitted"):
        qa(provider).ask("VPN?")
    assert len(provider.calls) == 2


def test_disabled_repair_keeps_single_attempt_legacy_behavior() -> None:
    provider = ScriptedProvider(["Không trích dẫn."])
    with pytest.raises(LLMError, match="omitted"):
        qa(provider, attempts=0).ask("VPN?")
    assert len(provider.calls) == 1


@pytest.mark.parametrize(
    "answer", ["VPN [Nguồn](source:outside-document).", "VPN [Nguồn](source:vpn-source%GG)."]
)
def test_invalid_source_errors_do_not_trigger_a_repair(answer: str) -> None:
    provider = ScriptedProvider([answer])
    with pytest.raises(LLMError):
        qa(provider).ask("VPN?")
    assert len(provider.calls) == 1


def test_repaired_answer_with_invented_source_is_still_rejected() -> None:
    provider = ScriptedProvider(["VPN không có nguồn.", "VPN [Nguồn](source:invented)."])
    with pytest.raises(LLMError, match="outside"):
        qa(provider).ask("VPN?")
    assert len(provider.calls) == 2


def test_provider_failure_never_triggers_a_citation_repair() -> None:
    provider = ScriptedProvider([LLMError("Provider unavailable")])
    with pytest.raises(LLMError, match="unavailable"):
        qa(provider).ask("VPN?")
    assert len(provider.calls) == 1


def test_repair_provider_failure_does_not_replay_again() -> None:
    provider = ScriptedProvider(["VPN không có nguồn.", LLMError("Provider quota")])
    with pytest.raises(LLMError, match="quota"):
        qa(provider).ask("VPN?")
    assert len(provider.calls) == 2


def test_exact_qa_refusal_is_not_repaired_or_given_sources() -> None:
    provider = ScriptedProvider([INSUFFICIENT_CONTEXT_ANSWER])
    result = qa(provider).ask("Kiến thức không có trong tài liệu?")
    assert result.answer == INSUFFICIENT_CONTEXT_ANSWER and result.sources == []
    assert len(provider.calls) == 1


@pytest.mark.parametrize(
    "variant",
    [
        "Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này",
        "**Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.**",
        "Xin lỗi, không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.",
    ],
)
def test_near_canonical_qa_refusal_normalizes_cleanly_without_repair(variant: str) -> None:
    provider = ScriptedProvider([variant])
    result = qa(provider).ask("Câu hỏi ngoài phạm vi giáo trình?")
    assert result.answer == INSUFFICIENT_CONTEXT_ANSWER and result.sources == []
    assert len(provider.calls) == 1


def test_empty_context_never_calls_model_or_citation_repair() -> None:
    provider = ScriptedProvider([])
    result = qa(provider, retriever=Retrieval([])).ask("VPN?")
    assert result.sources == [] and provider.calls == []


class NativeScriptedProvider(ScriptedProvider):
    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        yield super().generate(system_prompt, user_prompt)


def test_streamed_repair_is_validated_without_concatenating_attempts() -> None:
    provider = NativeScriptedProvider(
        ["VPN lần đầu thiếu nguồn.", "VPN sửa có nguồn. [Nguồn](source:vpn-source)"]
    )
    output = list(qa(provider).stream("VPN?"))
    assert [item for item in output if isinstance(item, str)] == [provider.answers[0]]
    assert isinstance(output[-1], RAGAnswer)
    assert output[-1].answer == provider.answers[1]
    assert len(provider.calls) == 2


def test_stream_with_failed_repair_never_returns_a_final_answer() -> None:
    provider = NativeScriptedProvider(["VPN lần đầu thiếu nguồn.", "VPN lần hai vẫn thiếu nguồn."])
    output: list[str | RAGAnswer] = []
    with pytest.raises(LLMError, match="omitted"):
        output.extend(qa(provider).stream("VPN?"))
    assert output == [provider.answers[0]]
    assert len(provider.calls) == 2


def test_cancellation_after_first_generation_prevents_a_new_request() -> None:
    stop = Event()

    class CancellingProvider(NativeScriptedProvider):
        def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
            yield from super().stream(system_prompt, user_prompt)
            stop.set()

    provider = CancellingProvider(["Thiếu trích dẫn."])
    assert all(
        not isinstance(item, RAGAnswer) for item in qa(provider).stream("VPN?", cancelled=stop)
    )
    assert len(provider.calls) == 1


@pytest.mark.parametrize("attempts", [-1, 2])
def test_repair_setting_allows_only_zero_or_one(attempts: int) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, rag_citation_repair_attempts=attempts)


def test_repair_setting_accepts_integer_values_from_dotenv(tmp_path) -> None:
    dotenv = tmp_path / ".env"
    dotenv.write_text("RAG_CITATION_REPAIR_ATTEMPTS=1\n", encoding="utf-8")
    assert Settings(_env_file=dotenv).rag_citation_repair_attempts == 1


def test_new_policy_records_repair_but_frozen_legacy_jobs_disable_it() -> None:
    settings = configuration()
    policy = answer_policy_metadata(settings)
    assert policy["version"] == "scoped-summary-and-context-v4"
    assert policy["citation_repair_attempts"] == 1
    assert research_settings_from_snapshot(settings, {}).rag_citation_repair_attempts == 0
    assert (
        research_settings_from_snapshot(
            settings, {"answer_policy": policy}
        ).rag_citation_repair_attempts
        == 1
    )
