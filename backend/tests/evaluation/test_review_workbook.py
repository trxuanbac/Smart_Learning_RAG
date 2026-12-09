"""Temporary fixture review packets never count as research or human judgments."""

import csv
import hashlib
import importlib
import json
from pathlib import Path

import pytest

from app.evaluation.dataset_loader import CSV_COLUMNS


def fixture_inputs(tmp_path: Path) -> tuple[Path, Path]:
    dataset = tmp_path / "questions.csv"
    values = [
        (
            "Q1",
            '=HYPERLINK("https://example.invalid")',
            "RAM có dữ liệu tạm thời.",
            "doc-1",
            "Mạng.pdf",
            "2",
            "FACTUAL",
            "",
        ),
        ("Q2", "Nội dung ngoài phạm vi?", "Không đủ thông tin.", "", "", "", "OUT_OF_SCOPE", ""),
    ]
    records = [dict(zip(CSV_COLUMNS, row, strict=True)) for row in values]
    with dataset.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        writer.writerows(records)
    review = {
        "dataset_sha256": hashlib.sha256(dataset.read_bytes()).hexdigest(),
        "question_count": 2,
        "annotation_status": "ASSISTANT_SOURCE_REVIEWED",
        "independent_human_review": "NOT_RECORDED",
        "documents": [{"document_id": "doc-1", "document_name": "Mạng.pdf", "sha256": "a" * 64}],
        "questions": [
            {
                "question_id": "Q1",
                "question_type": "FACTUAL",
                "question": records[0]["question"],
                "reference_answer": records[0]["reference_answer"],
                "gold_source": {
                    "document_id": "doc-1",
                    "document_name": "Mạng.pdf",
                    "page_number": 2,
                    "evidence_excerpt": "Tiếng Việt <script>alert(1)</script> & RAM",
                },
                "reason": "Đối chiếu của trợ lý.",
                "answer_review_points": ["Giữ đúng tiếng Việt."],
            },
            {
                "question_id": "Q2",
                "question_type": "OUT_OF_SCOPE",
                "question": records[1]["question"],
                "reference_answer": records[1]["reference_answer"],
                "gold_source": None,
                "reason": "Không có thông tin yêu cầu trong corpus.",
                "answer_review_points": ["Kiểm tra cả hai PDF."],
            },
        ],
    }
    source = tmp_path / "review.json"
    source.write_text(json.dumps(review, ensure_ascii=False), encoding="utf-8")
    return dataset, source


def build(dataset: Path, source: Path, output: Path) -> dict[str, object]:
    module = importlib.import_module("app.evaluation.review_workbook")
    return module.build_question_review_workbook(dataset, source, output)


def test_exports_all_questions_without_fabricating_human_review(tmp_path: Path) -> None:
    dataset, source = fixture_inputs(tmp_path)
    before = dataset.read_bytes()
    output = tmp_path / "workbook"
    result = build(dataset, source, output)
    rows = list(csv.DictReader((output / "question_review.csv").open(encoding="utf-8-sig")))
    assert {row["question_id"] for row in rows} == {"Q1", "Q2"}
    assert all(
        not row[key]
        for row in rows
        for key in ("review_status", "reviewer_name", "reviewed_at", "review_notes")
    )
    assert result["independent_human_review"] == "NOT_RECORDED"
    assert dataset.read_bytes() == before
    html = (output / "question_review.html").read_text()
    assert 'id="question-Q1"' in html and 'id="question-Q2"' in html
    assert "Mạng.pdf" in html and "Trang PDF 2" in html
    assert "Không có trang nguồn chuẩn" in html


def test_escapes_pdf_evidence_and_spreadsheet_formulas(tmp_path: Path) -> None:
    dataset, source = fixture_inputs(tmp_path)
    output = tmp_path / "workbook"
    build(dataset, source, output)
    html = (output / "question_review.html").read_text()
    assert "<script>" not in html
    assert "&lt;script&gt;alert(1)&lt;/script&gt; &amp; RAM" in html
    row = next(csv.DictReader((output / "question_review.csv").open(encoding="utf-8-sig")))
    assert row["question"].startswith("'=HYPERLINK")


@pytest.mark.parametrize("change", ["hash", "answer", "page", "document", "missing", "duplicate"])
def test_rejects_mixed_or_modified_evidence_before_publishing(tmp_path: Path, change: str) -> None:
    dataset, source = fixture_inputs(tmp_path)
    review = json.loads(source.read_text())
    if change == "hash":
        review["dataset_sha256"] = "0" * 64
    elif change == "answer":
        review["questions"][0]["reference_answer"] = "Khác đáp án đóng băng."
    elif change == "page":
        review["questions"][0]["gold_source"]["page_number"] = 3
    elif change == "document":
        review["questions"][0]["gold_source"]["document_id"] = "doc-2"
    elif change == "missing":
        review["questions"].pop()
    else:
        review["questions"][1] = review["questions"][0]
    source.write_text(json.dumps(review), encoding="utf-8")
    output = tmp_path / "workbook"
    with pytest.raises(ValueError):
        build(dataset, source, output)
    assert not output.exists()


def test_preserves_existing_review_workbook(tmp_path: Path) -> None:
    dataset, source = fixture_inputs(tmp_path)
    output = tmp_path / "workbook"
    build(dataset, source, output)
    csv_path = output / "question_review.csv"
    csv_path.write_text("An actual review must be preserved.")
    with pytest.raises(ValueError):
        build(dataset, source, output)
    assert csv_path.read_text() == "An actual review must be preserved."


@pytest.mark.parametrize(
    "change",
    [
        "root",
        "documents_missing",
        "document_name",
        "digest",
        "duplicate_document",
        "bad_id",
        "bad_points",
    ],
)
def test_rejects_malformed_or_unbound_corpus_records(tmp_path: Path, change: str) -> None:
    dataset, source = fixture_inputs(tmp_path)
    review = json.loads(source.read_text())
    if change == "root":
        review = []
    elif change == "documents_missing":
        review["documents"] = []
    elif change == "document_name":
        review["documents"][0]["document_name"] = "Khác.pdf"
    elif change == "digest":
        review["documents"][0]["sha256"] = "invalid"
    elif change == "duplicate_document":
        review["documents"].append(review["documents"][0])
    elif change == "bad_id":
        review["questions"][0]["question_id"] = ["invalid"]
    else:
        review["questions"][0]["answer_review_points"] = "<script>not a list</script>"
    source.write_text(json.dumps(review), encoding="utf-8")
    with pytest.raises(ValueError):
        build(dataset, source, tmp_path / "packet")


def test_publishes_recorded_pdf_hashes_and_checks_protocol_reference(tmp_path: Path) -> None:
    dataset, source = fixture_inputs(tmp_path)
    source_before = source.read_bytes()
    output = tmp_path / "packet"
    result = build(dataset, source, output)
    assert result["document_sha256"] == {"doc-1": "a" * 64}
    assert "a" * 64 in (output / "question_review.html").read_text()
    for name, digest in result["artifact_sha256"].items():
        assert hashlib.sha256((output / name).read_bytes()).hexdigest() == digest
    assert source.read_bytes() == source_before
    module = importlib.import_module("app.evaluation.review_workbook")
    with pytest.raises(ValueError):
        module.build_question_review_workbook(
            dataset, source, tmp_path / "wrong-packet", expected_document_sha256={"doc-1": "b" * 64}
        )
