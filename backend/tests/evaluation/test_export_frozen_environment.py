"""Historical export policy is reconstructed from its protocol, never live flags."""

import pytest

from app.evaluation.web_reporting import _answer_settings


def legacy_inputs() -> tuple[dict, dict]:
    settings = {
        "embedding_model_name": "fixture-embedding",
        "embedding_batch_size": 32,
        "llm_provider": "gemini",
        "llm_model_name": "fixture-model",
        "gemini_thinking_level": None,
        "rag_score_threshold": 0.3,
        "rag_max_context_characters": 20000,
        "llm_max_output_tokens": 1024,
    }
    manifest = {
        "embedding_batch_size": 32,
        "llm_provider": "gemini",
        "llm_model": "fixture-model",
        "gemini_thinking_level": None,
        "score_threshold": 0.3,
        "max_context_characters": 20000,
        "max_output_tokens": 1024,
        "answer_policy": {
            "version": "scoped-summary-and-context-v1",
            "candidate_multiplier": 3,
            "summary_max_chunks": 1000,
            "summary_max_characters": 40000,
            "summary_max_sources": 30,
        },
    }
    return manifest, settings


@pytest.mark.parametrize(
    ("flag", "value"),
    [
        ("RAG_REQUIRE_CITATIONS", "true"),
        ("RAG_HYBRID_ENABLED", "true"),
        ("RAG_CANDIDATE_MULTIPLIER", "4"),
    ],
)
def test_legacy_export_is_unaffected_by_later_environment_flags(monkeypatch, flag, value):
    manifest, settings = legacy_inputs()
    _answer_settings(manifest, settings)
    monkeypatch.setenv(flag, value)
    _answer_settings(manifest, settings)


def test_explicit_frozen_strict_policy_is_not_downgraded_by_live_environment(monkeypatch):
    manifest, settings = legacy_inputs()
    settings["rag_require_citations"] = True
    manifest["answer_policy"].update(
        version="scoped-summary-and-context-v2",
        require_citations=True,
        hybrid_enabled=False,
        lexical_max_chunks=5000,
    )
    monkeypatch.setenv("RAG_REQUIRE_CITATIONS", "false")
    _answer_settings(manifest, settings)


def test_runtime_flag_cannot_legitimize_tampered_frozen_policy(monkeypatch):
    manifest, settings = legacy_inputs()
    manifest["answer_policy"].update(
        version="scoped-summary-and-context-v2",
        require_citations=True,
        hybrid_enabled=False,
        lexical_max_chunks=5000,
    )
    monkeypatch.setenv("RAG_REQUIRE_CITATIONS", "true")
    with pytest.raises(ValueError, match="policy"):
        _answer_settings(manifest, settings)
