"""Keep upgraded retrieval composition and research provenance reproducible."""

import json
from pathlib import Path

import pytest

from app.core.config import Settings
from app.core.exceptions import VectorStoreError
from app.evaluation.research_io import research_manifest, write_json
from app.rag.answer_policy import answer_policy_metadata
from tests.evaluation import test_web_runner as worker_tests

local_model = worker_tests.local_model
snapshot = worker_tests.snapshot


LEGACY_POLICY = {
    "version": "scoped-summary-and-context-v1", "candidate_multiplier": 3,
    "summary_max_chunks": 1000, "summary_max_characters": 40000,
    "summary_max_sources": 30,
}


def test_disabled_hierarchy_keeps_exact_legacy_metadata() -> None:
    assert answer_policy_metadata(Settings(_env_file=None, rag_summary_max_total_characters=40000)) == LEGACY_POLICY


@pytest.mark.parametrize(("strict", "hybrid"), [(True, False), (False, True), (True, True)])
def test_changed_answer_behavior_has_a_new_secret_free_policy_version(
    strict: bool, hybrid: bool,
) -> None:
    settings = Settings(
        _env_file=None, rag_require_citations=strict, rag_hybrid_enabled=hybrid,
        rag_summary_max_total_characters=40000,
        rag_lexical_max_chunks=321, openai_api_key="secret-openai", gemini_api_key="secret-gemini",
    )
    policy = answer_policy_metadata(settings)
    assert policy == {
        **LEGACY_POLICY, "version": "scoped-summary-and-context-v2",
        "require_citations": strict, "hybrid_enabled": hybrid, "lexical_max_chunks": 321,
    }
    assert "secret" not in json.dumps(policy)


@pytest.mark.parametrize(("hybrid", "mode"), [(False, "vector"), (True, "hybrid-bm25-vector-rrf")])
def test_manifest_records_actual_retrieval_and_native_text_research_policy(
    tmp_path: Path, hybrid: bool, mode: str,
) -> None:
    dataset, document = tmp_path / "questions.csv", tmp_path / "lecture.pdf"
    dataset.write_text("test fixture only")
    document.write_bytes(b"PDF fingerprint fixture only")
    settings = Settings(
        _env_file=None, rag_hybrid_enabled=hybrid, rag_lexical_max_chunks=321,
        ocr_enabled=True, openai_api_key="never-export-openai", gemini_api_key="never-export-gemini",
    )
    manifest = research_manifest(dataset, {"document": str(document)}, settings)
    assert manifest["retrieval_mode"] == mode
    assert manifest["hybrid_enabled"] is hybrid
    assert manifest["lexical_max_chunks"] == 321
    assert manifest["ocr_enabled"] is False
    assert "never-export" not in json.dumps(manifest)


@pytest.mark.integration
def test_worker_uses_snapshotted_flags_instead_of_changed_runtime_defaults(snapshot) -> None:
    from app.evaluation.web_runner import execute_research_job

    settings, run = snapshot
    state = json.loads((run / "run.json").read_text())
    state["model_configuration"] = {
        "embedding_model": settings.embedding_model_name,
        "llm_provider": settings.llm_provider, "llm_model": settings.llm_model_name,
        "hybrid_enabled": True, "lexical_max_chunks": 20, "require_citations": True,
        "ocr_enabled": False,
    }
    write_json(run / "run.json", state)
    result = execute_research_job(settings.model_copy(update={"ocr_enabled": True}), run)
    information = result["model_information"]
    assert information["retrieval_mode"] == "hybrid-bm25-vector-rrf"
    assert information["answer_policy"]["require_citations"] is True
    assert information["lexical_max_chunks"] == 20
    assert information["ocr_enabled"] is False
    manifest = json.loads((run / "results/retrieval_manifest.json").read_text())
    assert manifest["retrieval_mode"] == information["retrieval_mode"]
    assert manifest["answer_policy"] == information["answer_policy"]


@pytest.mark.integration
def test_worker_restored_scan_limit_controls_the_real_retriever(snapshot) -> None:
    from app.evaluation.web_runner import execute_research_job

    settings, run = snapshot
    state = json.loads((run / "run.json").read_text())
    state["model_configuration"] = {
        "hybrid_enabled": True, "lexical_max_chunks": 1, "require_citations": False,
    }
    write_json(run / "run.json", state)
    with pytest.raises(VectorStoreError, match="(?i)lexical.*limit"):
        execute_research_job(settings, run)
