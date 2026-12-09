"""New summary budgets are frozen; old runs retain the single-request policy."""

import json

import pytest

from app.core.config import Settings
from app.evaluation.research_io import research_settings_from_snapshot
from app.evaluation.web_reporting import _answer_settings
from app.rag.answer_policy import answer_policy_metadata
from tests.evaluation.test_export_frozen_environment import legacy_inputs
from tests.rag.test_summary_service import chunk, RecordingRetriever
from tests.rag.test_long_summary_service import HierarchicalLLM
from app.core.exceptions import DomainError
from app.rag.summary_service import DocumentSummaryService


def test_current_policy_records_hierarchy_budgets_without_credentials():
    policy = answer_policy_metadata(Settings(_env_file=None, openai_api_key="never-export"))
    assert policy["version"] == "scoped-summary-and-context-v4"
    assert policy["summary_max_total_characters"] == 200000
    assert policy["summary_batch_characters"] == 12000
    assert policy["summary_max_batches"] == 20
    assert policy["summary_max_output_characters"] == 12000
    assert "never-export" not in json.dumps(policy)


def test_historical_snapshot_rejects_long_summary_without_starting_hierarchy():
    runtime = Settings(_env_file=None)
    restored = research_settings_from_snapshot(runtime, {"answer_policy": {
        "version": "scoped-summary-and-context-v1", "summary_max_characters": 1000,
    }})
    llm = HierarchicalLLM()
    service = DocumentSummaryService(RecordingRetriever([chunk("first", text="A" * 1001)]), llm, restored)
    with pytest.raises(DomainError, match="giới hạn"):
        service.summarize("Tóm tắt tài liệu", ["network"])
    assert llm.calls == []
    assert answer_policy_metadata(restored)["version"] == "scoped-summary-and-context-v1"


def test_new_snapshot_restores_all_four_hierarchy_limits_over_runtime_defaults():
    restored = research_settings_from_snapshot(Settings(_env_file=None), {"answer_policy": {
        "version": "scoped-summary-and-context-v4",
        "summary_max_total_characters": 80000, "summary_batch_characters": 4000,
        "summary_max_batches": 10, "summary_max_output_characters": 6000,
    }})
    assert restored.rag_summary_max_total_characters == 80000
    assert restored.rag_summary_batch_characters == 4000
    assert restored.rag_summary_max_batches == 10
    assert restored.rag_summary_max_output_characters == 6000


def test_historical_export_does_not_inherit_current_hierarchy_defaults(monkeypatch):
    manifest, settings = legacy_inputs()
    monkeypatch.setenv("RAG_SUMMARY_MAX_TOTAL_CHARACTERS", "300000")
    _answer_settings(manifest, settings)


def test_tampered_hierarchy_policy_is_not_legitimized_by_process_environment(monkeypatch):
    manifest, settings = legacy_inputs()
    manifest["answer_policy"].update(
        version="scoped-summary-and-context-v4", summary_max_total_characters=300000,
        summary_batch_characters=12000, summary_max_batches=20, summary_max_output_characters=12000,
    )
    monkeypatch.setenv("RAG_SUMMARY_MAX_TOTAL_CHARACTERS", "300000")
    with pytest.raises(ValueError, match="policy"):
        _answer_settings(manifest, settings)


def test_historical_snapshot_uses_legacy_summary_limit_when_runtime_short_limit_changed():
    runtime = Settings(_env_file=None, rag_summary_max_characters=1000)
    restored = research_settings_from_snapshot(runtime, {})
    assert restored.rag_summary_max_characters == 40000
    assert restored.rag_summary_max_total_characters == 40000
    assert answer_policy_metadata(restored)["version"] == "scoped-summary-and-context-v1"
