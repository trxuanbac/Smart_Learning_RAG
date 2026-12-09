"""Controlled clocks test latency accounting, never produce research measurements."""

import csv
from pathlib import Path

import pytest

from app.core.config import Settings
from app.core.exceptions import LLMError
from app.evaluation.experiment_runner import ExperimentConfig
from app.evaluation.generation_evaluator import evaluate_answers
from app.evaluation.performance import _MeasuredLLMProvider
from app.evaluation.schemas import EvaluationQuestion
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.schemas import RetrievedChunk
from app.rag.service import RAGService


class ControlledClock:
    """Advance only while the local external-provider substitute does work."""

    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


class TimedAnswers(LLMProvider):
    def __init__(self, clock: ControlledClock, answers: list[str | Exception]) -> None:
        self.clock = clock
        self.answers = iter(zip([0.125, 0.375, 0.25], answers, strict=False))

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        duration, answer = next(self.answers)
        self.clock.now += duration
        if isinstance(answer, Exception):
            raise answer
        return answer


class EvidenceRetriever:
    def retrieve(self, *args: object, **kwargs: object) -> list[RetrievedChunk]:
        return [
            RetrievedChunk(
                chunk_id="latency-source", document_id="latency-document",
                document_name="Latency.pdf", page_number=1, chunk_index=0,
                text="VPN mã hóa dữ liệu khi kết nối mạng riêng.", score=0.9, rank=1,
            )
        ]


def configuration() -> Settings:
    return Settings(_env_file=None, rag_require_citations=True, rag_citation_repair_attempts=1)


def test_generation_counts_both_repair_requests_and_resets_the_next_question(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = ControlledClock()
    monkeypatch.setattr("app.evaluation.performance.perf_counter", clock)
    monkeypatch.setattr("app.evaluation.generation_evaluator.perf_counter", clock)
    provider = TimedAnswers(clock, [
        "VPN mã hóa dữ liệu.",
        "VPN mã hóa dữ liệu. [Nguồn](source:latency-source)",
        "VPN bảo vệ kết nối. [Nguồn](source:latency-source)",
    ])
    questions = [
        EvaluationQuestion(
            question_id=identifier, question="VPN bảo vệ dữ liệu thế nào?",
            reference_answer="VPN mã hóa dữ liệu.", question_type="FACTUAL",
            expected_document_id="latency-document", expected_document_name="Latency.pdf",
            expected_page_number=1,
        )
        for identifier in ("first", "second")
    ]
    rows = evaluate_answers(
        questions, EvidenceRetriever(), provider, configuration(),
        ExperimentConfig(experiment_id="fixture", chunk_size=500, chunk_overlap=100, top_k=5),
        tmp_path, {},
    )
    assert [row["llm_latency_ms"] for row in rows] == [500.0, 250.0]
    assert [row["latency_ms"] for row in rows] == [500.0, 250.0]
    with (tmp_path / "generation_results.csv").open(encoding="utf-8", newline="") as stream:
        exported = list(csv.DictReader(stream))
    assert [float(row["llm_latency_ms"]) for row in exported] == [500.0, 250.0]


def test_failed_repair_request_is_timed_without_hiding_the_provider_failure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clock = ControlledClock()
    monkeypatch.setattr("app.evaluation.performance.perf_counter", clock)
    failure = LLMError("Controlled external provider failure")
    measured = _MeasuredLLMProvider(TimedAnswers(clock, ["Thiếu trích dẫn.", failure]))
    rag = RAGService(EvidenceRetriever(), measured, RAGPromptBuilder(), settings=configuration())
    with pytest.raises(LLMError) as caught:
        rag.ask("VPN bảo vệ dữ liệu thế nào?")
    assert caught.value is failure
    assert measured.latency_ms == 500.0
