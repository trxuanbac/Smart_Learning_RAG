"""Atomic filesystem persistence for datasets, immutable runs and safe exports."""

import json
from pathlib import Path
from threading import RLock
from typing import Any
from uuid import UUID

from app.core.exceptions import ConflictError, DomainError, NotFoundError
from app.evaluation.research_io import write_json

ARTIFACT_NAMES = frozenset(
    {
        "retrieval_experiments.csv",
        "retrieval_details.csv",
        "experiment_results.csv",
        "experiment_ranking.csv",
        "retrieval_error_analysis.csv",
        "retrieval_errors.csv",
        "generation_results.csv",
        "answer_evaluation.csv",
        "citation_results.csv",
        "out_of_scope_results.csv",
        "generation_summary.json",
        "out_of_scope_summary.json",
        "citation_summary.json",
        "research_chart_manifest.json",
        "hit_at_k_comparison.png",
        "mrr_comparison.png",
        "retrieval_latency_comparison.png",
        "answer_correctness.png",
        "citation_accuracy.png",
        "out_of_scope_rejection.png",
    }
)


class ResearchRepository:
    """Keep research state outside the eight-table business schema."""

    def __init__(self, directory: Path) -> None:
        self.directory = directory.resolve()
        self.lock = RLock()

    def _path(self, collection: str, identifier: str) -> Path:
        try:
            canonical = str(UUID(identifier))
        except (ValueError, TypeError, AttributeError):
            raise DomainError("Mã dữ liệu nghiên cứu không hợp lệ.") from None
        path = self.directory / collection / canonical
        if not path.resolve().is_relative_to(self.directory):
            raise DomainError("Đường dẫn nghiên cứu không hợp lệ.")
        return path

    def dataset_path(self, identifier: str) -> Path:
        return self._path("datasets", identifier)

    def run_path(self, identifier: str) -> Path:
        return self._path("runs", identifier)

    def _read(self, path: Path) -> dict[str, Any]:
        if not path.resolve().is_relative_to(self.directory):
            raise DomainError("Đường dẫn nghiên cứu không hợp lệ.")
        if not path.is_file():
            raise NotFoundError("Không tìm thấy dữ liệu nghiên cứu.")
        return json.loads(path.read_text(encoding="utf-8"))

    def create_dataset(self, data: dict[str, Any]) -> dict[str, Any]:
        with self.lock:
            path = self.dataset_path(data["id"]) / "dataset.json"
            if path.exists():
                raise ConflictError("Bộ câu hỏi đã tồn tại.")
            write_json(path, data)
            return data

    def get_dataset(self, identifier: str) -> dict[str, Any]:
        return self._read(self.dataset_path(identifier) / "dataset.json")

    def update_dataset(self, data: dict[str, Any], expected_revision: int) -> dict[str, Any]:
        with self.lock:
            current = self.get_dataset(data["id"])
            if current["revision"] != expected_revision:
                raise ConflictError("Bộ câu hỏi đã thay đổi. Hãy tải lại trước khi lưu.")
            updated = {**data, "revision": expected_revision + 1}
            write_json(self.dataset_path(data["id"]) / "dataset.json", updated)
            return updated

    def list_datasets(self) -> list[dict[str, Any]]:
        return self._list("datasets", "dataset.json")

    def _list(self, collection: str, filename: str) -> list[dict[str, Any]]:
        parent = self.directory / collection
        if not parent.exists():
            return []
        rows = [
            self._read(path)
            for path in parent.glob(f"*/{filename}")
            if path.resolve().is_relative_to(self.directory)
        ]
        return sorted(rows, key=lambda row: row.get("created_at", ""), reverse=True)

    def save_run(self, data: dict[str, Any]) -> None:
        with self.lock:
            write_json(self.run_path(data["id"]) / "run.json", data)

    def get_run(self, identifier: str) -> dict[str, Any]:
        return self._read(self.run_path(identifier) / "run.json")

    def list_runs(self, dataset_id: str | None = None) -> list[dict[str, Any]]:
        rows = self._list("runs", "run.json")
        return [row for row in rows if dataset_id is None or row.get("dataset_id") == dataset_id]

    def read_results(self, identifier: str) -> dict[str, Any]:
        return self._read(self.run_path(identifier) / "result.json")

    def write_results(self, identifier: str, data: dict[str, Any]) -> None:
        write_json(self.run_path(identifier) / "result.json", data)

    def artifact_path(self, identifier: str, name: str) -> Path:
        if name not in ARTIFACT_NAMES:
            raise NotFoundError("Không tìm thấy file kết quả được phép tải.")
        directory = self.run_path(identifier)
        for section in ("results", "figures"):
            path = directory / section / name
            if path.is_file() and path.resolve().is_relative_to(directory.resolve()):
                return path
        raise NotFoundError("File kết quả chưa được tạo.")
