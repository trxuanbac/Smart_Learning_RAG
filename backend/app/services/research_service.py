"""Own durable research jobs, immutable inputs and human score updates."""

import json
import logging
import shutil
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
from uuid import uuid4

from filelock import FileLock, Timeout
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import ConfigurationError, ConflictError, DomainError, NotFoundError
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.experiment_runner import ExperimentConfig, load_experiments
from app.evaluation.generation_evaluator import ANSWER_COLUMNS
from app.evaluation.research_corpus import EXPERIMENTS_PATH, validate_index_directory
from app.evaluation.research_io import (
    research_settings_from_snapshot, retrieval_metadata, sha256_file, write_csv, write_json,
)
from app.evaluation.research_scoring import summarize_manual_answers
from app.repositories.research_repository import ARTIFACT_NAMES, ResearchRepository
from app.rag.llms.factory import validate_llm_configuration
from app.rag.answer_policy import answer_policy_metadata
from app.schemas.research import ResearchRunCreate, ResearchScoreUpdate
from app.services.research_datasets import ResearchDatasetService, csv_bytes, utc_now

logger = logging.getLogger(__name__)
Worker = Callable[[Settings, Path], dict[str, Any]]
PUBLIC_RUN_FIELDS = (
    "id",
    "dataset_id",
    "dataset_revision",
    "kind",
    "status",
    "experiment_ids",
    "experiment_id",
    "source_run_id",
    "created_at",
    "started_at",
    "finished_at",
    "error",
    "stage",
    "score_threshold",
)


class ResearchService:
    """Coordinate one local executor without retaining HTTP database sessions."""

    def __init__(self, settings: Settings, worker: Worker | None = None) -> None:
        root = settings.research_storage_path.resolve()
        for protected in (settings.chroma_persist_directory, settings.upload_directory):
            try:
                validate_index_directory(root, protected)
            except ValueError:
                raise DomainError(
                    "Storage nghiên cứu phải tách khỏi upload và index ứng dụng."
                ) from None
        self.settings = settings
        self.repository = ResearchRepository(root)
        self.datasets = ResearchDatasetService(settings, self.repository)
        root.mkdir(parents=True, exist_ok=True)
        if not (root / ".coordinator.lock").resolve().is_relative_to(root):
            raise DomainError("Đường dẫn khóa nghiên cứu không hợp lệ.")
        self._ownership = FileLock(root / ".coordinator.lock", thread_local=False)
        try:
            self._ownership.acquire(timeout=0)
        except Timeout:
            raise ConflictError(
                "Storage nghiên cứu đang được backend khác sử dụng. Chạy một backend worker."
            ) from None
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="research")
        self._worker = worker
        self._closed = False
        for run in self.repository.list_runs():
            if run.get("status") in {"PENDING", "RUNNING"}:
                run.update(
                    {
                        "status": "FAILED",
                        "stage": "Đã gián đoạn",
                        "finished_at": utc_now(),
                        "error": "Lượt chạy bị gián đoạn khi hệ thống dừng. Hãy tạo lượt chạy mới.",
                    }
                )
                self.repository.save_run(run)

    def close(self) -> None:
        """Finish owned work before releasing the process coordinator lock."""
        if not self._closed:
            self._closed = True
            self._executor.shutdown(wait=True)
            self._ownership.release()

    @staticmethod
    def public_run(run: dict[str, Any]) -> dict[str, Any]:
        return {name: run.get(name) for name in PUBLIC_RUN_FIELDS}

    @staticmethod
    def configs() -> list[dict[str, Any]]:
        return [config.model_dump() for config in load_experiments(EXPERIMENTS_PATH)]

    def runs(self, dataset_id: str | None = None) -> list[dict[str, Any]]:
        return [self.public_run(run) for run in self.repository.list_runs(dataset_id)]

    def get_run(self, identifier: str) -> dict[str, Any]:
        return self.public_run(self.repository.get_run(identifier))

    def _selection(
        self, request: ResearchRunCreate, dataset: dict[str, Any]
    ) -> tuple[list[ExperimentConfig], dict[str, Any] | None]:
        if request.kind == "RETRIEVAL":
            available = {item.experiment_id: item for item in load_experiments(EXPERIMENTS_PATH)}
            selected = request.experiment_ids
            if (
                not selected
                or len(set(selected)) != len(selected)
                or any(item not in available for item in selected)
            ):
                raise DomainError("Chọn ít nhất một cấu hình thực nghiệm hợp lệ, không trùng lặp.")
            return [available[item] for item in selected], None
        if not request.experiment_id or not request.source_run_id:
            raise DomainError(
                "Phải chọn rõ lượt retrieval đã hoàn thành và cấu hình dùng để đánh giá."
            )
        source = self.repository.get_run(str(request.source_run_id))
        if (
            source["kind"] != "RETRIEVAL"
            or source["status"] != "COMPLETED"
            or source["dataset_id"] != dataset["id"]
            or source["dataset_revision"] != dataset["revision"]
        ):
            raise DomainError(
                "Lượt nguồn phải hoàn thành và dùng đúng phiên bản bộ câu hỏi hiện tại."
            )
        directory = self.repository.run_path(source["id"])
        for filename, key in (
            ("questions.csv", "dataset_sha256"),
            ("experiments.json", "experiments_sha256"),
        ):
            path = directory / filename
            if (
                not path.resolve().is_relative_to(directory)
                or not path.is_file()
                or sha256_file(path) != source.get(key)
            ):
                raise ConflictError(
                    "Đầu vào của lượt nguồn đã thay đổi. Hãy tạo lượt retrieval mới."
                )
        if (
            source.get("model_configuration", {}).get("embedding_model")
            != self.settings.embedding_model_name
        ):
            raise DomainError(
                "Mô hình embedding đã thay đổi. Hãy chạy retrieval với mô hình hiện tại trước khi đánh giá câu trả lời."
            )
        configs = [
            ExperimentConfig.model_validate(item)
            for item in json.loads((directory / "experiments.json").read_text(encoding="utf-8"))
        ]
        selected = next(
            (item for item in configs if item.experiment_id == request.experiment_id), None
        )
        if selected is None or selected.top_k > 20:
            raise DomainError(
                "Cấu hình phải thuộc lượt retrieval đã chọn và có Top-K không vượt quá 20."
            )
        try:
            validate_llm_configuration(self.settings)
        except ConfigurationError:
            variable = "GEMINI_API_KEY" if self.settings.llm_provider == "gemini" else "OPENAI_API_KEY"
            raise DomainError(
                f"Chưa cấu hình {variable}. Retrieval vẫn chạy được; đánh giá câu trả lời cần API key."
            ) from None
        selected_questions = [
            row
            for row in dataset["questions"]
            if (row["question_type"] == "OUT_OF_SCOPE") == (request.kind == "OUT_OF_SCOPE")
        ]
        if not selected_questions:
            raise DomainError("Bộ câu hỏi không có loại câu cần dùng cho bước đánh giá này.")
        return [selected], source

    def start_run(self, session: Session, request: ResearchRunCreate) -> dict[str, Any]:
        """Validate first, snapshot files and publish PENDING before queueing work."""
        with self.repository.lock:
            if self._closed:
                raise ConflictError("Hệ thống nghiên cứu đang dừng.")
            dataset = self.repository.get_dataset(str(request.dataset_id))
            configs, parent = self._selection(request, dataset)
            sources = {}
            if parent is None:
                sources = self.datasets.sources(session, dataset["document_ids"])
                validation = self.datasets._validation(dataset["questions"], sources)
                if not validation["valid"]:
                    raise DomainError(
                        "Bộ câu hỏi chưa hợp lệ. Hãy kiểm tra và sửa dữ liệu trước khi chạy."
                    )
            if any(
                run["status"] in {"PENDING", "RUNNING"}
                for run in self.repository.list_runs(dataset["id"])
            ):
                raise ConflictError(
                    "Bộ dữ liệu này đang có lượt chạy. Hãy đợi hoàn thành trước khi tạo lượt mới."
                )
            identifier = str(uuid4())
            directory = self.repository.run_path(identifier)
            directory.mkdir(parents=True)
            try:
                documents = []
                if parent:
                    original = self.repository.run_path(parent["id"])
                    for entry in parent["documents"]:
                        path = (original / entry["relative_file_path"]).resolve()
                        if (
                            not path.is_relative_to(original)
                            or sha256_file(path) != entry["sha256"]
                        ):
                            raise DomainError("Bản chụp tài liệu nguồn đã thay đổi.")
                        target = directory / entry["relative_file_path"]
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(path, target)
                        documents.append(dict(entry))
                    shutil.copyfile(original / "questions.csv", directory / "questions.csv")
                else:
                    for source in sources.values():
                        relative = Path("corpus") / source["id"] / source["file_name"]
                        target = directory / relative
                        target.parent.mkdir(parents=True, exist_ok=True)
                        before = sha256_file(source["path"])
                        shutil.copyfile(source["path"], target)
                        if sha256_file(target) != before:
                            raise DomainError("PDF thay đổi trong lúc tạo bản chụp. Hãy chạy lại.")
                        documents.append(
                            {
                                "document_id": source["id"],
                                "document_name": source["file_name"],
                                "relative_file_path": relative.as_posix(),
                                "sha256": before,
                                "page_count": source["page_count"],
                            }
                        )
                    (directory / "questions.csv").write_bytes(csv_bytes(dataset["questions"]))
                questions = load_evaluation_dataset(directory / "questions.csv")
                validate_dataset_sources(
                    questions,
                    {
                        item["document_id"]: str(directory / item["relative_file_path"])
                        for item in documents
                    },
                )
                write_json(
                    directory / "experiments.json", [config.model_dump() for config in configs]
                )
                run = {
                    "id": identifier,
                    "dataset_id": dataset["id"],
                    "dataset_revision": dataset["revision"],
                    "kind": request.kind,
                    "status": "PENDING",
                    "experiment_ids": [item.experiment_id for item in configs],
                    "experiment_id": request.experiment_id if parent else None,
                    "source_run_id": parent["id"] if parent else None,
                    "score_threshold": request.score_threshold
                    if request.score_threshold is not None
                    else self.settings.rag_score_threshold,
                    "created_at": utc_now(),
                    "started_at": None,
                    "finished_at": None,
                    "error": None,
                    "stage": "Đang chờ xử lý",
                    "documents": documents,
                    "dataset_sha256": sha256_file(directory / "questions.csv"),
                    "experiments_sha256": sha256_file(directory / "experiments.json"),
                    "model_configuration": {
                        "embedding_model": self.settings.embedding_model_name,
                        "llm_provider": self.settings.llm_provider,
                        "llm_model": self.settings.llm_model_name,
                        "answer_policy": answer_policy_metadata(self.settings),
                        **retrieval_metadata(self.settings),
                        "require_citations": self.settings.rag_require_citations,
                        "gemini_thinking_level": self.settings.gemini_thinking_level
                        if self.settings.llm_provider == "gemini" else None,
                    },
                }
                self.repository.save_run(run)
                self._executor.submit(self._execute, identifier)
            except Exception:
                shutil.rmtree(directory, ignore_errors=True)
                raise
            return self.public_run(run)

    def _execute(self, identifier: str) -> None:
        directory = self.repository.run_path(identifier)
        with self.repository.lock:
            run = self.repository.get_run(identifier)
            run.update(
                {
                    "status": "RUNNING",
                    "started_at": utc_now(),
                    "stage": "Đang dựng index và đánh giá",
                }
            )
            self.repository.save_run(run)
        try:
            if sha256_file(directory / "questions.csv") != run["dataset_sha256"]:
                raise ValueError("Dataset snapshot changed")
            if sha256_file(directory / "experiments.json") != run["experiments_sha256"]:
                raise ValueError("Configuration snapshot changed")
            for document in run["documents"]:
                if sha256_file(directory / document["relative_file_path"]) != document["sha256"]:
                    raise ValueError("Document snapshot changed")
            configuration = research_settings_from_snapshot(
                self.settings, run.get("model_configuration"),
            )
            if self._worker is None:
                from app.evaluation.web_runner import execute_research_job

                result = execute_research_job(configuration, directory)
            else:
                result = self._worker(configuration, directory)
            result["artifacts"] = [
                name for name in result.get("artifacts", []) if name in ARTIFACT_NAMES
            ]
            with self.repository.lock:
                self.repository.write_results(identifier, result)
                run["artifact_sha256"] = {
                    name: sha256_file(self.repository.artifact_path(identifier, name))
                    for name in result["artifacts"]
                    if (name.endswith(".csv") and name != "answer_evaluation.csv")
                    or (name.endswith("_summary.json"))
                }
                run.update({"status": "COMPLETED", "finished_at": utc_now(), "stage": "Hoàn thành"})
                self.repository.save_run(run)
        except Exception:
            logger.exception("Research job failed: run_id=%s", identifier)
            with self.repository.lock:
                run.update(
                    {
                        "status": "FAILED",
                        "finished_at": utc_now(),
                        "stage": "Thất bại",
                        "error": "Không hoàn thành được lượt chạy. Kiểm tra PDF, mô hình embedding hoặc dịch vụ LLM rồi tạo lượt mới.",
                    }
                )
                self.repository.save_run(run)

    def results(self, identifier: str) -> dict[str, Any]:
        with self.repository.lock:
            run = self.repository.get_run(identifier)
            if run["status"] == "COMPLETED":
                self._verify_results(run)
                result = self.repository.read_results(identifier)
            else:
                result = {
                    "retrieval": [],
                    "ranking": [],
                    "generation": [],
                    "out_of_scope_results": [],
                    "manual_scores": None,
                    "citation": None,
                    "out_of_scope": None,
                    "performance": None,
                    "artifacts": [],
                    "model_information": {},
                }
            return {**result, "run": self.public_run(run)}

    def artifact(self, identifier: str, name: str) -> Path:
        run = self.repository.get_run(identifier)
        if run["status"] != "COMPLETED":
            raise ConflictError("Kết quả chỉ được tải sau khi lượt chạy hoàn thành.")
        self._verify_results(run)
        return self.repository.artifact_path(identifier, name)

    def _verify_results(self, run: dict[str, Any]) -> None:
        """Refuse changed measured outputs before display, scoring or export."""
        for name, expected in run.get("artifact_sha256", {}).items():
            try:
                path = self.repository.artifact_path(run["id"], name)
            except NotFoundError:
                raise ConflictError(
                    "File kết quả đã thay đổi hoặc bị thiếu. Hãy giữ nguyên kết quả đo."
                ) from None
            if sha256_file(path) != expected:
                raise ConflictError(
                    "File kết quả đã thay đổi hoặc bị thiếu. Hãy giữ nguyên kết quả đo."
                )

    def document_file(self, identifier: str, document_id: str) -> tuple[Path, str]:
        run = self.repository.get_run(identifier)
        entry = next(
            (item for item in run["documents"] if item["document_id"] == document_id), None
        )
        if entry is None:
            raise NotFoundError("Tài liệu không thuộc lượt thực nghiệm.")
        directory = self.repository.run_path(identifier)
        path = (directory / entry["relative_file_path"]).resolve()
        if not path.is_relative_to(directory) or not path.is_file():
            raise NotFoundError("Không tìm thấy bản chụp PDF.")
        return path, entry["document_name"]

    def save_score(
        self, identifier: str, question_id: str, command: ResearchScoreUpdate
    ) -> dict[str, Any]:
        """Validate all derived artifacts before publishing a new human score revision."""
        from app.evaluation.research_visualization import generate_research_charts
        from app.evaluation.web_runner import RESEARCH_PLOT_LOCK

        with self.repository.lock:
            run = self.repository.get_run(identifier)
            if run["kind"] != "GENERATION" or run["status"] != "COMPLETED":
                raise ConflictError("Chỉ chấm điểm cho lượt tạo câu trả lời đã hoàn thành.")
            self._verify_results(run)
            result = self.repository.read_results(identifier)
            manual = result.get("manual_scores")
            if not manual or manual["revision"] != command.expected_revision:
                raise ConflictError("Điểm đã thay đổi. Hãy tải lại trước khi lưu.")
            row = next(
                (item for item in manual["rows"] if item["question_id"] == question_id), None
            )
            if row is None:
                raise NotFoundError("Câu hỏi không thuộc kết quả cần chấm.")
            row.update(
                {
                    name: getattr(command, name)
                    for name in (
                        "correctness_score",
                        "faithfulness_score",
                        "citation_score",
                        "notes",
                    )
                }
            )
            directory = self.repository.run_path(identifier)
            with TemporaryDirectory(dir=directory, prefix=".scoring-") as temporary:
                staging = Path(temporary)
                for name in ("generation_results.csv", "citation_results.csv"):
                    if (directory / "results" / name).exists():
                        shutil.copyfile(directory / "results" / name, staging / name)
                export = [
                    {
                        key: ("" if item.get(key) is None else item.get(key, ""))
                        for key in ANSWER_COLUMNS
                    }
                    for item in manual["rows"]
                ]
                write_csv(staging / "answer_evaluation.csv", export, ANSWER_COLUMNS)
                manual["summary"] = summarize_manual_answers(
                    staging / "answer_evaluation.csv", staging / "generation_results.csv"
                )
                manual["revision"] += 1
                with RESEARCH_PLOT_LOCK:
                    generated = generate_research_charts(staging, staging / "figures")
                (staging / "answer_evaluation.csv").replace(
                    directory / "results/answer_evaluation.csv"
                )
                (directory / "figures").mkdir(exist_ok=True)
                for path in generated:
                    path.replace(directory / "figures" / path.name)
                chart_manifest = staging / "figures/research_chart_manifest.json"
                if chart_manifest.exists():
                    chart_manifest.replace(directory / "figures/research_chart_manifest.json")
                # Clearing all correctness cells must remove a prior correctness chart.
                if not manual["summary"]["correctness_score"]["count"]:
                    (directory / "figures/answer_correctness.png").unlink(missing_ok=True)
                result["artifacts"] = sorted(
                    path.name
                    for section in ("results", "figures")
                    for path in (directory / section).iterdir()
                    if path.is_file() and path.name in ARTIFACT_NAMES
                )
                self.repository.write_results(identifier, result)
            return {**result, "run": self.public_run(run)}
