"""Web worker integration uses fixture PDFs and real offline embedding/Chroma."""

import json
from pathlib import Path

import pymupdf
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.evaluation.research_io import write_csv, write_json
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER


DOCUMENT_ID = "c435885c-d735-4546-a311-dfe1c7963881"


@pytest.fixture(scope="module")
def local_model(tmp_path_factory: pytest.TempPathFactory) -> Path:
    from sentence_transformers import SentenceTransformer

    try:
        from sentence_transformers.sentence_transformer.modules import BoW
    except ImportError:
        from sentence_transformers.models import BoW

    directory = tmp_path_factory.mktemp("web-model")
    SentenceTransformer(
        modules=[
            BoW(
                vocab=[
                    "artificial",
                    "intelligence",
                    "algorithms",
                    "machine",
                    "learning",
                    "data",
                    "mathematics",
                    "science",
                ]
            )
        ]
    ).save(str(directory))
    return directory


@pytest.fixture
def snapshot(tmp_path: Path, local_model: Path) -> tuple[Settings, Path]:
    run = tmp_path / "run"
    pdf_path = run / "corpus" / DOCUMENT_ID / "Original lecture.pdf"
    pdf_path.parent.mkdir(parents=True)
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((72, 72), "Artificial intelligence algorithms.")
        pdf.new_page()
        pdf.new_page().insert_text((72, 72), "Machine learning data.")
        pdf.save(pdf_path)
    rows = [
        dict(
            question_id="in",
            question="Artificial intelligence?",
            reference_answer="Algorithms.",
            expected_document_id=DOCUMENT_ID,
            expected_document_name="Original lecture.pdf",
            expected_page_number=1,
            question_type="FACTUAL",
            notes="TEST ONLY",
        ),
        dict(
            question_id="oos",
            question="Mathematics science?",
            reference_answer="Refuse",
            expected_document_id="",
            expected_document_name="",
            expected_page_number="",
            question_type="OUT_OF_SCOPE",
            notes="TEST ONLY",
        ),
    ]
    write_csv(run / "questions.csv", rows, list(rows[0]))
    write_json(
        run / "run.json",
        {
            "kind": "RETRIEVAL",
            "status": "RUNNING",
            "experiment_ids": ["small", "full"],
            "documents": [
                {
                    "document_id": DOCUMENT_ID,
                    "document_name": pdf_path.name,
                    "relative_file_path": pdf_path.relative_to(run).as_posix(),
                }
            ],
            "score_threshold": 0.3,
        },
    )
    write_json(
        run / "experiments.json",
        [
            dict(experiment_id="small", chunk_size=500, chunk_overlap=100, top_k=3),
            dict(experiment_id="full", chunk_size=500, chunk_overlap=100, top_k=5),
        ],
    )
    settings = Settings(
        _env_file=None,
        embedding_model_name=str(local_model),
        chroma_persist_directory=tmp_path / "application-index",
        openai_api_key="",
    )
    return settings, run


def select_mode(run: Path, kind: str) -> None:
    state = json.loads((run / "run.json").read_text())
    state.update(
        kind=kind, experiment_ids=[], experiment_id="full", source_run_id="retrieval-source"
    )
    write_json(run / "run.json", state)
    configs = json.loads((run / "experiments.json").read_text())
    write_json(run / "experiments.json", [configs[1]])


@pytest.mark.integration
def test_retrieval_keeps_upload_identity_and_unmeasured_cutoff(
    snapshot: tuple[Settings, Path],
) -> None:
    from app.evaluation.web_runner import execute_research_job

    settings, run = snapshot
    initial_state = (run / "run.json").read_bytes()
    result = execute_research_job(settings, run)
    rows = {row["experiment_id"]: row for row in result["retrieval"]}
    assert rows["small"]["hit_at_5"] is None
    assert rows["small"]["hit_at_1"] == 1
    assert rows["full"]["scored_questions"] == 1
    ranking = {row["experiment_id"]: row for row in result["ranking"]}
    assert ranking["small"]["rank"] is None
    assert ranking["full"]["rank"] == 1
    assert ranking["full"]["top_k"] == 5
    assert isinstance(ranking["full"]["mrr"], float)
    assert result["generation"] == [] and result["manual_scores"] is None
    assert (
        result["model_information"]["documents"][DOCUMENT_ID]["document_name"]
        == "Original lecture.pdf"
    )
    assert "retrieval_error_analysis.csv" in result["artifacts"]
    assert "hit_at_k_comparison.png" in result["artifacts"]
    audit = json.loads((run / "results" / "experiment_audit.json").read_text())
    assert audit["runs"][0]["sources"][0]["document_id"] == DOCUMENT_ID
    assert (run / "run.json").read_bytes() == initial_state
    assert not settings.chroma_persist_directory.exists()
    assert run.joinpath("index").is_dir()
    assert all(Path(name).name == name for name in result["artifacts"])
    json.dumps(result, allow_nan=False)


@pytest.mark.integration
def test_generation_returns_actual_sources_blank_human_scores_and_citations(
    snapshot: tuple[Settings, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.evaluation.web_runner import execute_research_job
    from app.rag.llms.openai_provider import OpenAILLMProvider

    settings, run = snapshot
    select_mode(run, "GENERATION")
    monkeypatch.setattr(
        OpenAILLMProvider, "generate", lambda self, system_prompt, user_prompt: "Algorithms [1]."
    )
    result = execute_research_job(
        settings.model_copy(update={"openai_api_key": SecretStr("fixture-key")}), run
    )
    answer = result["generation"][0]
    assert answer["system_answer"] == "Algorithms [1]."
    assert answer["reference_answer"] == "Algorithms."
    assert answer["sources"][0]["document_id"] == DOCUMENT_ID
    assert answer["sources"][0]["page_number"] == 1
    assert answer["retrieved_documents"] == [DOCUMENT_ID]
    manual = result["manual_scores"]
    assert manual["revision"] == 0
    assert manual["rows"][0]["system_answer"] == answer["system_answer"]
    assert manual["rows"][0]["correctness_score"] is None
    assert manual["summary"]["correctness_score"]["count"] == 0
    assert manual["summary"]["correctness_score"]["average"] is None
    assert result["citation"]["page_citation_accuracy"] == 1
    assert result["performance"]["llm_latency_ms"]["count"] == 1
    assert "citation_accuracy.png" in result["artifacts"]
    assert "answer_correctness.png" not in result["artifacts"]


@pytest.mark.integration
def test_oos_no_context_has_measured_refusal_and_null_llm_time(
    snapshot: tuple[Settings, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.evaluation.web_runner import execute_research_job
    from app.rag.llms.openai_provider import OpenAILLMProvider

    settings, run = snapshot
    select_mode(run, "OUT_OF_SCOPE")

    def forbid_llm(*args: object, **kwargs: object) -> str:
        raise AssertionError("No context must not call the external provider")

    monkeypatch.setattr(OpenAILLMProvider, "generate", forbid_llm)
    result = execute_research_job(
        settings.model_copy(update={"openai_api_key": SecretStr("fixture-key")}), run
    )
    row = result["out_of_scope_results"][0]
    assert row["system_answer"] == INSUFFICIENT_CONTEXT_ANSWER
    assert row["rejected_correctly"] is True
    assert row["sources"] == [] and row["max_similarity_score"] is None
    assert row["llm_latency_ms"] is None
    assert result["out_of_scope"]["out_of_scope_rejection_rate"] == 1
    assert result["performance"]["llm_latency_ms"]["count"] == 0
    assert result["performance"]["llm_latency_ms"]["average_ms"] is None
    assert result["manual_scores"] is None


def test_generation_preflight_rejects_missing_key_before_indexing(
    snapshot: tuple[Settings, Path],
) -> None:
    from app.evaluation.web_runner import execute_research_job

    settings, run = snapshot
    select_mode(run, "GENERATION")
    with pytest.raises(ValueError, match="OPENAI_API_KEY"):
        execute_research_job(settings, run)
    assert not (run / "index").exists()


@pytest.mark.parametrize("tamper", ["escape", "name", "duplicate", "index_overlap", "config"])
def test_invalid_snapshots_fail_before_writing_results(
    snapshot: tuple[Settings, Path], tamper: str
) -> None:
    from app.evaluation.web_runner import execute_research_job

    settings, run = snapshot
    state = json.loads((run / "run.json").read_text())
    if tamper == "escape":
        state["documents"][0]["relative_file_path"] = "../external.pdf"
    elif tamper == "name":
        state["documents"][0]["document_name"] = "Wrong.pdf"
    elif tamper == "duplicate":
        state["documents"].append(state["documents"][0])
    elif tamper == "index_overlap":
        settings = settings.model_copy(update={"chroma_persist_directory": run / "index" / "live"})
    else:
        state["experiment_ids"] = ["not-a-snapshotted-config"]
    write_json(run / "run.json", state)
    with pytest.raises(ValueError):
        execute_research_job(settings, run)
    assert not (run / "results").exists()
