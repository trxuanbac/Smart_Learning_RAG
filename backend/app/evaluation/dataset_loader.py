"""Read and structurally validate the official evaluation CSV format."""

from __future__ import annotations

import csv
import logging
from pathlib import Path

from pydantic import ValidationError

from app.core.exceptions import EvaluationDatasetError
from app.evaluation.schemas import EvaluationQuestion

logger = logging.getLogger(__name__)

DEFAULT_EVALUATION_DATASET_PATH = (
    Path(__file__).resolve().parents[2] / "data" / "evaluation" / "questions.csv"
)
CSV_COLUMNS = (
    "question_id",
    "question",
    "reference_answer",
    "expected_document_id",
    "expected_document_name",
    "expected_page_number",
    "question_type",
    "notes",
)


def load_evaluation_dataset(
    file_path: str | Path = DEFAULT_EVALUATION_DATASET_PATH,
) -> list[EvaluationQuestion]:
    """Load all validated rows, or raise EvaluationDatasetError with row context.

    Accept UTF-8 with or without BOM and quoted multiline fields. Header names
    must match the eight official columns; their order may vary. A header-only
    file returns an empty list, representing a template, not a research dataset.
    Uniqueness is checked after trimming question_id, with case preserved.
    This function validates structure, not factual correctness of annotations.
    """
    path = Path(file_path)
    questions: list[EvaluationQuestion] = []
    seen_ids: dict[str, str] = {}
    reader: csv.DictReader[str] | None = None
    try:
        with path.open("r", encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream, strict=True)
            _validate_columns(reader.fieldnames)
            for record_number, row in enumerate(reader, start=1):
                location = f"record {record_number} (ending at line {reader.line_num})"
                if None in row or any(value is None for value in row.values()):
                    raise EvaluationDatasetError(
                        f"Invalid CSV {location}: expected exactly {len(CSV_COLUMNS)} fields"
                    )
                try:
                    question = EvaluationQuestion.model_validate(row)
                except ValidationError as exc:
                    details = "; ".join(
                        f"{'.'.join(str(part) for part in error['loc']) or 'row'}: {error['msg']}"
                        for error in exc.errors(include_input=False, include_url=False)
                    )
                    raise EvaluationDatasetError(f"Invalid CSV {location}: {details}") from None
                if question.question_id in seen_ids:
                    raise EvaluationDatasetError(
                        f"Duplicate question_id {question.question_id!r} at {location}; "
                        f"first seen at {seen_ids[question.question_id]}"
                    )
                seen_ids[question.question_id] = location
                questions.append(question)
    except (OSError, UnicodeError, csv.Error) as exc:
        location = f" near line {reader.line_num}" if reader is not None else ""
        raise EvaluationDatasetError(
            f"Unable to load evaluation dataset {path}{location}: {exc}"
        ) from exc

    logger.info("Loaded evaluation dataset %s: questions=%d", path.name, len(questions))
    return questions


def _validate_columns(columns: list[str] | None) -> None:
    """Reject missing, duplicate or unexpected columns rather than mapping aliases."""
    if not columns:
        raise EvaluationDatasetError("Evaluation dataset is missing the CSV header")
    if len(columns) != len(set(columns)):
        raise EvaluationDatasetError("Duplicate CSV columns are not allowed")
    missing = [column for column in CSV_COLUMNS if column not in columns]
    unexpected = [column for column in columns if column not in CSV_COLUMNS]
    problems: list[str] = []
    if missing:
        problems.append(f"Missing required columns: {', '.join(missing)}")
    if unexpected:
        problems.append(f"Unexpected columns: {', '.join(repr(column) for column in unexpected)}")
    if problems:
        raise EvaluationDatasetError("; ".join(problems))
