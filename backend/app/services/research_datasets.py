"""Curate evaluation questions against existing authorized application uploads."""

import csv
import io
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import pymupdf
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.enums import DocumentProcessingStatus
from app.core.exceptions import ConflictError, DomainError
from app.evaluation.dataset_loader import CSV_COLUMNS
from app.evaluation.schemas import EvaluationQuestion
from app.models.user import User
from app.repositories.document_repository import DocumentRepository
from app.repositories.research_repository import ResearchRepository
from app.repositories.subject_repository import SubjectRepository

MAX_CSV_BYTES = 5 * 1024 * 1024


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def csv_bytes(questions: list[dict[str, Any]]) -> bytes:
    """Export the official columns, retaining Unicode and quoted newlines."""
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=CSV_COLUMNS)
    writer.writeheader()
    writer.writerows(questions)
    return stream.getvalue().encode("utf-8-sig")


class ResearchDatasetService:
    """Keep drafts editable while validating with the existing domain model."""

    def __init__(self, settings: Settings, repository: ResearchRepository) -> None:
        self.settings, self.repository = settings, repository

    def source(self, session: Session, identifier: str) -> dict[str, Any]:
        """Resolve a READY file beneath upload storage without trusting client paths."""
        try:
            parsed = UUID(identifier)
        except (ValueError, TypeError, AttributeError):
            raise DomainError("Mã tài liệu nguồn không hợp lệ.") from None
        document = DocumentRepository(session).get(parsed)
        if document is None or document.processing_status != DocumentProcessingStatus.READY:
            raise DomainError("Tài liệu đã chọn không tồn tại hoặc chưa sẵn sàng.")
        if Path(document.file_name).suffix.lower() in {".doc", ".docx"}:
            raise DomainError(
                "Đánh giá nguồn theo trang hiện chỉ hỗ trợ PDF. "
                "Tài liệu Word dùng phần văn bản, không có số trang PDF cố định."
            )
        path = Path(document.file_path).resolve()
        name = document.file_name
        if (
            not path.is_relative_to(self.settings.upload_directory.resolve())
            or not path.is_file()
            or Path(name).name != name
            or "\\" in name
            or name in (".", "..")
            or Path(name).suffix.lower() != ".pdf"
            or any(ord(c) < 32 or ord(c) == 127 for c in name)
        ):
            raise DomainError("File tài liệu nguồn không khả dụng hoặc không an toàn.")
        try:
            with pymupdf.open(path) as pdf:
                if not pdf.is_pdf or pdf.needs_pass:
                    raise DomainError("PDF nguồn không hợp lệ hoặc yêu cầu mật khẩu.")
                page_count = pdf.page_count
        except (OSError, RuntimeError, ValueError):
            raise DomainError("Không thể đọc PDF nguồn.") from None
        subject = (
            SubjectRepository(session).get(document.subject_id) if document.subject_id else None
        )
        return {
            "id": str(document.id),
            "file_name": name,
            "subject_id": str(document.subject_id) if document.subject_id else None,
            "subject_name": subject.name if subject else None,
            "visibility": document.visibility.value,
            "uploader_id": str(document.uploader_id),
            "page_count": page_count,
            "file_size": document.file_size,
            "path": path,
        }

    def documents(self, session: Session, user: User) -> list[dict[str, Any]]:
        documents = DocumentRepository(session).list_accessible(
            user, processing_status=DocumentProcessingStatus.READY, limit=None
        )
        result = []
        for document in documents:
            try:
                source = self.source(session, str(document.id))
            except DomainError:
                continue
            result.append({key: value for key, value in source.items() if key != "path"})
        return result

    def sources(self, session: Session, identifiers: list[str]) -> dict[str, dict[str, Any]]:
        if not identifiers or len(identifiers) > 20 or len(set(identifiers)) != len(identifiers):
            raise DomainError("Chọn từ 1 đến 20 tài liệu khác nhau.")
        return {identifier: self.source(session, identifier) for identifier in identifiers}

    def create(self, session: Session, name: str, identifiers: list[str]) -> dict[str, Any]:
        sources = self.sources(session, identifiers)
        now = utc_now()
        return self.repository.create_dataset(
            {
                "id": str(uuid4()),
                "name": name,
                "document_ids": identifiers,
                "revision": 0,
                "questions": [],
                "validation": self._validation([], sources),
                "created_at": now,
                "updated_at": now,
            }
        )

    @staticmethod
    def _validation(
        rows: list[dict[str, Any]], sources: dict[str, dict[str, Any]]
    ) -> dict[str, Any]:
        errors: list[dict[str, Any]] = []
        invalid: set[int] = set()

        def error(index: int, field: str, message: str) -> None:
            invalid.add(index)
            errors.append(
                {
                    "row": index + 1,
                    "question_id": str(rows[index].get("question_id", "")),
                    "field": field,
                    "message": message,
                }
            )

        identifiers = Counter(str(row.get("question_id", "")).strip() for row in rows)
        for index, row in enumerate(rows):
            identifier = str(row.get("question_id", "")).strip()
            if identifier and identifiers[identifier] > 1:
                error(index, "question_id", "Mã câu hỏi bị trùng trong bộ dữ liệu.")
            try:
                question = EvaluationQuestion.model_validate(row)
            except ValidationError as exc:
                for issue in exc.errors(include_input=False, include_url=False):
                    field = str(issue["loc"][0]) if issue["loc"] else "expected_document_id"
                    error(index, field, f"Dữ liệu không hợp lệ: {field}.")
                # Give missing sources a field-specific error rather than only model-level error.
                continue
            if question.question_type != "OUT_OF_SCOPE":
                source = sources.get(question.expected_document_id or "")
                if source is None:
                    error(index, "expected_document_id", "Nguồn phải thuộc các tài liệu đã chọn.")
                else:
                    if question.expected_document_name != source["file_name"]:
                        error(
                            index,
                            "expected_document_name",
                            "Tên nguồn không khớp tài liệu đã chọn.",
                        )
                    if (
                        question.expected_page_number
                        and question.expected_page_number > source["page_count"]
                    ):
                        error(index, "expected_page_number", "Trang nguồn vượt quá số trang PDF.")
        if not rows:
            errors.append(
                {
                    "row": None,
                    "question_id": None,
                    "field": None,
                    "message": "Chưa có câu hỏi. Hãy nhập CSV hoặc thêm câu hỏi.",
                }
            )
        return {
            "valid": bool(rows) and not errors,
            "valid_rows": len(rows) - len(invalid),
            "invalid_rows": len(invalid),
            "errors": errors,
            "question_type_counts": dict(
                Counter(str(row.get("question_type", "")) for row in rows)
            ),
        }

    def update(
        self, session: Session, identifier: str, rows: list[dict[str, Any]], expected_revision: int
    ) -> dict[str, Any]:
        with self.repository.lock:
            dataset = self.repository.get_dataset(identifier)
            if dataset["revision"] != expected_revision:
                raise ConflictError("Bộ câu hỏi đã thay đổi. Hãy tải lại trước khi lưu.")
            if (
                len(rows) > 1000
                or len(json.dumps(rows, ensure_ascii=False).encode("utf-8")) > MAX_CSV_BYTES
            ):
                raise DomainError("Bộ câu hỏi vượt giới hạn 1000 câu hoặc 5 MB.")
            sources = self.sources(session, dataset["document_ids"])
            prepared = []
            for raw in rows:
                if set(raw) - set(CSV_COLUMNS):
                    raise DomainError("Mỗi câu hỏi chỉ được dùng tám cột CSV chính thức.")
                # Match CSV text cells so invalid JSON drafts remain safe to edit.
                # Keep page values intact for the domain's integer validation.
                row = {column: raw.get(column, "") for column in CSV_COLUMNS}
                for column in CSV_COLUMNS:
                    if column != "expected_page_number":
                        value = row[column]
                        row[column] = "" if value is None else str(value)
                if row.get("question_type") != "OUT_OF_SCOPE":
                    existing_id = str(row.get("expected_document_id") or "").strip()
                    name = str(row.get("expected_document_name") or "").strip()
                    matches = [source for source in sources.values() if source["file_name"] == name]
                    if not existing_id and len(matches) == 1:
                        row["expected_document_id"] = matches[0]["id"]
                    if existing_id in sources and not name:
                        row["expected_document_name"] = sources[existing_id]["file_name"]
                prepared.append(row)
            dataset.update(
                {
                    "questions": prepared,
                    "validation": self._validation(prepared, sources),
                    "updated_at": utc_now(),
                }
            )
            return self.repository.update_dataset(dataset, expected_revision)

    def import_csv(
        self, session: Session, identifier: str, content: bytes, expected_revision: int
    ) -> dict[str, Any]:
        dataset = self.repository.get_dataset(identifier)
        if dataset["revision"] != expected_revision:
            raise ConflictError("Bộ câu hỏi đã thay đổi. Hãy tải lại trước khi nhập CSV.")
        if len(content) > MAX_CSV_BYTES:
            raise DomainError("CSV không được vượt quá 5 MB.")
        try:
            reader = csv.DictReader(
                io.StringIO(content.decode("utf-8-sig"), newline=""), strict=True
            )
            if (
                not reader.fieldnames
                or len(reader.fieldnames) != len(CSV_COLUMNS)
                or set(reader.fieldnames) != set(CSV_COLUMNS)
            ):
                raise DomainError("CSV phải có đúng tám cột chính thức, không trùng tên cột.")
            rows = []
            for row in reader:
                if None in row or any(value is None for value in row.values()):
                    raise DomainError("Một dòng CSV không có đủ tám trường dữ liệu.")
                rows.append(row)
                if len(rows) > 1000:
                    raise DomainError("CSV không được vượt quá 1000 câu hỏi.")
        except (UnicodeError, csv.Error):
            raise DomainError(
                "Không đọc được CSV UTF-8. Kiểm tra dấu phân cách và dấu nháy."
            ) from None
        return self.update(session, identifier, rows, expected_revision)

    def validate(self, session: Session, identifier: str) -> dict[str, Any]:
        with self.repository.lock:
            dataset = self.repository.get_dataset(identifier)
            try:
                sources = self.sources(session, dataset["document_ids"])
                validation = self._validation(dataset["questions"], sources)
            except DomainError as exc:
                validation = {
                    "valid": False,
                    "valid_rows": 0,
                    "invalid_rows": len(dataset["questions"]),
                    "question_type_counts": dict(
                        Counter(str(row.get("question_type", "")) for row in dataset["questions"])
                    ),
                    "errors": [
                        {
                            "row": None,
                            "question_id": None,
                            "field": "document_ids",
                            "message": str(exc),
                        }
                    ],
                }
            if validation == dataset["validation"]:
                return dataset
            dataset.update({"validation": validation, "updated_at": utc_now()})
            return self.repository.update_dataset(dataset, dataset["revision"])
