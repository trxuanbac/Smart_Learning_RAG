"""Version-bound human review records without modifying official evaluation CSVs."""

import hashlib
import json
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.core.enums import UserRole
from app.core.exceptions import ConflictError, DomainError, ForbiddenError
from app.evaluation.research_io import sha256_file, write_json
from app.models.user import User
from app.schemas.research_reviews import ResearchReviewUpdate
from app.services.research_datasets import ResearchDatasetService, csv_bytes, utc_now


class ResearchReviewService:
    """Keep explicit actor decisions separate from draft labels and run metrics.

    The existing research coordinator owns the process-level storage lock. The
    repository RLock serializes dataset edits and review writes in that process.
    Every review revision is scoped to the exact CSV and selected PDF byte hashes.
    """

    def __init__(self, datasets: ResearchDatasetService) -> None:
        self.datasets = datasets
        self.repository = datasets.repository

    def _snapshot(self, session: Session, identifier: str) -> dict[str, Any]:
        dataset = self.repository.get_dataset(identifier)
        sources: list[dict[str, Any]] = []
        try:
            resolved = self.datasets.sources(session, dataset["document_ids"])
            validation = self.datasets._validation(dataset["questions"], resolved)
            for source in resolved.values():
                sources.append(
                    {
                        "document_id": source["id"],
                        "document_name": source["file_name"],
                        "page_count": source["page_count"],
                        "sha256": sha256_file(source["path"]),
                    }
                )
        except (DomainError, OSError) as exc:
            validation = {
                "valid": False,
                "errors": [
                    {
                        "message": str(exc)
                        if isinstance(exc, DomainError)
                        else "Không thể đọc tài liệu nguồn."
                    }
                ],
            }
        sources.sort(key=lambda source: source["document_id"])
        source_fingerprint = hashlib.sha256(
            json.dumps(sources, sort_keys=True, ensure_ascii=False).encode("utf-8")
        ).hexdigest()
        return {
            "dataset_id": dataset["id"],
            "dataset_revision": dataset["revision"],
            "dataset_sha256": hashlib.sha256(csv_bytes(dataset["questions"])).hexdigest(),
            "source_fingerprint": source_fingerprint,
            "sources": sources,
            "validation_valid": validation["valid"],
            "validation_errors": validation["errors"],
            "question_ids": [str(row["question_id"]).strip() for row in dataset["questions"]],
        }

    def _path(self, snapshot: dict[str, Any]) -> Path:
        directory = self.repository.dataset_path(snapshot["dataset_id"]) / "reviews"
        if not directory.resolve().is_relative_to(self.repository.directory):
            raise DomainError("Đường dẫn duyệt dữ liệu không hợp lệ.")
        name = f"{snapshot['dataset_revision']}-{snapshot['dataset_sha256']}-{snapshot['source_fingerprint']}.json"
        path = directory / name
        if not path.resolve().is_relative_to(self.repository.directory):
            raise DomainError("Đường dẫn duyệt dữ liệu không hợp lệ.")
        return path

    def _read(self, snapshot: dict[str, Any]) -> dict[str, Any]:
        path = self._path(snapshot)
        if path.exists():
            return self.repository._read(path)
        return {
            "revision": 0,
            "decisions": {},
            "events": [],
            **{
                key: snapshot[key]
                for key in (
                    "dataset_id",
                    "dataset_revision",
                    "dataset_sha256",
                    "source_fingerprint",
                    "sources",
                )
            },
        }

    @staticmethod
    def _response(snapshot: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
        rows = [
            state["decisions"].get(
                identifier,
                {
                    "question_id": identifier,
                    "decision": None,
                    "verified_against_sources": False,
                    "reviewer_id": None,
                    "reviewer_name": None,
                    "reviewed_at": None,
                    "notes": "",
                },
            )
            for identifier in snapshot["question_ids"]
        ]
        accepted = sum(row["decision"] == "ACCEPTED" for row in rows)
        reviewed = sum(row["decision"] is not None for row in rows)
        if not snapshot["validation_valid"]:
            status = "BLOCKED"
        elif rows and accepted == len(rows):
            status = "APPROVED"
        elif any(row["decision"] == "NEEDS_REVISION" for row in rows):
            status = "NEEDS_REVISION"
        else:
            status = "IN_REVIEW" if reviewed else "UNREVIEWED"
        return {
            **{key: value for key, value in snapshot.items() if key != "question_ids"},
            "revision": state["revision"],
            "status": status,
            "total_questions": len(rows),
            "reviewed_questions": reviewed,
            "accepted_questions": accepted,
            "questions": rows,
        }

    def get(self, session: Session, identifier: str) -> dict[str, Any]:
        """Inspect review state; an inspection never creates or approves a record."""
        with self.repository.lock:
            snapshot = self._snapshot(session, identifier)
            return self._response(snapshot, self._read(snapshot))

    def update(
        self, session: Session, identifier: str, actor: User, command: ResearchReviewUpdate
    ) -> dict[str, Any]:
        """Append one authenticated decision using optimistic dataset/review revisions."""
        if actor.role != UserRole.ADMIN:
            raise ForbiddenError("Chỉ quản trị viên được ghi nhận duyệt bộ câu hỏi.")
        with self.repository.lock:
            snapshot = self._snapshot(session, identifier)
            if (
                snapshot["dataset_revision"] != command.expected_dataset_revision
                or snapshot["dataset_sha256"] != command.dataset_sha256
                or snapshot["source_fingerprint"] != command.source_fingerprint
            ):
                raise ConflictError(
                    "Bộ câu hỏi hoặc PDF nguồn đã thay đổi. Hãy tải lại trước khi duyệt."
                )
            if not snapshot["validation_valid"]:
                raise DomainError(
                    "Bộ câu hỏi hoặc nguồn chưa hợp lệ. Hãy sửa và kiểm tra trước khi duyệt."
                )
            if command.question_id not in snapshot["question_ids"]:
                raise DomainError("Câu hỏi không thuộc phiên bản bộ dữ liệu đang duyệt.")
            dataset = self.repository.get_dataset(identifier)
            question = next(
                row
                for row in dataset["questions"]
                if str(row["question_id"]).strip() == command.question_id
            )
            if (
                question["question_type"] == "OUT_OF_SCOPE"
                and command.decision == "ACCEPTED"
                and not command.notes
            ):
                raise DomainError(
                    "Ghi rõ lý do câu hỏi nằm ngoài phạm vi tài liệu trước khi xác nhận."
                )
            state = self._read(snapshot)
            if state["revision"] != command.expected_review_revision:
                raise ConflictError("Kết quả duyệt đã thay đổi. Hãy tải lại trước khi lưu.")
            decision = {
                "question_id": command.question_id,
                "decision": command.decision,
                "verified_against_sources": command.verified_against_sources,
                "notes": command.notes,
                "reviewer_id": str(actor.id),
                "reviewer_name": actor.full_name,
                "reviewed_at": utc_now(),
            }
            state["revision"] += 1
            state["decisions"][command.question_id] = decision
            state["events"].append({"revision": state["revision"], **decision})
            path = self._path(snapshot)
            path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            write_json(path, state)
            path.chmod(0o600)
            return self._response(snapshot, state)
