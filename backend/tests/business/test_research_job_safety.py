"""Durable job ownership, safe failures and genuine manual-score derivations."""

import csv
import json
from threading import Event
from uuid import uuid4

import pytest
from pydantic import SecretStr

from app.core.exceptions import ConflictError
from app.evaluation.generation_evaluator import ANSWER_COLUMNS
from app.evaluation.research_io import sha256_file, write_csv
from app.evaluation.research_scoring import summarize_manual_answers
from app.repositories.research_repository import ResearchRepository
from app.services.research_service import ResearchService
from tests.business import test_research_api as api_tests
from tests.business.test_research_api import (
    PREFIX,
    create_dataset,
    question,
    save_questions,
    wait_for_run,
)


settings = api_tests.settings
documents = api_tests.documents


def run_record(kind="RETRIEVAL", status="PENDING", **updates):
    return {
        "id": str(uuid4()), "dataset_id": str(uuid4()), "dataset_revision": 1,
        "kind": kind, "status": status, "experiment_ids": ["chosen"],
        "experiment_id": "chosen" if kind == "GENERATION" else None,
        "source_run_id": None, "created_at": "2026-10-17T00:00:00+00:00",
        "started_at": None, "finished_at": None, "error": None,
        "stage": "Waiting", "documents": [], "score_threshold": 0.3, **updates,
    }


def empty_result():
    return {
        "retrieval": [], "ranking": [], "generation": [], "out_of_scope_results": [],
        "manual_scores": None, "citation": None, "out_of_scope": None,
        "performance": None, "artifacts": [], "model_information": {},
    }


@pytest.fixture
def install_service(client, settings):
    services = []

    def install(worker=None, configuration=None):
        existing = getattr(client.app.state, "research_service", None)
        if existing is not None:
            existing.close()
        configuration = configuration or settings
        client.app.state.settings = configuration
        service = ResearchService(configuration, worker=worker)
        client.app.state.research_service = service
        services.append(service)
        return service

    yield install
    for service in services:
        service.close()


def submit_retrieval(client, headers, documents):
    document = documents()
    dataset = create_dataset(client, headers, document)
    dataset = save_questions(client, headers, dataset, [question(document)])
    config = client.get(PREFIX + "/configs", headers=headers["admin"]).json()[0]["experiment_id"]
    command = {"dataset_id": dataset["id"], "kind": "RETRIEVAL", "experiment_ids": [config]}
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json=command)
    assert response.status_code == 202, response.text
    return response.json(), command


def test_failed_worker_persists_safe_error_and_never_exposes_partial_exports(
    client, headers, documents, install_service,
):
    secret = "sk-test-provider-secret-never-expose"
    private_path = "/private/provider/internal/config.json"

    def fail(configuration, directory):
        partial = directory / "results/generation_summary.json"
        partial.parent.mkdir(parents=True, exist_ok=True)
        partial.write_text(json.dumps({"partial": secret}))
        raise RuntimeError(f"Provider failed with {secret} at {private_path}")

    service = install_service(fail)
    created, _ = submit_retrieval(client, headers, documents)
    run = wait_for_run(client, headers, created["id"])
    assert run["status"] == "FAILED"
    assert run["error"] and run["finished_at"]
    result = client.get(f"{PREFIX}/runs/{run['id']}/results", headers=headers["admin"])
    assert result.status_code == 200, result.text
    assert result.json()["artifacts"] == []
    assert result.json()["generation"] == []
    assert result.json()["retrieval"] == []
    assert secret not in json.dumps(run) + result.text
    assert private_path not in json.dumps(run) + result.text
    assert not (service.repository.run_path(run["id"]) / "result.json").exists()
    export = client.get(
        f"{PREFIX}/runs/{run['id']}/artifacts/generation_summary.json", headers=headers["admin"],
    )
    assert export.status_code == 409
    assert secret not in export.text


def test_duplicate_active_job_is_rejected_without_queueing_another_run(
    client, headers, documents, install_service,
):
    entered, release = Event(), Event()

    def wait(configuration, directory):
        entered.set()
        if not release.wait(10):
            raise RuntimeError("Test worker was not released")
        return empty_result()

    service = install_service(wait)
    try:
        created, command = submit_retrieval(client, headers, documents)
        assert entered.wait(5), "Worker did not start"
        response = client.post(PREFIX + "/runs", headers=headers["admin"], json=command)
        assert response.status_code == 409, response.text
        runs = service.repository.list_runs(command["dataset_id"])
        assert len(runs) == 1 and runs[0]["id"] == created["id"]
        assert runs[0]["status"] == "RUNNING"
    finally:
        release.set()
    assert wait_for_run(client, headers, created["id"])["status"] == "COMPLETED"


def test_second_coordinator_cannot_reset_a_live_job(
    client, headers, documents, settings, install_service,
):
    entered, release = Event(), Event()

    def wait(configuration, directory):
        entered.set()
        if not release.wait(10):
            raise RuntimeError("Test worker was not released")
        return empty_result()

    service = install_service(wait)
    try:
        created, _ = submit_retrieval(client, headers, documents)
        assert entered.wait(5), "Worker did not start"
        before = service.repository.get_run(created["id"])
        with pytest.raises(ConflictError):
            ResearchService(settings, worker=lambda *_: empty_result())
        assert service.repository.get_run(created["id"]) == before
        assert before["status"] == "RUNNING"
    finally:
        release.set()
    assert wait_for_run(client, headers, created["id"])["status"] == "COMPLETED"


def test_restart_marks_interrupted_jobs_failed_without_replaying_work(settings):
    repository = ResearchRepository(settings.research_storage_path)
    records = [run_record(status=status) for status in ("PENDING", "RUNNING", "COMPLETED", "FAILED")]
    for record in records:
        repository.save_run(record)
    replay_marker = settings.research_storage_path / "unexpected-paid-call.txt"

    def forbidden_worker(configuration, directory):
        replay_marker.write_text("Paid call was replayed")
        return empty_result()

    service = ResearchService(settings, worker=forbidden_worker)
    service.close()
    assert not replay_marker.exists()
    for original in records[:2]:
        failed = repository.get_run(original["id"])
        assert failed["status"] == "FAILED"
        assert failed["finished_at"] is not None
        assert failed["error"]
        assert str(settings.research_storage_path) not in failed["error"]
    for original in records[2:]:
        assert repository.get_run(original["id"]) == original
    # Opening a later coordinator must preserve the interruption record.
    interrupted = repository.get_run(records[0]["id"])
    reopened = ResearchService(settings, worker=forbidden_worker)
    reopened.close()
    assert repository.get_run(records[0]["id"]) == interrupted
    assert not replay_marker.exists()


@pytest.fixture
def scored_run(install_service, request):
    service = install_service()
    run = run_record(kind="GENERATION", status="COMPLETED", finished_at="2026-10-17T00:01:00+00:00")
    service.repository.save_run(run)
    directory = service.repository.run_path(run["id"])
    generation = [
        {
            "question_id": identifier, "question": f"Question {identifier}?",
            "reference_answer": f"Human reference {identifier}",
            "system_answer": f"Measured answer {identifier}", "question_type": "FACTUAL",
            "experiment_id": "chosen", "sources": "[]", "retrieved_documents": "[]",
            "retrieved_pages": "[]", "retrieval_latency_ms": 1.0,
            "llm_latency_ms": 2.0, "latency_ms": 3.0,
        }
        for identifier in getattr(request, "param", ("Q1", "Q2"))
    ]
    manual = [{
        key: row[key] for key in ("question_id", "question_type", "reference_answer", "system_answer")
    } | {"correctness_score": None, "faithfulness_score": None, "citation_score": None, "notes": ""}
        for row in generation]
    results = directory / "results"
    write_csv(results / "generation_results.csv", generation, tuple(generation[0]))
    write_csv(results / "answer_evaluation.csv", [
        {key: "" if value is None else value for key, value in row.items()} for row in manual
    ], ANSWER_COLUMNS)
    citations = [{"question_id": row["question_id"], "document_citation_correct": 0,
                  "page_citation_correct": 0} for row in generation]
    write_csv(results / "citation_results.csv", citations, tuple(citations[0]))
    output = empty_result()
    output.update({
        "generation": [{**row, "sources": []} for row in generation],
        "manual_scores": {"revision": 0, "rows": manual,
                          "summary": summarize_manual_answers(results / "answer_evaluation.csv", results / "generation_results.csv")},
        "artifacts": ["generation_results.csv", "answer_evaluation.csv", "citation_results.csv"],
    })
    service.repository.write_results(run["id"], output)
    return service, run, directory


def put_score(client, headers, run, **updates):
    return client.put(f"{PREFIX}/runs/{run['id']}/scores/Q1", headers=headers["admin"], json={
        "correctness_score": None, "faithfulness_score": None, "citation_score": None,
        "notes": "", "expected_revision": 0, **updates,
    })


@pytest.mark.parametrize("scored_run", [("chapter/1", "Q2")], indirect=True)
def test_valid_question_id_containing_slash_can_be_scored(client, headers, scored_run):
    _, run, _ = scored_run
    response = client.put(
        f"{PREFIX}/runs/{run['id']}/scores/chapter%2F1", headers=headers["admin"],
        json={"correctness_score": 2, "expected_revision": 0},
    )
    assert response.status_code == 200, response.text
    row = response.json()["manual_scores"]["rows"][0]
    assert row["question_id"] == "chapter/1"
    assert row["correctness_score"] == 2


def test_manual_zero_is_scored_and_null_is_unmeasured(client, headers, scored_run):
    _, run, directory = scored_run
    initial = client.get(f"{PREFIX}/runs/{run['id']}/results", headers=headers["admin"]).json()
    assert initial["manual_scores"]["summary"]["correctness_score"]["count"] == 0
    assert initial["manual_scores"]["summary"]["correctness_score"]["average"] is None
    assert initial["manual_scores"]["rows"][0]["correctness_score"] is None
    response = put_score(client, headers, run, correctness_score=0, citation_score=2, notes="Đã đọc nguồn")
    assert response.status_code == 200, response.text
    manual = response.json()["manual_scores"]
    assert manual["revision"] == 1
    assert manual["summary"]["total_questions"] == 2
    assert manual["summary"]["correctness_score"]["count"] == 1
    assert manual["summary"]["correctness_score"]["average"] == 0
    assert manual["summary"]["correctness_score"]["distribution"] == {"0": 1, "1": 0, "2": 0}
    assert manual["summary"]["faithfulness_score"]["average"] is None
    assert manual["rows"][1]["correctness_score"] is None
    with (directory / "results/answer_evaluation.csv").open(newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert rows[0]["correctness_score"] == "0"
    assert rows[0]["faithfulness_score"] == ""
    assert rows[1]["correctness_score"] == ""
    png = directory / "figures/answer_correctness.png"
    assert png.read_bytes().startswith(b"\x89PNG\r\n\x1a\n")


def test_rubric_rejects_coercion_and_out_of_range_values_without_writing(client, headers, scored_run):
    service, run, directory = scored_run
    before = service.repository.read_results(run["id"])
    before_csv = (directory / "results/answer_evaluation.csv").read_bytes()
    for field in ("correctness_score", "faithfulness_score", "citation_score"):
        for value in (True, False, "1", "", 1.0, 1.5, -1, 3):
            response = put_score(client, headers, run, **{field: value})
            assert response.status_code == 422, (field, value, response.text)
    assert service.repository.read_results(run["id"]) == before
    assert (directory / "results/answer_evaluation.csv").read_bytes() == before_csv


def test_stale_score_revision_cannot_overwrite_saved_scores(client, headers, scored_run):
    service, run, directory = scored_run
    saved = put_score(client, headers, run, correctness_score=2)
    assert saved.status_code == 200, saved.text
    before = (directory / "results/answer_evaluation.csv").read_bytes()
    stale = put_score(client, headers, run, correctness_score=0)
    assert stale.status_code == 409, stale.text
    assert service.repository.read_results(run["id"])["manual_scores"]["rows"][0]["correctness_score"] == 2
    assert (directory / "results/answer_evaluation.csv").read_bytes() == before


def test_scoring_cannot_edit_generated_answer_or_human_reference(client, headers, scored_run):
    service, run, directory = scored_run
    before = service.repository.read_results(run["id"])
    generated = (directory / "results/generation_results.csv").read_bytes()
    for field in ("reference_answer", "system_answer", "question_type", "question_id"):
        response = put_score(client, headers, run, **{field: "Tampered"})
        assert response.status_code == 422, response.text
    assert service.repository.read_results(run["id"]) == before
    assert (directory / "results/generation_results.csv").read_bytes() == generated


def test_clearing_last_correctness_score_removes_chart_and_restores_blank_mean(client, headers, scored_run):
    _, run, directory = scored_run
    generated = (directory / "results/generation_results.csv").read_bytes()
    saved = put_score(client, headers, run, correctness_score=2, faithfulness_score=1)
    assert saved.status_code == 200, saved.text
    assert (directory / "figures/answer_correctness.png").is_file()
    cleared = put_score(client, headers, run, expected_revision=1)
    assert cleared.status_code == 200, cleared.text
    result = cleared.json()
    correctness = result["manual_scores"]["summary"]["correctness_score"]
    assert correctness["count"] == 0
    assert correctness["average"] is None
    assert result["manual_scores"]["rows"][0]["correctness_score"] is None
    assert "answer_correctness.png" not in result["artifacts"]
    assert not (directory / "figures/answer_correctness.png").exists()
    assert (directory / "results/generation_results.csv").read_bytes() == generated
    manifest = json.loads((directory / "figures/research_chart_manifest.json").read_text())
    assert "answer_correctness.png" not in manifest["figures"]
    assert client.get(f"{PREFIX}/runs/{run['id']}/artifacts/answer_correctness.png", headers=headers["admin"]).status_code == 404


@pytest.mark.parametrize("artifact", ["generation_results.csv", "citation_results.csv"])
def test_tampered_measurements_block_results_download_and_new_scores(client, headers, scored_run, artifact):
    service, run, directory = scored_run
    measured = directory / "results" / artifact
    run["artifact_sha256"] = {artifact: sha256_file(measured)}
    service.repository.save_run(run)
    original_results = (directory / "result.json").read_bytes()
    # Preserve structurally readable CSV while changing the measured evidence.
    content = measured.read_text()
    changed = (content.replace("Measured answer Q1", "Forged answer Q1")
               if artifact == "generation_results.csv" else content.replace("Q1,0,0", "Q1,1,1"))
    assert changed != content
    measured.write_text(changed)
    results = client.get(f"{PREFIX}/runs/{run['id']}/results", headers=headers["admin"])
    assert results.status_code == 409, results.text
    export = client.get(f"{PREFIX}/runs/{run['id']}/artifacts/{artifact}", headers=headers["admin"])
    assert export.status_code == 409, export.text
    score = put_score(client, headers, run, correctness_score=2)
    assert score.status_code == 409, score.text
    assert (directory / "result.json").read_bytes() == original_results


@pytest.mark.parametrize("tamper", ["questions", "experiments", "embedding_model"])
def test_paid_job_rejects_altered_source_manifest_without_creating_run(
    client, headers, documents, settings, install_service, tamper,
):
    configuration = settings.model_copy(update={"openai_api_key": SecretStr("test-key-never-sent")})
    service = install_service(lambda *_: empty_result(), configuration)
    created, command = submit_retrieval(client, headers, documents)
    source = wait_for_run(client, headers, created["id"])
    assert source["status"] == "COMPLETED", source
    directory = service.repository.run_path(source["id"])
    if tamper == "questions":
        path = directory / "questions.csv"
        path.write_text(path.read_text().replace("AI sử dụng dữ liệu như thế nào?", "A changed question?"))
    elif tamper == "experiments":
        path = directory / "experiments.json"
        configs = json.loads(path.read_text())
        configs[0]["chunk_size"] += 1
        path.write_text(json.dumps(configs))
    else:
        configuration = configuration.model_copy(update={"embedding_model_name": "another-embedding-model"})
        service = install_service(lambda *_: empty_result(), configuration)
    before = service.repository.list_runs()
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": command["dataset_id"], "kind": "GENERATION",
        "experiment_id": command["experiment_ids"][0], "source_run_id": source["id"],
    })
    assert response.status_code in ((400, 409) if tamper == "embedding_model" else (409,)), response.text
    assert service.repository.list_runs() == before


@pytest.mark.parametrize("record", ["dataset", "run", "result"])
def test_repository_record_symlink_cannot_expose_outside_json(
    client, headers, settings, install_service, tmp_path, record,
):
    service = install_service()
    secret = "private-json-outside-research-storage"
    outside = tmp_path / "outside-private.json"
    outside.write_text(json.dumps({"secret": secret}))
    identifier = str(uuid4())
    if record == "dataset":
        directory = service.repository.dataset_path(identifier)
        directory.mkdir(parents=True)
        (directory / "dataset.json").symlink_to(outside)
        route = f"{PREFIX}/datasets/{identifier}"
    else:
        run = run_record(status="COMPLETED", id=identifier)
        service.repository.save_run(run)
        directory = service.repository.run_path(identifier)
        name = "run.json" if record == "run" else "result.json"
        (directory / name).unlink(missing_ok=True)
        (directory / name).symlink_to(outside)
        route = f"{PREFIX}/runs/{identifier}" + ("/results" if record == "result" else "")
    response = client.get(route, headers=headers["admin"])
    assert response.status_code in (400, 404, 409), response.text
    assert secret not in response.text
    assert str(outside) not in response.text


def test_queued_job_snapshots_upgrade_flags_before_runtime_settings_change(
    client, headers, documents, settings, install_service,
):
    entered, release = Event(), Event()
    observed = []

    def worker(configuration, directory):
        observed.append({
            "hybrid_enabled": configuration.rag_hybrid_enabled,
            "lexical_max_chunks": configuration.rag_lexical_max_chunks,
            "require_citations": configuration.rag_require_citations,
            "ocr_enabled": configuration.ocr_enabled,
        })
        if len(observed) == 1:
            entered.set()
            if not release.wait(10):
                raise RuntimeError("Test worker was not released")
        return empty_result()

    configuration = settings.model_copy(update={
        "rag_hybrid_enabled": True, "rag_lexical_max_chunks": 7,
        "rag_require_citations": True, "ocr_enabled": True,
        "openai_api_key": SecretStr("snapshot-secret-never-serialize"),
    })
    service = install_service(worker, configuration)
    try:
        first, _ = submit_retrieval(client, headers, documents)
        assert entered.wait(5)
        second, _ = submit_retrieval(client, headers, documents)
        state = service.repository.get_run(second["id"])
        model = state["model_configuration"]
        assert model["retrieval_mode"] == "hybrid-bm25-vector-rrf"
        assert model["hybrid_enabled"] is True
        assert model["lexical_max_chunks"] == 7
        assert model["require_citations"] is True
        assert model["ocr_enabled"] is False
        assert "snapshot-secret" not in json.dumps(state)
        service.settings = configuration.model_copy(update={
            "rag_hybrid_enabled": False, "rag_lexical_max_chunks": 999,
            "rag_require_citations": False,
        })
    finally:
        release.set()
    assert wait_for_run(client, headers, first["id"])["status"] == "COMPLETED"
    assert wait_for_run(client, headers, second["id"])["status"] == "COMPLETED"
    assert observed == [{
        "hybrid_enabled": True, "lexical_max_chunks": 7,
        "require_citations": True, "ocr_enabled": False,
    }] * 2
