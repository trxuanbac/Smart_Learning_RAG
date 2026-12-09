"""Bind supplemental Word/PDF language studies to immutable, explicit source locators.

The official CSV and EvaluationQuestion stay unchanged. In this separate study,
expected_page_number carries the declared PAGE or SEGMENT ordinal; the mandatory
sidecar prevents calling a Word paragraph a physical page. Validation establishes
structural consistency, never factual correctness or independent human review.
"""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
from pathlib import Path
from typing import Literal

import pymupdf
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.config import Settings
from app.core.exceptions import ApplicationError, EvaluationDatasetError
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.schemas import EvaluationQuestion
from app.rag.word_document_loader import WordDocumentLoader


class SupplementalSource(BaseModel):
    """One original file, its runtime document ID and its locator semantics."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    document_id: str = Field(min_length=1, max_length=255)
    document_name: str = Field(min_length=1, max_length=255)
    file_path: str = Field(min_length=1, max_length=2048)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    location_type: Literal["PAGE", "SEGMENT"]


class SupplementalQuestionLanguage(BaseModel):
    """Language intentions for a question; retrieval does not generate an answer."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question_id: str = Field(min_length=1, max_length=255)
    question_language: Literal["vi", "en"]
    answer_language: Literal["vi", "en"]


class SupplementalEvaluationProtocol(BaseModel):
    """Versioned sidecar for a new study, isolated from historical PDF evidence."""

    model_config = ConfigDict(extra="forbid")
    version: Literal[1] = 1
    study_id: str = Field(min_length=1, max_length=255)
    label_status: Literal["DRAFT", "REVIEWED"] = "DRAFT"
    dataset_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    ocr_enabled: bool = False
    ocr_languages: str = "vie+eng"
    ocr_dpi: int = Field(default=200, ge=72, le=400)
    ocr_max_pages: int = Field(default=200, ge=1, le=1000)
    word_conversion_timeout_seconds: int = Field(default=60, ge=5, le=120)
    extractor_policy: Literal["original-word-ocr-v1"] = "original-word-ocr-v1"
    pymupdf_version: str = Field(min_length=1)
    ocr_resource_sha256: dict[str, str] = Field(default_factory=dict)
    sources: list[SupplementalSource] = Field(min_length=1, max_length=200)
    questions: list[SupplementalQuestionLanguage] = Field(min_length=1, max_length=10000)


@dataclass(frozen=True)
class SupplementalEvaluationDataset:
    """Validated questions and provenance, reusing the official question model."""

    questions: list[EvaluationQuestion]
    protocol: SupplementalEvaluationProtocol
    protocol_sha256: str


def _digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _extraction_configuration(settings: Settings) -> dict[str, object]:
    """Record the local extraction policy and trained-data identity, never secrets."""
    return {
        "ocr_enabled": settings.ocr_enabled,
        "ocr_languages": settings.ocr_languages,
        "ocr_dpi": settings.ocr_dpi,
        "ocr_max_pages": settings.ocr_max_pages,
        "word_conversion_timeout_seconds": settings.word_conversion_timeout_seconds,
        "extractor_policy": "original-word-ocr-v1",
        "pymupdf_version": pymupdf.VersionBind,
        "ocr_resource_sha256": {
            language: _digest(settings.ocr_tessdata_directory / f"{language}.traineddata")
            for language in settings.ocr_languages.split("+")
        } if settings.ocr_enabled else {},
    }


def _corpus_file(directory: Path, relative: str) -> Path:
    root = directory.resolve()
    candidate = Path(relative)
    resolved = (root / candidate).resolve()
    if candidate.is_absolute() or not resolved.is_relative_to(root):
        raise EvaluationDatasetError("Source path must stay inside the declared corpus directory")
    if not resolved.is_file() or resolved.suffix.lower() not in {".pdf", ".doc", ".docx"}:
        raise EvaluationDatasetError("Corpus source must be an existing PDF, DOC or DOCX file")
    return resolved


def _read_questions(dataset_path: Path) -> list[EvaluationQuestion]:
    if dataset_path.stat().st_size > 10_000_000:
        raise EvaluationDatasetError("Supplemental dataset exceeds the 10 MB limit")
    questions = load_evaluation_dataset(dataset_path)
    if not questions or len(questions) > 10000:
        raise EvaluationDatasetError("Supplemental dataset requires 1 to 10000 real, labeled questions")
    return questions


def prepare_supplemental_protocol(
    dataset_path: str | Path,
    corpus_directory: str | Path,
    source_files: dict[str, str],
    output_path: str | Path,
    *,
    study_id: str,
    question_language: Literal["vi", "en"],
    answer_language: Literal["vi", "en"],
    settings: Settings | None = None,
) -> SupplementalEvaluationProtocol:
    """Create a DRAFT sidecar from actual files; never overwrite or approve labels.

    Source IDs must be the IDs used in the index. Source paths are relative to
    corpus_directory, including the UUID filenames used by the web uploader.
    Per-question languages can be edited in the sidecar before review.
    """
    dataset, directory, output = Path(dataset_path), Path(corpus_directory), Path(output_path)
    configuration = settings or Settings()
    try:
        if output.exists():
            raise EvaluationDatasetError("Protocol already exists; use a new output path")
        questions = _read_questions(dataset)
        names: dict[str, str] = {}
        for question in questions:
            if question.question_type == "OUT_OF_SCOPE":
                continue
            identity, name = question.expected_document_id, question.expected_document_name
            assert identity is not None and name is not None
            if identity in names and names[identity] != name:
                raise EvaluationDatasetError("One document_id has conflicting document names")
            names[identity] = name
        if not names.keys() <= source_files.keys():
            raise EvaluationDatasetError("A labeled document_id is missing from the corpus mapping")
        sources: list[SupplementalSource] = []
        for identity, relative in source_files.items():
            path = _corpus_file(directory, relative)
            name = names.get(identity, path.name)
            if Path(name).suffix.lower() != path.suffix.lower():
                raise EvaluationDatasetError("Document name and original file format disagree")
            sources.append(SupplementalSource(
                document_id=identity, document_name=name, file_path=relative,
                sha256=_digest(path), location_type="PAGE" if path.suffix.lower() == ".pdf" else "SEGMENT",
            ))
        protocol = SupplementalEvaluationProtocol(
            study_id=study_id, dataset_sha256=_digest(dataset), sources=sources,
            **_extraction_configuration(configuration),
            questions=[SupplementalQuestionLanguage(
                question_id=question.question_id, question_language=question_language,
                answer_language=answer_language,
            ) for question in questions],
        )
        output.parent.mkdir(parents=True, exist_ok=True)
        # Exclusive creation prevents accidentally replacing a reviewed study.
        with output.open("x", encoding="utf-8") as stream:
            stream.write(protocol.model_dump_json(indent=2) + "\n")
        return protocol
    except (OSError, ValueError, ValidationError) as exc:
        raise EvaluationDatasetError(f"Unable to prepare supplemental protocol: {exc}") from exc


def load_supplemental_dataset(
    dataset_path: str | Path,
    protocol_path: str | Path,
    corpus_directory: str | Path,
    *,
    settings: Settings | None = None,
) -> SupplementalEvaluationDataset:
    """Verify bytes, IDs, languages and actual locators without embedding or LLM calls."""
    dataset, protocol_file, directory = Path(dataset_path), Path(protocol_path), Path(corpus_directory)
    configuration = settings or Settings()
    try:
        if protocol_file.stat().st_size > 2_000_000:
            raise EvaluationDatasetError("Protocol exceeds the 2 MB limit")
        protocol_bytes = protocol_file.read_bytes()
        protocol = SupplementalEvaluationProtocol.model_validate_json(protocol_bytes)
        if _digest(dataset) != protocol.dataset_sha256:
            raise EvaluationDatasetError("Dataset hash changed; prepare a new protocol")
        if any(getattr(protocol, key) != value for key, value in _extraction_configuration(configuration).items()):
            raise EvaluationDatasetError("OCR configuration differs from the supplemental protocol")
        questions = _read_questions(dataset)
        languages = {row.question_id for row in protocol.questions}
        if len(languages) != len(protocol.questions) or languages != {row.question_id for row in questions}:
            raise EvaluationDatasetError("Protocol question languages must match every question_id exactly once")
        sources = {source.document_id: source for source in protocol.sources}
        if len(sources) != len(protocol.sources):
            raise EvaluationDatasetError("Protocol source document_id values must be unique")
        locators: dict[str, set[int]] = {}
        for source in protocol.sources:
            path = _corpus_file(directory, source.file_path)
            kind = "PAGE" if path.suffix.lower() == ".pdf" else "SEGMENT"
            if source.location_type != kind:
                raise EvaluationDatasetError(f"Source format requires {kind} locators")
            if Path(source.document_name).suffix.lower() != path.suffix.lower():
                raise EvaluationDatasetError("Document name and original file format disagree")
            if _digest(path) != source.sha256:
                raise EvaluationDatasetError("Original source hash changed; prepare a new protocol")
            if kind == "PAGE":
                with pymupdf.open(path) as document:
                    if not document.is_pdf or document.needs_pass:
                        raise EvaluationDatasetError("Source must be a readable, unencrypted PDF")
                    locators[source.document_id] = set(range(1, document.page_count + 1))
            else:
                pages = WordDocumentLoader(configuration).load(str(path), source.document_id)
                locators[source.document_id] = {page.page_number for page in pages}
        for question in questions:
            if question.question_type == "OUT_OF_SCOPE":
                continue
            source = sources.get(question.expected_document_id or "")
            if source is None or question.expected_document_name != source.document_name:
                raise EvaluationDatasetError("Labeled source ID/name does not match the protocol")
            if question.expected_page_number not in locators[source.document_id]:
                raise EvaluationDatasetError(f"Source locator is out of range for question {question.question_id}")
        loaded = SupplementalEvaluationDataset(
            questions=questions, protocol=protocol,
            protocol_sha256=hashlib.sha256(protocol_bytes).hexdigest(),
        )
        verify_supplemental_inputs(loaded, dataset, protocol_file, directory)
        return loaded
    except EvaluationDatasetError:
        raise
    except (ApplicationError, OSError, ValueError, RuntimeError, ValidationError) as exc:
        raise EvaluationDatasetError(f"Unable to validate supplemental dataset: {type(exc).__name__}") from exc


def verify_supplemental_inputs(
    loaded: SupplementalEvaluationDataset,
    dataset_path: str | Path,
    protocol_path: str | Path,
    corpus_directory: str | Path,
) -> None:
    """Abort publication if any sealed input changed during validation or retrieval."""
    try:
        expected = [
            (Path(dataset_path), loaded.protocol.dataset_sha256),
            (Path(protocol_path), loaded.protocol_sha256),
            *[(_corpus_file(Path(corpus_directory), source.file_path), source.sha256) for source in loaded.protocol.sources],
        ]
        if any(_digest(path) != digest for path, digest in expected):
            raise EvaluationDatasetError("Supplemental input changed during the run; no reports published")
    except OSError as exc:
        raise EvaluationDatasetError("Supplemental input changed or became unavailable during the run") from exc
