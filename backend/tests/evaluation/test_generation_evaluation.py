"""Generation research plumbing uses the real RAGService; language calls are test doubles."""

import csv
import json
from pathlib import Path
import pytest
from app.core.config import Settings
from app.evaluation.experiment_runner import ExperimentConfig
from app.evaluation.schemas import EvaluationQuestion
from app.evaluation.generation_evaluator import evaluate_answers, evaluate_citations
from app.rag.schemas import RetrievedChunk
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER


def question(kind="FACTUAL"):
    return EvaluationQuestion(
        question_id="fixture",
        question="Question?",
        reference_answer="Reference",
        question_type=kind,
        **(
            {}
            if kind == "OUT_OF_SCOPE"
            else dict(
                expected_document_id="doc",
                expected_document_name="Fixture.pdf",
                expected_page_number=2,
            )
        ),
    )


def source(page=2, identifier="doc"):
    return RetrievedChunk(
        chunk_id="c",
        document_id=identifier,
        document_name="Fixture.pdf",
        page_number=page,
        chunk_index=0,
        text="Actual fixture evidence",
        score=0.8,
        rank=1,
    )


class FixtureRetriever:
    def __init__(self, sources):
        self.sources = sources

    def retrieve(self, question, top_k=5, document_ids=None, score_threshold=None):
        return self.sources


class FixtureLLM(LLMProvider):
    def __init__(self, answer="Fixture answer"):
        self.answer = answer

    def generate(self, system_prompt, user_prompt):
        assert json.loads(user_prompt)["CONTEXT"][0]["text"] == "Actual fixture evidence"
        return self.answer


def test_generation_exports_real_answer_sources_and_blank_manual_scores(tmp_path: Path) -> None:
    config = ExperimentConfig(experiment_id="chosen", chunk_size=500, chunk_overlap=100, top_k=5)
    rows = evaluate_answers(
        [question()],
        FixtureRetriever([source()]),
        FixtureLLM(),
        Settings(_env_file=None),
        config,
        tmp_path,
        {"dataset_sha256": "test-only"},
    )
    assert rows[0]["system_answer"] == "Fixture answer"
    assert json.loads(rows[0]["retrieved_documents"]) == ["doc"]
    assert json.loads(rows[0]["retrieved_pages"]) == [{"document_id": "doc", "page_number": 2}]
    assert rows[0]["llm_latency_ms"] >= 0 and rows[0]["latency_ms"] >= rows[0]["llm_latency_ms"]
    scoring = list(csv.DictReader((tmp_path / "answer_evaluation.csv").open()))
    assert (
        scoring[0]["correctness_score"]
        == scoring[0]["faithfulness_score"]
        == scoring[0]["citation_score"]
        == ""
    )
    assert not (tmp_path / "out_of_scope_results.csv").exists()
    citations = evaluate_citations(
        [question()], tmp_path / "generation_results.csv", tmp_path / "citation_results.csv"
    )
    assert (
        citations[0]["document_citation_correct"] == 1
        and citations[0]["page_citation_correct"] == 1
    )


@pytest.mark.parametrize(
    "page,identifier,document_correct,page_correct", [(1, "doc", 1, 0), (2, "wrong", 0, 0)]
)
def test_citation_page_requires_both_correct_document_and_page(
    tmp_path: Path, page, identifier, document_correct, page_correct
) -> None:
    config = ExperimentConfig(experiment_id="chosen", chunk_size=500, chunk_overlap=100, top_k=5)
    evaluate_answers(
        [question()],
        FixtureRetriever([source(page, identifier)]),
        FixtureLLM(),
        Settings(_env_file=None),
        config,
        tmp_path,
        {},
    )
    rows = evaluate_citations(
        [question()], tmp_path / "generation_results.csv", tmp_path / "citation_results.csv"
    )
    assert (rows[0]["document_citation_correct"], rows[0]["page_citation_correct"]) == (
        document_correct,
        page_correct,
    )


@pytest.mark.parametrize(
    "sources,answer,rejected",
    [
        ([], "unused", True),
        ([source()], INSUFFICIENT_CONTEXT_ANSWER, True),
        ([source()], "Unsupported answer", False),
    ],
)
def test_oos_rule_is_exact_refusal_and_missing_llm_time_stays_null(
    tmp_path: Path, sources, answer, rejected
) -> None:
    config = ExperimentConfig(experiment_id="chosen", chunk_size=500, chunk_overlap=100, top_k=5)
    rows = evaluate_answers(
        [question("OUT_OF_SCOPE")],
        FixtureRetriever(sources),
        FixtureLLM(answer),
        Settings(_env_file=None),
        config,
        tmp_path,
        {},
        out_of_scope=True,
    )
    assert rows[0]["rejected_correctly"] is rejected
    summary = json.loads((tmp_path / "out_of_scope_summary.json").read_text())
    assert summary["out_of_scope_rejection_rate"] == int(rejected)
    if not sources:
        assert rows[0]["llm_latency_ms"] is None


def test_manual_scores_cannot_be_overwritten_on_rerun(tmp_path: Path) -> None:
    config = ExperimentConfig(experiment_id="chosen", chunk_size=500, chunk_overlap=100, top_k=5)
    evaluate_answers(
        [question()],
        FixtureRetriever([source()]),
        FixtureLLM(),
        Settings(_env_file=None),
        config,
        tmp_path,
        {},
    )
    file = tmp_path / "answer_evaluation.csv"
    file.write_text(file.read_text().replace("Fixture answer,,,", "Fixture answer,2,,"))
    before = file.read_bytes()
    with pytest.raises(ValueError, match="manual"):
        evaluate_answers(
            [question()],
            FixtureRetriever([source()]),
            FixtureLLM(),
            Settings(_env_file=None),
            config,
            tmp_path,
            {},
        )
    assert file.read_bytes() == before


def test_generation_failure_never_publishes_partial_answers(tmp_path: Path) -> None:
    from app.core.exceptions import LLMError

    class BrokenLLM(LLMProvider):
        def __init__(self) -> None:
            self.calls = 0

        def generate(self, system_prompt: str, user_prompt: str) -> str:
            self.calls += 1
            if self.calls == 2:
                raise LLMError("Test-only provider failure")
            return "First fixture answer"

    config = ExperimentConfig(experiment_id="chosen", chunk_size=500, chunk_overlap=100, top_k=5)
    second = question().model_copy(update={"question_id": "second"})
    with pytest.raises(LLMError):
        evaluate_answers(
            [question(), second],
            FixtureRetriever([source()]),
            BrokenLLM(),
            Settings(_env_file=None),
            config,
            tmp_path,
            {},
        )
    assert not (tmp_path / "generation_results.csv").exists()
    assert not (tmp_path / "answer_evaluation.csv").exists()


def test_percentiles_use_only_measured_calls() -> None:
    from app.evaluation.generation_evaluator import latency_summary

    assert latency_summary([]) == {"count": 0, "average_ms": None, "p50_ms": None, "p95_ms": None}
    summary = latency_summary([1.0, 2.0, 3.0])
    assert summary["average_ms"] == 2 and summary["p50_ms"] == 2
    assert summary["p95_ms"] == pytest.approx(2.9)
