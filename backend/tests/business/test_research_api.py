"""Research HTTP contract against isolated SQL, real PDFs and local job storage."""

import csv
import io
import json
import time
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from pydantic import SecretStr

from app.core.enums import DocumentProcessingStatus, DocumentVisibility
from app.models import Document


PREFIX = "/api/v1/research"
COLUMNS = (
    "question_id", "question", "reference_answer", "expected_document_id",
    "expected_document_name", "expected_page_number", "question_type", "notes",
)


@pytest.fixture
def settings(settings, tmp_path):
    return settings.model_copy(update={
        "research_storage_path": tmp_path / "research",
        "openai_api_key": SecretStr(""),
    })


@pytest.fixture
def documents(db, accounts, settings, pdf_bytes):
    def add(name="Giáo trình AI.pdf", status=DocumentProcessingStatus.READY, path=None):
        identifier = uuid4()
        stored = f"{identifier}.pdf"
        file_path = path or settings.upload_directory / stored
        file_path.parent.mkdir(parents=True, exist_ok=True)
        file_path.write_bytes(pdf_bytes)
        document = Document(
            id=identifier, uploader_id=accounts["student"].id,
            file_name=name, stored_file_name=stored, file_path=str(file_path),
            mime_type="application/pdf", file_size=len(pdf_bytes),
            visibility=DocumentVisibility.PRIVATE, processing_status=status,
        )
        db.add(document)
        db.commit()
        return document

    return add


def create_dataset(client, headers, *documents):
    response = client.post(PREFIX + "/datasets", headers=headers["admin"], json={
        "name": "Bộ câu hỏi thử nghiệm", "document_ids": [str(d.id) for d in documents],
    })
    assert response.status_code == 201, response.text
    return response.json()


def question(document, **updates):
    return {
        "question_id": "Q1", "question": "AI sử dụng dữ liệu như thế nào?",
        "reference_answer": "AI sử dụng dữ liệu để học.",
        "expected_document_id": str(document.id),
        "expected_document_name": document.file_name, "expected_page_number": "1",
        "question_type": "FACTUAL", "notes": "Nhãn do người soạn.", **updates,
    }


def save_questions(client, headers, dataset, rows):
    response = client.put(
        f"{PREFIX}/datasets/{dataset['id']}/questions", headers=headers["admin"],
        json={"questions": rows, "expected_revision": dataset["revision"]},
    )
    assert response.status_code == 200, response.text
    return response.json()


def csv_bytes(rows, *, bom=False, columns=COLUMNS):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=columns)
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8-sig" if bom else "utf-8")


def import_questions(client, headers, dataset, content):
    return client.post(
        f"{PREFIX}/datasets/{dataset['id']}/questions/import", headers=headers["admin"],
        data={"expected_revision": str(dataset["revision"])},
        files={"file": ("questions.csv", content, "text/csv")},
    )


ENDPOINTS = [
    ("GET", "/documents"), ("GET", "/configs"), ("GET", "/datasets"),
    ("POST", "/datasets"), ("GET", "/datasets/{id}"),
    ("PUT", "/datasets/{id}/questions"),
    ("POST", "/datasets/{id}/questions/import"),
    ("POST", "/datasets/{id}/validate"),
    ("GET", "/datasets/{id}/questions.csv"), ("GET", "/runs"),
    ("POST", "/runs"), ("GET", "/runs/{id}"),
    ("GET", "/runs/{id}/results"), ("PUT", "/runs/{id}/scores/Q1"),
    ("GET", "/runs/{id}/artifacts/questions.csv"),
    ("GET", "/runs/{id}/documents/{id}/file"),
]


@pytest.mark.parametrize("method,path", ENDPOINTS)
@pytest.mark.parametrize("role,status", [(None, 401), ("student", 403), ("lecturer", 403)])
def test_every_research_endpoint_requires_admin(client, headers, method, path, role, status):
    response = client.request(
        method, PREFIX + path.format(id=uuid4()),
        headers=headers[role] if role else {},
    )
    assert response.status_code == status, response.text


def test_ready_documents_expose_original_names_and_pdf_metadata(client, headers, documents):
    ready = documents()
    documents("unfinished.pdf", DocumentProcessingStatus.PROCESSING)
    documents("failed.pdf", DocumentProcessingStatus.FAILED)
    response = client.get(PREFIX + "/documents", headers=headers["admin"])
    assert response.status_code == 200, response.text
    assert response.json() == [{
        "id": str(ready.id), "file_name": "Giáo trình AI.pdf",
        "subject_id": None, "subject_name": None, "visibility": "PRIVATE",
        "uploader_id": str(ready.uploader_id), "page_count": 1,
        "file_size": ready.file_size,
    }]
    assert ready.stored_file_name != ready.file_name


def test_dataset_persists_selected_corpus_and_empty_validation(client, headers, documents):
    document = documents()
    dataset = create_dataset(client, headers, document)
    UUID(dataset["id"])
    assert dataset["document_ids"] == [str(document.id)]
    assert dataset["questions"] == []
    assert dataset["validation"]["valid"] is False
    response = client.get(f"{PREFIX}/datasets/{dataset['id']}", headers=headers["admin"])
    assert response.json() == dataset
    assert dataset in client.get(PREFIX + "/datasets", headers=headers["admin"]).json()


@pytest.mark.parametrize("selection", ["missing", "not_ready", "empty"])
def test_dataset_rejects_unavailable_or_empty_corpus(client, headers, documents, selection):
    identifier = str(uuid4())
    if selection == "not_ready":
        identifier = str(documents(status=DocumentProcessingStatus.PROCESSING).id)
    response = client.post(PREFIX + "/datasets", headers=headers["admin"], json={
        "name": "Invalid corpus", "document_ids": [] if selection == "empty" else [identifier],
    })
    assert response.status_code in (400, 422), response.text
    assert client.get(PREFIX + "/datasets", headers=headers["admin"]).json() == []


def test_csv_import_resolves_unique_original_filename_and_preserves_quoted_text(
    client, headers, documents,
):
    document = documents()
    dataset = create_dataset(client, headers, document)
    row = question(document, expected_document_id="", notes='Dòng 1, "ghi chú"\nDòng 2')
    response = import_questions(client, headers, dataset, csv_bytes([row], bom=True))
    assert response.status_code == 200, response.text
    imported = response.json()
    assert imported["questions"][0]["expected_document_id"] == str(document.id)
    assert imported["questions"][0]["notes"] == row["notes"]
    assert imported["validation"]["valid"] is True
    assert imported["validation"]["valid_rows"] == 1


def test_ambiguous_original_filename_stays_invalid_until_editor_supplies_id(
    client, headers, documents,
):
    first, second = documents(), documents()
    dataset = create_dataset(client, headers, first, second)
    row = question(first, expected_document_id="")
    response = import_questions(client, headers, dataset, csv_bytes([row]))
    assert response.status_code == 200, response.text
    imported = response.json()
    assert not imported["questions"][0]["expected_document_id"]
    assert imported["validation"]["invalid_rows"] == 1
    assert imported["validation"]["errors"]
    corrected = save_questions(client, headers, imported, [question(second)])
    assert corrected["validation"]["valid"] is True


@pytest.mark.parametrize("updates,field", [
    ({"expected_document_id": str(uuid4())}, "expected_document_id"),
    ({"expected_document_name": "incorrect.pdf"}, "expected_document_name"),
    ({"expected_page_number": "2"}, "expected_page_number"),
    ({"expected_page_number": "-1"}, "expected_page_number"),
    ({"question_type": "INVENTED"}, "question_type"),
    ({"reference_answer": " "}, "reference_answer"),
])
def test_invalid_rows_are_retained_with_field_errors(client, headers, documents, updates, field):
    document = documents()
    dataset = create_dataset(client, headers, document)
    row = question(document, **updates)
    saved = save_questions(client, headers, dataset, [row])
    assert saved["questions"] == [row]
    assert saved["validation"]["valid"] is False
    assert saved["validation"]["invalid_rows"] == 1
    assert any(e["field"] == field and e["question_id"] == "Q1" for e in saved["validation"]["errors"])


def test_question_source_must_be_in_selected_corpus(client, headers, documents):
    selected, unselected = documents(), documents("Other.pdf")
    dataset = create_dataset(client, headers, selected)
    saved = save_questions(client, headers, dataset, [question(unselected)])
    assert saved["validation"]["valid"] is False
    assert any(e["field"] == "expected_document_id" for e in saved["validation"]["errors"])


@pytest.mark.parametrize("field", [column for column in COLUMNS if column != "expected_page_number"])
@pytest.mark.parametrize("value", [None, 17])
def test_raw_text_cells_are_normalized_for_editable_drafts(
    client, headers, documents, field, value,
):
    """JSON drafts must have the same text-cell types as imported CSV rows."""
    document = documents()
    dataset = create_dataset(client, headers, document)
    saved = save_questions(client, headers, dataset, [question(document, **{field: value})])
    expected = "" if value is None else str(value)
    # Missing source names are filled from the selected, valid source ID.
    if field == "expected_document_name" and value is None:
        expected = document.file_name
    if field == "expected_document_id" and value is None:
        expected = str(document.id)
    assert saved["questions"][0][field] == expected
    assert all(
        isinstance(saved["questions"][0][column], str)
        for column in COLUMNS if column != "expected_page_number"
    )
    loaded = client.get(f"{PREFIX}/datasets/{dataset['id']}", headers=headers["admin"])
    assert loaded.json()["questions"] == saved["questions"]
    if field == "question" and value is None:
        assert saved["validation"]["valid"] is False
        assert any(error["field"] == "question" for error in saved["validation"]["errors"])


def test_duplicate_question_ids_are_validation_errors(client, headers, documents):
    document = documents()
    dataset = create_dataset(client, headers, document)
    saved = save_questions(client, headers, dataset, [question(document), question(document)])
    assert saved["validation"]["valid"] is False
    assert any(e["field"] == "question_id" for e in saved["validation"]["errors"])


def test_stale_edits_and_imports_do_not_overwrite_newer_questions(client, headers, documents):
    document = documents()
    initial = create_dataset(client, headers, document)
    saved = save_questions(client, headers, initial, [question(document)])
    assert saved["revision"] > initial["revision"]
    response = client.put(f"{PREFIX}/datasets/{initial['id']}/questions", headers=headers["admin"], json={
        "questions": [], "expected_revision": initial["revision"],
    })
    assert response.status_code == 409, response.text
    assert import_questions(client, headers, initial, csv_bytes([])).status_code == 409
    current = client.get(f"{PREFIX}/datasets/{initial['id']}", headers=headers["admin"]).json()
    assert current["questions"] == saved["questions"]
    assert current["revision"] == saved["revision"]


def test_official_csv_export_has_exact_columns_and_round_trips_text(client, headers, documents):
    document = documents()
    dataset = create_dataset(client, headers, document)
    row = question(document, notes='Trích dẫn, "đúng"\nvà dòng hai')
    saved = save_questions(client, headers, dataset, [row])
    response = client.get(f"{PREFIX}/datasets/{saved['id']}/questions.csv", headers=headers["admin"])
    assert response.status_code == 200, response.text
    reader = csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"), newline=""))
    assert reader.fieldnames == list(COLUMNS)
    assert list(reader) == [row]


@pytest.mark.parametrize("content", [
    b"question_id,question\nQ1,Missing columns\n",
    (",".join(COLUMNS) + ",surprise\n").encode(),
    (",".join(COLUMNS) + ",question_id\n").encode(),
    (",".join(COLUMNS) + "\nQ1,too,few\n").encode(),
])
def test_structurally_invalid_csv_does_not_replace_questions(client, headers, documents, content):
    document = documents()
    dataset = save_questions(client, headers, create_dataset(client, headers, document), [question(document)])
    response = import_questions(client, headers, dataset, content)
    assert response.status_code in (400, 422), response.text
    current = client.get(f"{PREFIX}/datasets/{dataset['id']}", headers=headers["admin"]).json()
    assert current["questions"] == dataset["questions"]
    assert current["revision"] == dataset["revision"]


def test_validate_rechecks_live_pdf_instead_of_trusting_cached_success(client, headers, documents):
    document = documents()
    dataset = save_questions(client, headers, create_dataset(client, headers, document), [question(document)])
    assert dataset["validation"]["valid"] is True
    Path(document.file_path).unlink()
    response = client.post(f"{PREFIX}/datasets/{dataset['id']}/validate", headers=headers["admin"])
    assert response.status_code == 200, response.text
    assert response.json()["validation"]["valid"] is False
    assert response.json()["validation"]["errors"]


def test_research_corpus_rejects_file_outside_upload_storage(client, headers, documents, tmp_path):
    escaped = documents(path=tmp_path / "outside.pdf")
    response = client.post(PREFIX + "/datasets", headers=headers["admin"], json={
        "name": "Unsafe source", "document_ids": [str(escaped.id)],
    })
    if response.status_code == 201:
        dataset = save_questions(client, headers, response.json(), [question(escaped)])
        assert dataset["validation"]["valid"] is False
    else:
        assert response.status_code in (400, 422), response.text


def test_retrieval_requires_valid_dataset_and_known_selected_configs(client, headers, documents):
    document = documents()
    dataset = create_dataset(client, headers, document)
    configs = client.get(PREFIX + "/configs", headers=headers["admin"])
    assert configs.status_code == 200, configs.text
    assert configs.json()
    config_id = configs.json()[0]["experiment_id"]
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": "RETRIEVAL", "experiment_ids": [config_id],
    })
    assert response.status_code in (400, 422), response.text
    dataset = save_questions(client, headers, dataset, [question(document)])
    for payload in (
        {"kind": "RETRIEVAL", "experiment_ids": []},
        {"kind": "RETRIEVAL", "experiment_ids": ["unknown-config"]},
    ):
        response = client.post(PREFIX + "/runs", headers=headers["admin"], json={"dataset_id": dataset["id"], **payload})
        assert response.status_code in (400, 422), response.text
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": str(uuid4()), "kind": "RETRIEVAL", "experiment_ids": [config_id],
    })
    assert response.status_code in (400, 404, 422), response.text
    assert client.get(PREFIX + "/runs", headers=headers["admin"]).json() == []


@pytest.mark.parametrize("kind", ["GENERATION", "OUT_OF_SCOPE"])
def test_paid_runs_require_explicit_config_completed_source_and_key(client, headers, documents, kind):
    document = documents()
    rows = [question(document), question(document, question_id="OOS1", question_type="OUT_OF_SCOPE",
        expected_document_id="", expected_document_name="", expected_page_number="")]
    dataset = save_questions(client, headers, create_dataset(client, headers, document), rows)
    configs = client.get(PREFIX + "/configs", headers=headers["admin"])
    assert configs.status_code == 200, configs.text
    config = configs.json()[0]["experiment_id"]
    for extra in ({}, {"experiment_id": config}, {"experiment_id": config, "source_run_id": str(uuid4())}):
        response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
            "dataset_id": dataset["id"], "kind": kind, **extra,
        })
        assert response.status_code in (400, 404, 422), response.text
    assert client.get(PREFIX + "/runs", headers=headers["admin"]).json() == []


@pytest.fixture
def research_worker(client, settings, request):
    """Replace only expensive research execution, retaining real persistence/queueing."""
    from app.services.research_service import ResearchService

    def execute(configuration, run_directory):
        # Exercise the documented filesystem boundary rather than accepting a
        # worker call with missing inputs or live ORM objects.
        run_directory = Path(run_directory)
        run = json.loads((run_directory / "run.json").read_text())
        assert (run_directory / "questions.csv").is_file()
        assert (run_directory / "experiments.json").is_file()
        assert run["documents"]
        for document in run["documents"]:
            relative = Path(document["relative_file_path"])
            assert not relative.is_absolute()
            corpus_file = (run_directory / relative).resolve()
            assert corpus_file.is_relative_to(run_directory.resolve())
            assert corpus_file.name == document["document_name"]
            assert corpus_file.read_bytes().startswith(b"%PDF")
        results = run_directory / "results"
        results.mkdir(exist_ok=True)
        (results / "generation_summary.json").write_text('{"measured":true}', encoding="utf-8")
        return {
            "retrieval": [], "ranking": [], "generation": [], "out_of_scope_results": [],
            "manual_scores": {"revision": 0, "rows": [], "summary": None},
            "citation": None, "out_of_scope": None, "performance": None,
            "artifacts": ["generation_summary.json"], "model_information": {},
        }

    existing = getattr(client.app.state, "research_service", None)
    if existing is not None:
        existing.close()
    if getattr(request, "param", None) == "configured":
        settings = settings.model_copy(update={"openai_api_key": SecretStr("test-key-never-sent")})
        client.app.state.settings = settings
    service = ResearchService(settings, worker=execute)
    client.app.state.research_service = service
    yield service
    service.close()


def wait_for_run(client, headers, identifier):
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        response = client.get(f"{PREFIX}/runs/{identifier}", headers=headers["admin"])
        assert response.status_code == 200, response.text
        run = response.json()
        if run["status"] in ("COMPLETED", "FAILED"):
            return run
        time.sleep(0.01)
    pytest.fail("Research worker did not reach a terminal state")


def completed_retrieval(client, headers, documents):
    document = documents()
    dataset = save_questions(client, headers, create_dataset(client, headers, document), [
        question(document),
        question(document, question_id="OOS1", question_type="OUT_OF_SCOPE",
            expected_document_id="", expected_document_name="", expected_page_number=""),
    ])
    configs = client.get(PREFIX + "/configs", headers=headers["admin"]).json()
    config = configs[0]["experiment_id"]
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": "RETRIEVAL", "experiment_ids": [config],
    })
    assert response.status_code == 202, response.text
    run = wait_for_run(client, headers, response.json()["id"])
    assert run["status"] == "COMPLETED", run
    return document, dataset, config, run


def test_retrieval_job_snapshots_original_filename_and_returns_persisted_results(
    client, headers, documents, research_worker, settings,
):
    document, dataset, config, run = completed_retrieval(client, headers, documents)
    assert run["dataset_id"] == dataset["id"]
    assert run["dataset_revision"] == dataset["revision"]
    assert run["experiment_ids"] == [config]
    assert run["finished_at"] is not None
    assert run["error"] is None
    run_directory = settings.research_storage_path / "runs" / run["id"]
    snapshot = run_directory / "corpus" / str(document.id) / document.file_name
    assert snapshot.read_bytes() == Path(document.file_path).read_bytes()
    assert not (run_directory / "corpus" / str(document.id) / document.stored_file_name).exists()
    Path(document.file_path).unlink()
    assert snapshot.is_file()
    assert (run_directory / "result.json").is_file()
    response = client.get(f"{PREFIX}/runs/{run['id']}/results", headers=headers["admin"])
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["run"]["id"] == run["id"]
    assert result["artifacts"] == ["generation_summary.json"]
    assert result["generation"] == []
    assert result["citation"] is None
    assert str(settings.research_storage_path) not in response.text


def test_only_allowlisted_artifacts_are_downloadable(client, headers, documents, research_worker):
    _, _, _, run = completed_retrieval(client, headers, documents)
    base = f"{PREFIX}/runs/{run['id']}/artifacts/"
    response = client.get(base + "generation_summary.json", headers=headers["admin"])
    assert response.status_code == 200, response.text
    assert response.json() == {"measured": True}
    for name in ("run.json", "questions.csv", "result.json", "%2e%2e%2frun.json", "..%5crun.json"):
        denied = client.get(base + name, headers=headers["admin"])
        assert denied.status_code in (400, 404, 422), denied.text
    assert client.get(base + "generation_summary.json", headers=headers["student"]).status_code == 403


@pytest.mark.parametrize("kind", ["GENERATION", "OUT_OF_SCOPE"])
def test_missing_api_key_rejects_paid_job_before_persistence(
    client, headers, documents, research_worker, kind,
):
    _, dataset, config, run = completed_retrieval(client, headers, documents)
    before = client.get(PREFIX + "/runs", headers=headers["admin"]).json()
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": kind,
        "experiment_id": config, "source_run_id": run["id"],
    })
    assert response.status_code in (400, 422), response.text
    assert client.get(PREFIX + "/runs", headers=headers["admin"]).json() == before


@pytest.mark.parametrize("research_worker", ["configured"], indirect=True)
@pytest.mark.parametrize("kind", ["GENERATION", "OUT_OF_SCOPE"])
def test_paid_job_requires_explicit_config_measured_in_completed_source(
    client, headers, documents, research_worker, kind,
):
    _, dataset, config, source = completed_retrieval(client, headers, documents)
    configs = client.get(PREFIX + "/configs", headers=headers["admin"]).json()
    other = next(item["experiment_id"] for item in configs if item["experiment_id"] != config)
    before = client.get(PREFIX + "/runs", headers=headers["admin"]).json()
    for extra in (
        {"source_run_id": source["id"]},
        {"experiment_id": config},
        {"source_run_id": str(uuid4()), "experiment_id": config},
        {"source_run_id": source["id"], "experiment_id": other},
    ):
        response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
            "dataset_id": dataset["id"], "kind": kind, **extra,
        })
        assert response.status_code in (400, 404, 422), response.text
    assert client.get(PREFIX + "/runs", headers=headers["admin"]).json() == before

    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": kind,
        "source_run_id": source["id"], "experiment_id": config,
    })
    assert response.status_code == 202, response.text
    run = wait_for_run(client, headers, response.json()["id"])
    assert run["status"] == "COMPLETED", run
    assert run["experiment_id"] == config
    assert run["source_run_id"] == source["id"]
    assert run["id"] != source["id"]


def test_frozen_pdf_route_keeps_snapshot_after_live_upload_is_deleted(
    client, headers, documents, research_worker,
):
    document, _, _, run = completed_retrieval(client, headers, documents)
    original = Path(document.file_path).read_bytes()
    Path(document.file_path).unlink()
    response = client.get(
        f"{PREFIX}/runs/{run['id']}/documents/{document.id}/file", headers=headers["admin"],
    )
    assert response.status_code == 200, response.text
    assert response.content == original
    assert response.headers["content-type"].startswith("application/pdf")
    assert client.get(
        f"{PREFIX}/runs/{run['id']}/documents/{uuid4()}/file", headers=headers["admin"],
    ).status_code == 404


def test_validation_without_changes_preserves_revision(client, headers, documents):
    document = documents()
    dataset = save_questions(client, headers, create_dataset(client, headers, document), [question(document)])
    response = client.post(f"{PREFIX}/datasets/{dataset['id']}/validate", headers=headers["admin"])
    assert response.status_code == 200, response.text
    assert response.json()["validation"]["valid"] is True
    assert response.json()["revision"] == dataset["revision"]


@pytest.mark.parametrize("research_worker", ["configured"], indirect=True)
@pytest.mark.parametrize("kind", ["GENERATION", "OUT_OF_SCOPE"])
def test_paid_run_uses_frozen_corpus_after_original_file_removed(
    client, headers, documents, research_worker, kind,
):
    document, dataset, config, source = completed_retrieval(client, headers, documents)
    Path(document.file_path).unlink()
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": kind,
        "experiment_id": config, "source_run_id": source["id"],
    })
    assert response.status_code == 202, response.text
    assert wait_for_run(client, headers, response.json()["id"])["status"] == "COMPLETED"


@pytest.mark.parametrize("research_worker", ["configured"], indirect=True)
@pytest.mark.parametrize("changed_file", ["questions.csv", "experiments.json"])
def test_paid_run_rejects_changed_parent_inputs_before_queueing(
    client, headers, documents, research_worker, changed_file,
):
    _, dataset, config, source = completed_retrieval(client, headers, documents)
    directory = research_worker.repository.run_path(source["id"])
    if changed_file.endswith("csv"):
        with (directory / changed_file).open("ab") as stream:
            stream.write(b"\n")
    else:
        path = directory / changed_file
        payload = json.loads(path.read_text())
        payload[0]["top_k"] = 10
        path.write_text(json.dumps(payload), encoding="utf-8")
    response = client.post(PREFIX + "/runs", headers=headers["admin"], json={
        "dataset_id": dataset["id"], "kind": "GENERATION",
        "experiment_id": config, "source_run_id": source["id"],
    })
    assert response.status_code in (400, 409, 422), response.text
    assert len(client.get(PREFIX + "/runs", headers=headers["admin"]).json()) == 1
