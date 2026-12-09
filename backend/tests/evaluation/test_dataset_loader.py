"""Validate CSV parsing with technical fixtures, never research ground truth."""

import csv
from pathlib import Path
import subprocess
import sys

import pytest

from app.core.exceptions import EvaluationDatasetError
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.schemas import EvaluationQuestion

BACKEND_DIR = Path(__file__).resolve().parents[2]
HEADERS = (
    "question_id", "question", "reference_answer", "expected_document_id",
    "expected_document_name", "expected_page_number", "question_type", "notes",
)


@pytest.fixture
def row() -> dict[str, str]:
    """Return a clearly marked parser fixture, not a labeled research question."""
    return {
        "question_id": "test-only-001",
        "question": "Câu hỏi dùng kiểm tra parser CSV là gì?",
        "reference_answer": 'Nhãn thử có dấu phẩy, "ngoặc kép".\nDòng thứ hai: Tiếng Việt.',
        "expected_document_id": "test-only-document",
        "expected_document_name": "fixture-only.pdf",
        "expected_page_number": "2",
        "question_type": "DEFINITION",
        "notes": "TEST FIXTURE — KHÔNG PHẢI DỮ LIỆU NGHIÊN CỨU.",
    }


def write_csv(
    path: Path, rows: list[dict[str, str]], headers: tuple[str, ...] = HEADERS,
    encoding: str = "utf-8",
) -> Path:
    with path.open("w", encoding=encoding, newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=headers, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    return path


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig"])
def test_loads_unicode_multiline_reference_answer_without_altering_it(
    tmp_path: Path, row: dict[str, str], encoding: str,
) -> None:
    path = write_csv(tmp_path / "questions.csv", [row], encoding=encoding)
    questions = load_evaluation_dataset(path)
    assert len(questions) == 1
    assert isinstance(questions[0], EvaluationQuestion)
    assert questions[0].question == "Câu hỏi dùng kiểm tra parser CSV là gì?"
    assert questions[0].reference_answer == row["reference_answer"]
    assert questions[0].expected_page_number == 2
    assert questions[0].notes == row["notes"]


@pytest.mark.parametrize("question_type", ["FACTUAL", "DEFINITION", "COMPARISON", "SYNTHESIS", "OUT_OF_SCOPE"])
def test_accepts_exact_official_question_types(
    tmp_path: Path, row: dict[str, str], question_type: str,
) -> None:
    row["question_type"] = question_type
    questions = load_evaluation_dataset(write_csv(tmp_path / "questions.csv", [row]))
    assert questions[0].question_type == question_type


def test_out_of_scope_accepts_empty_source_and_page(tmp_path: Path, row: dict[str, str]) -> None:
    row.update(
        question_type="OUT_OF_SCOPE", expected_document_id="",
        expected_document_name="", expected_page_number="",
    )
    question = load_evaluation_dataset(write_csv(tmp_path / "questions.csv", [row]))[0]
    assert question.expected_document_id is None
    assert question.expected_document_name is None
    assert question.expected_page_number is None
    assert question.reference_answer == row["reference_answer"]


@pytest.mark.parametrize("second_id", ["test-only-001", "  test-only-001  "])
def test_rejects_duplicate_ids_after_trimming(
    tmp_path: Path, row: dict[str, str], second_id: str,
) -> None:
    path = write_csv(tmp_path / "questions.csv", [row, {**row, "question_id": second_id}])
    with pytest.raises(EvaluationDatasetError, match="Duplicate question_id") as error:
        load_evaluation_dataset(path)
    assert "record 2" in str(error.value)


@pytest.mark.parametrize("field", ["question_id", "question", "reference_answer"])
@pytest.mark.parametrize("value", ["", " \t\n"])
def test_rejects_blank_required_text(
    tmp_path: Path, row: dict[str, str], field: str, value: str,
) -> None:
    row[field] = value
    with pytest.raises(EvaluationDatasetError, match=field):
        load_evaluation_dataset(write_csv(tmp_path / "questions.csv", [row]))


@pytest.mark.parametrize("field", ["expected_document_id", "expected_document_name", "expected_page_number"])
def test_in_scope_question_requires_source_and_page(
    tmp_path: Path, row: dict[str, str], field: str,
) -> None:
    row[field] = ""
    with pytest.raises(EvaluationDatasetError, match="In-scope"):
        load_evaluation_dataset(write_csv(tmp_path / "questions.csv", [row]))


@pytest.mark.parametrize("page", ["0", "-1", "1.5", "abc", "null"])
def test_rejects_invalid_page_numbers(tmp_path: Path, row: dict[str, str], page: str) -> None:
    row["expected_page_number"] = page
    with pytest.raises(EvaluationDatasetError, match="expected_page_number"):
        load_evaluation_dataset(write_csv(tmp_path / "questions.csv", [row]))


@pytest.mark.parametrize("question_type", ["factual", "FACTUAL ", "UNKNOWN"])
def test_rejects_unrecognized_type_names(tmp_path: Path, row: dict[str, str], question_type: str) -> None:
    row["question_type"] = question_type
    with pytest.raises(EvaluationDatasetError, match="question_type"):
        load_evaluation_dataset(write_csv(tmp_path / "questions.csv", [row]))


def test_missing_column_is_rejected_even_when_optional_field_values_can_be_empty(
    tmp_path: Path, row: dict[str, str],
) -> None:
    path = write_csv(tmp_path / "questions.csv", [row], headers=HEADERS[:-1])
    with pytest.raises(EvaluationDatasetError, match="notes"):
        load_evaluation_dataset(path)


def test_rejects_legacy_answer_column(tmp_path: Path, row: dict[str, str]) -> None:
    headers = tuple("expected_answer" if name == "reference_answer" else name for name in HEADERS)
    path = write_csv(tmp_path / "questions.csv", [row], headers=headers)
    with pytest.raises(EvaluationDatasetError, match="reference_answer"):
        load_evaluation_dataset(path)


def test_rejects_extra_columns(tmp_path: Path, row: dict[str, str]) -> None:
    path = write_csv(tmp_path / "questions.csv", [{**row, "extra": "value"}], headers=(*HEADERS, "extra"))
    with pytest.raises(EvaluationDatasetError, match="Unexpected columns"):
        load_evaluation_dataset(path)


def test_rejects_duplicate_header_names(tmp_path: Path, row: dict[str, str]) -> None:
    path = write_csv(tmp_path / "questions.csv", [row], headers=(*HEADERS, "question_id"))
    with pytest.raises(EvaluationDatasetError, match="Duplicate CSV columns"):
        load_evaluation_dataset(path)


def test_column_order_can_change_without_losing_mapping(tmp_path: Path, row: dict[str, str]) -> None:
    path = write_csv(tmp_path / "questions.csv", [row], headers=tuple(reversed(HEADERS)))
    question = load_evaluation_dataset(path)[0]
    assert question.question_id == "test-only-001"
    assert question.reference_answer == row["reference_answer"]
    assert question.expected_document_name == "fixture-only.pdf"


@pytest.mark.parametrize("field_count", [7, 9])
def test_rejects_rows_with_wrong_field_count(tmp_path: Path, field_count: int) -> None:
    path = tmp_path / "questions.csv"
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(HEADERS)
        writer.writerow(["test-value"] * field_count)
    with pytest.raises(EvaluationDatasetError, match="fields"):
        load_evaluation_dataset(path)


def test_header_only_is_an_empty_template(tmp_path: Path) -> None:
    assert load_evaluation_dataset(write_csv(tmp_path / "questions.csv", [])) == []


def test_file_without_header_is_rejected(tmp_path: Path) -> None:
    path = tmp_path / "empty.csv"
    path.touch()
    with pytest.raises(EvaluationDatasetError, match="header"):
        load_evaluation_dataset(path)


def test_missing_file_has_a_dataset_exception(tmp_path: Path) -> None:
    with pytest.raises(EvaluationDatasetError, match="Unable to load"):
        load_evaluation_dataset(tmp_path / "missing.csv")


def test_invalid_utf8_is_rejected(tmp_path: Path) -> None:
    path = tmp_path / "invalid.csv"
    path.write_bytes(b"\xff\xfe\xfa")
    with pytest.raises(EvaluationDatasetError, match="Unable to load"):
        load_evaluation_dataset(path)


def test_malformed_quotes_are_rejected(tmp_path: Path) -> None:
    path = tmp_path / "broken.csv"
    path.write_text(
        ",".join(HEADERS) + '\n"unterminated quote\n', encoding="utf-8",
    )
    with pytest.raises(EvaluationDatasetError, match="Unable to load"):
        load_evaluation_dataset(path)


def run_cli(path: Path, *arguments: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts/validate_evaluation_dataset.py"), str(path), *arguments],
        cwd=path.parent, capture_output=True, text=True, check=False,
    )


def test_cli_reports_valid_row_count_without_research_metrics(tmp_path: Path, row: dict[str, str]) -> None:
    result = run_cli(write_csv(tmp_path / "questions.csv", [row]))
    assert result.returncode == 0, result.stderr
    assert "Questions: 1" in result.stdout
    assert "DEFINITION: 1" in result.stdout
    assert "accuracy" not in result.stdout.lower()


def test_cli_clearly_identifies_header_only_dataset(tmp_path: Path) -> None:
    result = run_cli(write_csv(tmp_path / "questions.csv", []))
    assert result.returncode == 0, result.stderr
    assert "Questions: 0" in result.stdout
    assert "template" in result.stdout


def test_cli_can_require_labeled_rows(tmp_path: Path) -> None:
    result = run_cli(write_csv(tmp_path / "questions.csv", []), "--require-non-empty")
    assert result.returncode == 1
    assert "Error:" in result.stderr


def test_cli_reports_validation_error_without_traceback(tmp_path: Path, row: dict[str, str]) -> None:
    path = write_csv(tmp_path / "questions.csv", [row, row])
    result = run_cli(path)
    assert result.returncode == 1
    assert "Duplicate question_id" in result.stderr
    assert "Traceback" not in result.stderr
