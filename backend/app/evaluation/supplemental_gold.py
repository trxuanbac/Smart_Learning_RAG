"""Prepare draft multi-source labels without modifying the official CSV."""

import hashlib
import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.schemas import EvaluationQuestion


class SupplementalSource(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    document_id: str = Field(min_length=1)
    page_number: int = Field(ge=1, strict=True)


class SupplementalQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    question_id: str = Field(min_length=1)
    question_type: str
    sources: list[SupplementalSource]


class SupplementalGold(BaseModel):
    """A draft artifact cannot attest to independent human approval.

    A real reviewer records decisions in a separate revision/review packet;
    this preparation format deliberately never supplies names or dates.
    """

    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["supplemental-gold-sources-v1"] = "supplemental-gold-sources-v1"
    dataset_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    origin: Literal["ASSISTANT_DERIVED_NOT_APPROVED"] = "ASSISTANT_DERIVED_NOT_APPROVED"
    reviewer_name: None = None
    reviewed_at: None = None
    questions: list[SupplementalQuestion]


def _validate_scope(gold: SupplementalGold, questions: list[EvaluationQuestion]) -> None:
    official = {question.question_id: question for question in questions}
    identifiers = [question.question_id for question in gold.questions]
    if len(identifiers) != len(set(identifiers)) or set(identifiers) != set(official):
        raise ValueError("Supplemental question IDs must match the CSV exactly, without duplicates")
    document_ids = {
        question.expected_document_id for question in questions
        if question.question_type != "OUT_OF_SCOPE"
    }
    for row in gold.questions:
        if row.question_type != official[row.question_id].question_type:
            raise ValueError(f"Supplemental question type differs from CSV: {row.question_id}")
        if row.question_type == "OUT_OF_SCOPE":
            if row.sources:
                raise ValueError("OUT_OF_SCOPE questions must have empty supplemental sources")
        elif not row.sources:
            raise ValueError("In-scope questions require at least one supplemental source")
        pairs = [(source.document_id, source.page_number) for source in row.sources]
        if len(pairs) != len(set(pairs)):
            raise ValueError(f"Duplicate supplemental document/page pair: {row.question_id}")
        if any(identifier not in document_ids for identifier, _ in pairs):
            raise ValueError("Supplemental sources must use document IDs present in the CSV corpus")


def prepare_supplemental_gold(dataset_path: str | Path, output_path: str | Path) -> SupplementalGold:
    """Copy existing primary labels to a new exclusive draft artifact."""
    dataset = Path(dataset_path)
    questions = load_evaluation_dataset(dataset)
    gold = SupplementalGold(
        dataset_sha256=hashlib.sha256(dataset.read_bytes()).hexdigest(),
        questions=[
            SupplementalQuestion(
                question_id=question.question_id,
                question_type=question.question_type,
                sources=[] if question.question_type == "OUT_OF_SCOPE" else [
                    SupplementalSource(
                        document_id=question.expected_document_id,
                        page_number=question.expected_page_number,
                    )
                ],
            )
            for question in questions
        ],
    )
    _validate_scope(gold, questions)
    serialized = gold.model_dump_json(indent=2) + "\n"
    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    # Existing sidecars may contain review work. The input CSV is never opened
    # for writing, even when accidentally passed as the output path.
    with output.open("x", encoding="utf-8") as stream:
        stream.write(serialized)
    return gold


def load_supplemental_gold(dataset_path: str | Path, sidecar_path: str | Path) -> SupplementalGold:
    """Validate identity/shape only; do not assert annotation correctness."""
    dataset = Path(dataset_path)
    questions = load_evaluation_dataset(dataset)
    gold = SupplementalGold.model_validate(json.loads(Path(sidecar_path).read_text(encoding="utf-8")))
    if gold.dataset_sha256 != hashlib.sha256(dataset.read_bytes()).hexdigest():
        raise ValueError("Supplemental dataset SHA256 differs; the CSV changed")
    _validate_scope(gold, questions)
    return gold
