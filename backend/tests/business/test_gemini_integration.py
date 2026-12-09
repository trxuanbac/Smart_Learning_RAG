"""Gemini research preflight uses real HTTP, snapshots and isolated persistence."""

import json
from pathlib import Path

import pytest
from pydantic import SecretStr

from app.evaluation.research_io import research_manifest
from app.services.research_service import ResearchService
from tests.business import test_research_api as api_tests
from tests.business.test_research_api import PREFIX, completed_retrieval, wait_for_run


documents = api_tests.documents


@pytest.fixture
def settings(settings, tmp_path):
    return settings.model_copy(update={
        "research_storage_path": tmp_path / "research",
        "llm_provider": "gemini",
        "llm_model_name": "gemini-configured-model",
        "gemini_api_key": SecretStr("test-gemini-key-never-sent"),
        "openai_api_key": SecretStr(""),
    })


@pytest.fixture
def research_service(client, settings):
    def execute(configuration, directory):
        # Only external/expensive execution is substituted; HTTP validation,
        # matching source revisions, queueing and frozen PDFs stay real.
        assert (directory / "questions.csv").is_file()
        assert (directory / "experiments.json").is_file()
        state = json.loads((directory / "run.json").read_text())
        assert state["documents"]
        assert all(
            (directory / item["relative_file_path"]).read_bytes().startswith(b"%PDF")
            for item in state["documents"]
        )
        return {
            "retrieval": [], "ranking": [], "generation": [],
            "out_of_scope_results": [], "manual_scores": None,
            "citation": None, "out_of_scope": None, "performance": None,
            "artifacts": [], "model_information": {},
        }

    service = ResearchService(settings, worker=execute)
    client.app.state.research_service = service
    yield service
    service.close()


@pytest.mark.parametrize("kind", ["GENERATION", "OUT_OF_SCOPE"])
def test_gemini_key_allows_paid_job_without_openai_key(
    client, headers, documents, research_service, kind,
) -> None:
    _, dataset, config, source = completed_retrieval(client, headers, documents)
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": kind,
        "experiment_id": config, "source_run_id": source["id"],
    })
    assert response.status_code == 202, response.text
    result = wait_for_run(client, headers, response.json()["id"])
    assert result["status"] == "COMPLETED", result
    persisted = research_service.repository.get_run(result["id"])
    assert persisted["model_configuration"]["llm_provider"] == "gemini"
    assert persisted["model_configuration"]["llm_model"] == "gemini-configured-model"
    assert "test-gemini-key-never-sent" not in json.dumps(persisted)


@pytest.mark.parametrize("kind", ["GENERATION", "OUT_OF_SCOPE"])
def test_openai_key_cannot_replace_missing_gemini_key_before_queueing(
    client, headers, documents, research_service, kind,
) -> None:
    _, dataset, config, source = completed_retrieval(client, headers, documents)
    changed = research_service.settings.model_copy(update={
        "gemini_api_key": SecretStr(""), "openai_api_key": SecretStr("openai-only-secret"),
    })
    research_service.settings = changed
    client.app.state.settings = changed
    before = client.get(PREFIX + "/runs", headers=headers["admin"]).json()
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": kind,
        "experiment_id": config, "source_run_id": source["id"],
    })
    assert response.status_code in (400, 422), response.text
    assert "GEMINI_API_KEY" in response.text
    assert "openai-only-secret" not in response.text
    assert client.get(PREFIX + "/runs", headers=headers["admin"]).json() == before


def test_gemini_generation_can_reuse_retrieval_from_legacy_openai_configuration(
    client, headers, documents, research_service,
) -> None:
    legacy = research_service.settings.model_copy(update={
        "llm_provider": "openai", "llm_model_name": "gpt-4.1-mini",
    })
    research_service.settings = legacy
    _, dataset, config, source = completed_retrieval(client, headers, documents)
    # Retrieval from the already running project predates llm_provider metadata.
    stored = research_service.repository.get_run(source["id"])
    stored["model_configuration"].pop("llm_provider", None)
    research_service.repository.save_run(stored)
    research_service.settings = legacy.model_copy(update={
        "llm_provider": "gemini", "llm_model_name": "gemini-configured-model",
    })
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": "GENERATION",
        "experiment_id": config, "source_run_id": source["id"],
    })
    assert response.status_code == 202, response.text
    result = wait_for_run(client, headers, response.json()["id"])
    assert result["status"] == "COMPLETED", result
    persisted = research_service.repository.get_run(result["id"])
    assert persisted["model_configuration"]["llm_provider"] == "gemini"
    assert result["source_run_id"] == source["id"]


def test_research_manifest_identifies_gemini_without_recording_secrets(
    settings, tmp_path: Path,
) -> None:
    dataset = tmp_path / "questions.csv"
    dataset.write_text("question_id,question\nQ1,Fixture question\n", encoding="utf-8")
    document = tmp_path / "document.pdf"
    document.write_bytes(b"manifest hashing fixture")
    manifest = research_manifest(dataset, {"fixture-document": str(document)}, settings)
    assert manifest["llm_provider"] == "gemini"
    assert manifest["llm_model"] == "gemini-configured-model"
    serialized = json.dumps(manifest)
    assert "test-gemini-key-never-sent" not in serialized
    assert "api_key" not in serialized.lower()
