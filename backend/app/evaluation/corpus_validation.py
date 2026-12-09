"""Validate source labels against explicitly supplied local research PDFs."""

from pathlib import Path
import pymupdf
from app.evaluation.schemas import EvaluationQuestion


def validate_dataset_sources(
    questions: list[EvaluationQuestion], documents: dict[str, str]
) -> None:
    """Check identity/name/original page bounds, not factual answer correctness."""
    counts: dict[str, int] = {}
    for document_id, file_path in documents.items():
        if not document_id.strip():
            raise ValueError("Document IDs must not be blank")
        path = Path(file_path)
        if not path.is_file() or path.suffix.lower() != ".pdf":
            raise ValueError(f"Document {document_id}: expected an existing PDF")
        try:
            with pymupdf.open(path) as pdf:
                if not pdf.is_pdf or pdf.needs_pass:
                    raise ValueError(
                        f"Document {document_id}: PDF is invalid or requires a password"
                    )
                counts[document_id] = pdf.page_count
        except (RuntimeError, OSError) as exc:
            raise ValueError(f"Document {document_id}: cannot read PDF") from exc
    for question in questions:
        if question.question_type == "OUT_OF_SCOPE":
            continue
        identifier = question.expected_document_id
        if identifier not in documents:
            raise ValueError(f"{question.question_id}: expected_document_id is absent from corpus")
        if question.expected_document_name != Path(documents[identifier]).name:
            raise ValueError(
                f"{question.question_id}: expected_document_name does not match PDF filename"
            )
        if (
            question.expected_page_number is None
            or not 1 <= question.expected_page_number <= counts[identifier]
        ):
            raise ValueError(f"{question.question_id}: expected_page_number is outside the PDF")
