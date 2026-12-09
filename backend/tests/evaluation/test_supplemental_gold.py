"""Supplemental labels are draft copies, never new research measurements."""

import csv
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import pytest

from app.evaluation.dataset_loader import CSV_COLUMNS
from tests.evaluation.test_metrics import candidate


@pytest.fixture
def dataset(tmp_path):
    path = tmp_path / "questions.csv"
    rows = [
        ["Q1", "Một ý?", "Nhãn có sẵn.", "doc-a", "A.pdf", "2", "FACTUAL", ""],
        ["Q2", "Hai ý?", "Nhãn có sẵn.", "doc-b", "B.pdf", "5", "SYNTHESIS", ""],
        ["Q3", "Ngoài phạm vi?", "Không đủ căn cứ.", "", "", "", "OUT_OF_SCOPE", ""],
    ]
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(CSV_COLUMNS)
        writer.writerows(rows)
    return path


def prepare(dataset, tmp_path):
    from app.evaluation.supplemental_gold import prepare_supplemental_gold

    output = tmp_path / "supplemental.json"
    prepare_supplemental_gold(dataset, output)
    return output


def test_preparation_copies_existing_labels_without_changing_csv_or_claiming_review(dataset, tmp_path):
    original = dataset.read_bytes()
    output = prepare(dataset, tmp_path)
    data = json.loads(output.read_text())
    assert dataset.read_bytes() == original
    assert data["dataset_sha256"] == hashlib.sha256(original).hexdigest()
    assert data["schema_version"] == "supplemental-gold-sources-v1"
    assert data["origin"] == "ASSISTANT_DERIVED_NOT_APPROVED"
    assert data["reviewer_name"] is None
    assert data["reviewed_at"] is None
    assert data["questions"] == [
        {"question_id": "Q1", "question_type": "FACTUAL", "sources": [{"document_id": "doc-a", "page_number": 2}]},
        {"question_id": "Q2", "question_type": "SYNTHESIS", "sources": [{"document_id": "doc-b", "page_number": 5}]},
        {"question_id": "Q3", "question_type": "OUT_OF_SCOPE", "sources": []},
    ]


def test_validator_accepts_multiple_distinct_original_document_page_pairs(dataset, tmp_path):
    from app.evaluation.supplemental_gold import load_supplemental_gold

    output = prepare(dataset, tmp_path)
    data = json.loads(output.read_text())
    data["questions"][1]["sources"].append({"document_id": "doc-a", "page_number": 3})
    output.write_text(json.dumps(data))
    loaded = load_supplemental_gold(dataset, output)
    assert [(source.document_id, source.page_number) for source in loaded.questions[1].sources] == [
        ("doc-b", 5), ("doc-a", 3),
    ]


@pytest.mark.parametrize("tamper", [
    "unknown-question", "missing-question", "duplicate-question", "changed-type", "unknown-document",
    "filename-as-id", "zero-page", "bool-page", "fraction-page", "string-page", "oos-source",
    "empty-in-scope", "duplicate-source", "approved-origin", "reviewer", "date", "extra-field",
])
def test_validator_rejects_unbound_malformed_or_falsely_approved_labels(dataset, tmp_path, tamper):
    from app.evaluation.supplemental_gold import load_supplemental_gold

    output = prepare(dataset, tmp_path)
    data = json.loads(output.read_text())
    row = data["questions"][0]
    if tamper == "unknown-question":
        row["question_id"] = "Q-extra"
    elif tamper == "missing-question":
        data["questions"].pop()
    elif tamper == "duplicate-question":
        data["questions"].append(row)
    elif tamper == "changed-type":
        row["question_type"] = "OUT_OF_SCOPE"
    elif tamper in {"unknown-document", "filename-as-id"}:
        row["sources"][0]["document_id"] = "unknown" if tamper == "unknown-document" else "A.pdf"
    elif tamper in {"zero-page", "bool-page", "fraction-page", "string-page"}:
        row["sources"][0]["page_number"] = {
            "zero-page": 0, "bool-page": True, "fraction-page": 2.5, "string-page": "2",
        }[tamper]
    elif tamper == "oos-source":
        data["questions"][2]["sources"] = row["sources"]
    elif tamper == "empty-in-scope":
        row["sources"] = []
    elif tamper == "duplicate-source":
        row["sources"].append(row["sources"][0])
    elif tamper == "approved-origin":
        data["origin"] = "HUMAN_APPROVED"
    elif tamper == "reviewer":
        data["reviewer_name"] = "Invented reviewer"
    elif tamper == "date":
        data["reviewed_at"] = "2026-10-23"
    else:
        row["accuracy"] = 1
    output.write_text(json.dumps(data))
    with pytest.raises(ValueError):
        load_supplemental_gold(dataset, output)


def test_validator_rejects_later_csv_changes_even_with_identical_question_ids(dataset, tmp_path):
    from app.evaluation.supplemental_gold import load_supplemental_gold

    output = prepare(dataset, tmp_path)
    dataset.write_bytes(dataset.read_bytes().replace("Một ý?".encode(), "Ý đã sửa?".encode()))
    with pytest.raises(ValueError, match="hash|SHA|changed"):
        load_supplemental_gold(dataset, output)


def test_prepare_never_overwrites_review_work_or_official_csv(dataset, tmp_path):
    from app.evaluation.supplemental_gold import prepare_supplemental_gold

    output = prepare(dataset, tmp_path)
    original = output.read_bytes()
    with pytest.raises(FileExistsError):
        prepare_supplemental_gold(dataset, output)
    assert output.read_bytes() == original
    csv_original = dataset.read_bytes()
    with pytest.raises(FileExistsError):
        prepare_supplemental_gold(dataset, dataset)
    assert dataset.read_bytes() == csv_original


def test_coverage_counts_distinct_document_pages_and_top_k_positions():
    from app.evaluation.metrics import gold_source_coverage

    chunks = [candidate("doc-a", 2, 1), candidate("doc-a", 2, 2),
              candidate("doc-b", 5, 3), candidate("doc-a", 3, 4)]
    gold = [("doc-a", 2), ("doc-b", 5), ("doc-a", 3), ("doc-a", 2)]
    assert gold_source_coverage(chunks, gold) == 1.0
    assert gold_source_coverage(chunks, gold, k=2) == pytest.approx(1 / 3)
    assert gold_source_coverage(chunks, gold, k=3) == pytest.approx(2 / 3)
    assert gold_source_coverage([], gold) == 0.0
    assert gold_source_coverage(chunks, []) is None


def test_coverage_uses_document_id_and_page_never_filename_or_stored_rank():
    from app.evaluation.metrics import gold_source_coverage

    chunks = [candidate("wrong", 2, 99, name="A.pdf"), candidate("doc-a", 9, 1, name="A.pdf"),
              candidate("doc-a", 2, 50, name="renamed.pdf")]
    assert gold_source_coverage(chunks, [("doc-a", 2)], k=2) == 0.0
    assert gold_source_coverage(chunks, [("doc-a", 2)], k=3) == 1.0


@pytest.mark.parametrize("gold,k", [
    ([("", 1)], None), ([("doc", 0)], None), ([("doc", True)], None),
    ([("doc", 2.5)], None), ([("doc", "2")], None), ([("doc", 1)], 0),
    ([("doc", 1)], True), ([("doc", 1)], 1.5),
])
def test_coverage_rejects_invalid_source_labels_and_cutoffs(gold, k):
    from app.evaluation.metrics import gold_source_coverage

    with pytest.raises(ValueError):
        gold_source_coverage([], gold, k=k)


def test_prepare_validate_cli_only_creates_a_draft_sidecar(dataset, tmp_path):
    script = Path(__file__).resolve().parents[2] / "scripts/supplemental_gold_sources.py"
    output = tmp_path / "cli.json"
    created = subprocess.run(
        [sys.executable, str(script), "prepare", "--dataset", str(dataset), "--output", str(output)],
        capture_output=True, text=True, check=False,
    )
    assert created.returncode == 0, created.stderr
    assert "ASSISTANT_DERIVED_NOT_APPROVED" in created.stdout
    checked = subprocess.run(
        [sys.executable, str(script), "validate", "--dataset", str(dataset), "--sidecar", str(output)],
        capture_output=True, text=True, check=False,
    )
    assert checked.returncode == 0, checked.stderr
    assert "structure" in checked.stdout.lower()
    assert sorted(path.name for path in tmp_path.iterdir()) == ["cli.json", "questions.csv"]
