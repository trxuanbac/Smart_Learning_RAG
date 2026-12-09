"""Source labels must reference the actual supplied PDF and original page."""

from pathlib import Path
import pymupdf
import pytest
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.schemas import EvaluationQuestion


def test_label_requires_matching_id_filename_and_real_page(tmp_path: Path) -> None:
    path = tmp_path / "fixture.pdf"
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((72, 72), "Fixture, not research")
        pdf.save(path)
    question = EvaluationQuestion(
        question_id="fixture_only",
        question="Question?",
        reference_answer="Reference",
        expected_document_id="d1",
        expected_document_name="fixture.pdf",
        expected_page_number=1,
        question_type="FACTUAL",
        notes="Test only",
    )
    validate_dataset_sources([question], {"d1": str(path)})
    for changes in (
        {"expected_document_id": "missing"},
        {"expected_document_name": "wrong.pdf"},
        {"expected_page_number": 2},
    ):
        with pytest.raises(ValueError):
            validate_dataset_sources([question.model_copy(update=changes)], {"d1": str(path)})
