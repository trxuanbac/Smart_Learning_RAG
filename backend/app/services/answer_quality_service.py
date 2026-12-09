"""Version-bound quality sidecars beside immutable research runs, not new SQL tables."""

from collections.abc import Callable
from datetime import datetime, timezone
import csv
import hashlib
import io
import json
import logging
from pathlib import Path
from typing import Any
from uuid import uuid4

from pydantic import ValidationError

from app.core.config import Settings
from app.core.enums import UserRole
from app.core.exceptions import (
    ConflictError,
    DomainError,
    ForbiddenError,
    LLMError,
    NotFoundError,
    ServiceUnavailableError,
)
from app.evaluation.answer_quality import (
    CRITERIA,
    cohens_kappa,
    summarize_quality,
    validate_assessment,
)
from app.evaluation.answer_quality_schemas import (
    AnswerQualityInput,
    QualityAssessment,
    QualityJudgeResult,
)
from app.evaluation.quality_judge import PROMPT_VERSION, QualityJudgeError
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.research_io import read_csv, sha256_file, write_json
from app.models.user import User
from app.rag.schemas import RetrievedChunk
from app.schemas.answer_quality import QualityJudgeCommand, QualityReviewUpdate
from app.services.research_datasets import utc_now
from app.services.research_service import ResearchService

logger = logging.getLogger(__name__)
MAX_STATE_BYTES = 8 * 1024 * 1024
MAX_EVENTS = 1000
MAX_INPUT_BYTES = 16 * 1024 * 1024


def _fingerprint(value: Any) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False).encode()
    ).hexdigest()


def _admin(user: User) -> None:
    if user.role != UserRole.ADMIN or not user.is_active:
        raise ForbiddenError("Chỉ quản trị viên đang hoạt động được đánh giá chất lượng.")


def _default_judge(settings: Settings) -> Any:
    from app.evaluation.quality_judge import LLMQualityJudge
    from app.rag.llms.factory import create_llm_provider

    # The evaluator owns retry budget; do not multiply it by provider retries.
    configuration = settings.model_copy(
        update={
            "llm_max_retries": 0,
            "llm_timeout_seconds": settings.quality_judge_timeout_seconds,
            "llm_max_output_tokens": settings.quality_judge_max_output_tokens,
        }
    )
    return LLMQualityJudge(
        create_llm_provider(configuration),
        provider_name=configuration.llm_provider,
        model_name=configuration.llm_model_name,
        max_invalid_retries=configuration.quality_judge_max_invalid_retries,
    )


class AnswerQualityService:
    """Store actor-owned human reviews and visibly unapproved machine suggestions.

    Inputs are rebuilt from checksum-verified frozen CSVs, never client-supplied
    questions, model answers, evidence or mutable result.json display caches.
    """

    def __init__(
        self, research: ResearchService, *, judge_factory: Callable[[Settings], Any] | None = None
    ) -> None:
        self.research = research
        self.repository = research.repository
        self.settings = research.settings
        self.judge_factory = judge_factory or _default_judge

    def _inputs(self, identifier: str) -> tuple[str, dict[str, tuple[AnswerQualityInput, str]]]:
        run = self.repository.get_run(identifier)
        if (
            run.get("kind") not in {"GENERATION", "OUT_OF_SCOPE"}
            or run.get("status") != "COMPLETED"
        ):
            raise ConflictError(
                "Chỉ đánh giá chất lượng của lượt sinh hoặc ngoài phạm vi đã hoàn thành."
            )
        self.research._verify_results(run)
        name = (
            "generation_results.csv" if run["kind"] == "GENERATION" else "out_of_scope_results.csv"
        )
        if not run.get("artifact_sha256", {}).get(name):
            raise ConflictError("Lượt chạy thiếu dấu kiểm tra kết quả gốc; không thể chấm an toàn.")
        root = self.repository.run_path(identifier)
        questions_path = (root / "questions.csv").resolve()
        if not questions_path.is_relative_to(root.resolve()) or not questions_path.is_file():
            raise ConflictError("Không tìm thấy bản câu hỏi đã khóa của lượt chạy.")
        if sha256_file(questions_path) != run.get("dataset_sha256"):
            raise ConflictError("Bản câu hỏi đã khóa bị thay đổi.")
        results_path = self.repository.artifact_path(identifier, name)
        if any(path.stat().st_size > MAX_INPUT_BYTES for path in (questions_path, results_path)):
            raise ConflictError(
                "Lượt chạy quá lớn để chấm trong một hồ sơ; hãy dùng bộ câu hỏi nhỏ hơn."
            )
        try:
            questions = {
                question.question_id: question
                for question in load_evaluation_dataset(questions_path)
            }
            rows = read_csv(results_path, {"question_id", "question", "system_answer", "sources"})
            if len(rows) > 1000:
                raise ValueError("Too many questions")
            allowed = {entry["document_id"] for entry in run["documents"]}
            inputs: dict[str, tuple[AnswerQualityInput, str]] = {}
            for row in rows:
                question = questions[row["question_id"]]
                if row["question_id"] in inputs or row["question"] != question.question:
                    raise ValueError("Question identity mismatch")
                if (
                    "reference_answer" in row
                    and row["reference_answer"] != question.reference_answer
                ):
                    raise ValueError("Reference identity mismatch")
                if (question.question_type == "OUT_OF_SCOPE") != (run["kind"] == "OUT_OF_SCOPE"):
                    raise ValueError("Wrong evaluation kind")
                sources = [
                    RetrievedChunk.model_validate(source) for source in json.loads(row["sources"])
                ]
                if any(source.document_id not in allowed for source in sources):
                    raise ValueError("Unscoped evidence")
                item = AnswerQualityInput(
                    question_id=question.question_id,
                    question=question.question,
                    reference_answer=question.reference_answer,
                    system_answer=row["system_answer"],
                    sources=sources,
                    expected_behavior="REFUSAL"
                    if question.question_type == "OUT_OF_SCOPE"
                    else None,
                )
                inputs[item.question_id] = item, question.question_type
        except (ValueError, KeyError, TypeError, ValidationError):
            raise ConflictError(
                "Đầu vào đánh giá không khớp bản câu hỏi/kết quả/nguồn đã khóa."
            ) from None
        fingerprint = _fingerprint(
            {key: item.model_dump(mode="json") for key, (item, _) in inputs.items()}
        )
        return fingerprint, inputs

    def _path(self, identifier: str, fingerprint: str) -> Path:
        path = self.repository.run_path(identifier) / "quality" / f"{fingerprint}.json"
        root = self.repository.run_path(identifier).resolve()
        if path.is_symlink() or path.parent.is_symlink() or not path.resolve().is_relative_to(root):
            raise DomainError("Đường dẫn đánh giá không hợp lệ.")
        return path

    def _read(self, identifier: str, fingerprint: str) -> dict[str, Any]:
        path = self._path(identifier, fingerprint)
        if not path.exists():
            return {
                "schema_version": "1",
                "run_id": identifier,
                "input_fingerprint": fingerprint,
                "revision": 0,
                "reviews": {},
                "ai_assessments": {},
                "events": [],
            }
        if path.stat().st_size > MAX_STATE_BYTES:
            raise ConflictError("Hồ sơ đánh giá vượt giới hạn đọc an toàn.")
        try:
            state = self.repository._read(path)
            if state["run_id"] != identifier or state["input_fingerprint"] != fingerprint:
                raise ValueError("Wrong input fingerprint")
            if type(state["revision"]) is not int or state["revision"] < 0:
                raise ValueError("Invalid revision")
            if (
                state.get("schema_version") != "1"
                or not isinstance(state.get("reviews"), dict)
                or not isinstance(state.get("ai_assessments"), dict)
                or not isinstance(state.get("events"), list)
            ):
                raise ValueError("Invalid state containers")
            if len(state["events"]) > MAX_EVENTS:
                raise ValueError("Too many review events")
            for question_reviews in state["reviews"].values():
                if not isinstance(question_reviews, dict):
                    raise ValueError("Invalid reviewer map")
                for reviewer_id, review in question_reviews.items():
                    if not isinstance(review, dict) or review.get("reviewer_id") != reviewer_id:
                        raise ValueError("Wrong reviewer identity")
                    QualityReviewUpdate.model_validate(
                        {
                            "expected_revision": state["revision"],
                            "assessment": review["assessment"],
                            "decision": review["decision"],
                            "verified_against_sources": review["verified_against_sources"],
                            "notes": review["notes"],
                        }
                    )
            for attempts in state["ai_assessments"].values():
                if not isinstance(attempts, list):
                    raise ValueError("Invalid AI history")
                for attempt in attempts:
                    if not isinstance(attempt, dict) or attempt.get("status") not in {
                        "PROCESSING",
                        "COMPLETED",
                        "FAILED",
                    }:
                        raise ValueError("Invalid AI status")
                    if datetime.fromisoformat(attempt["created_at"]).tzinfo is None:
                        raise ValueError("AI timestamp requires timezone")
                    if attempt["status"] == "COMPLETED":
                        QualityJudgeResult.model_validate_json(
                            json.dumps(attempt["result"], allow_nan=False)
                        )
            return state
        except (ValueError, KeyError, TypeError):
            raise ConflictError(
                "Hồ sơ đánh giá không hợp lệ; giữ bản gốc và kiểm tra lại."
            ) from None

    def _save(self, identifier: str, state: dict[str, Any]) -> None:
        if (
            len(state["events"]) > MAX_EVENTS
            or len(json.dumps(state, ensure_ascii=False).encode()) > MAX_STATE_BYTES
        ):
            raise ConflictError("Hồ sơ đánh giá đã đầy; hãy xuất và lưu trữ trước khi chấm thêm.")
        path = self._path(identifier, state["input_fingerprint"])
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        path.parent.chmod(0o700)
        write_json(path, state)
        path.chmod(0o600)

    @staticmethod
    def _revision(state: dict[str, Any], expected: int) -> None:
        if state["revision"] != expected:
            raise ConflictError("Bản chấm đã thay đổi. Hãy tải lại trước khi lưu.")

    def _response(
        self,
        state: dict[str, Any],
        inputs: dict[str, tuple[AnswerQualityInput, str]],
        user: User,
    ) -> dict[str, Any]:
        try:
            return self._build_response(state, inputs, user)
        except (ValueError, TypeError, KeyError, AttributeError):
            raise ConflictError(
                "Hồ sơ đánh giá không hợp lệ; giữ bản gốc và kiểm tra lại."
            ) from None

    def _build_response(
        self, state: dict[str, Any], inputs: dict[str, tuple[AnswerQualityInput, str]], user: User
    ) -> dict[str, Any]:
        human, ai, questions = [], [], []
        by_reviewer: dict[str, dict[str, dict[str, Any]]] = {}
        for question_id, (item, question_type) in inputs.items():
            reviews = list(state["reviews"].get(question_id, {}).values())
            for review in reviews:
                assessment = QualityAssessment.model_validate(review["assessment"])
                validate_assessment(item, assessment)
                if review["decision"] == "APPROVED":
                    human.append((item, assessment))
                    by_reviewer.setdefault(review["reviewer_id"], {})[question_id] = review
            attempts = state["ai_assessments"].get(question_id, [])
            # Latest completed suggestion per answer; failed/draft attempts are not zeros.
            completed = [entry for entry in attempts if entry["status"] == "COMPLETED"]
            if completed:
                assessment = QualityAssessment.model_validate(completed[-1]["result"]["assessment"])
                ai.append((item, validate_assessment(item, assessment)))
            questions.append(
                {
                    **item.model_dump(mode="json"),
                    "question_type": question_type,
                    "reviews": reviews,
                    "ai_assessments": attempts,
                }
            )
        agreement = []
        reviewers = sorted(by_reviewer)
        for index, first in enumerate(reviewers):
            for second in reviewers[index + 1 :]:
                for criterion in CRITERIA:
                    left = {
                        key: row["assessment"]["criteria"].get(criterion)
                        for key, row in by_reviewer[first].items()
                    }
                    right = {
                        key: row["assessment"]["criteria"].get(criterion)
                        for key, row in by_reviewer[second].items()
                    }
                    metric = cohens_kappa(left, right)
                    agreement.append(
                        {
                            "reviewer_a": first,
                            "reviewer_b": second,
                            "criterion": criterion,
                            **metric.model_dump(mode="json"),
                        }
                    )
        human_summary = {
            key: value.model_dump(mode="json") for key, value in summarize_quality(human).items()
        }
        ai_summary = {
            key: value.model_dump(mode="json") for key, value in summarize_quality(ai).items()
        }
        return {
            "run_id": state["run_id"],
            "revision": state["revision"],
            "input_fingerprint": state["input_fingerprint"],
            "current_reviewer_id": str(user.id),
            "judge_enabled": self.settings.quality_judge_enabled,
            "judge_model": {
                "provider": self.settings.llm_provider,
                "model": self.settings.llm_model_name,
                "prompt_version": PROMPT_VERSION,
            },
            "questions": questions,
            "summary": {"human": human_summary, "ai": ai_summary},
            "agreement": agreement,
            "events": state["events"],
            "approved_review_count": len(human),
            "assessed_answers": len({item.question_id for item, _ in human}),
            "human_approval_policy": "APPROVED approves this assessment, not the factual correctness of the answer",
        }

    def get(self, identifier: str, user: User) -> dict[str, Any]:
        """Read only; an empty quality view never creates reviews or scores."""
        _admin(user)
        with self.repository.lock:
            fingerprint, inputs = self._inputs(identifier)
            return self._response(self._read(identifier, fingerprint), inputs, user)

    def review(
        self, identifier: str, question_id: str, user: User, command: QualityReviewUpdate
    ) -> dict[str, Any]:
        """Append server-identified human history against the verified answer revision."""
        _admin(user)
        with self.repository.lock:
            fingerprint, inputs = self._inputs(identifier)
            if question_id not in inputs:
                raise NotFoundError("Câu hỏi không thuộc lượt đánh giá này.")
            state = self._read(identifier, fingerprint)
            self._response(state, inputs, user)
            self._revision(state, command.expected_revision)
            try:
                assessment = validate_assessment(inputs[question_id][0], command.assessment)
            except (ValueError, ValidationError):
                raise DomainError(
                    "Luận điểm, trích dẫn hoặc đoạn bằng chứng không khớp nguồn đã khóa."
                ) from None
            record = {
                "reviewer_id": str(user.id),
                "reviewer_name": user.full_name,
                "reviewed_at": utc_now(),
                "decision": command.decision,
                "verified_against_sources": command.verified_against_sources,
                "notes": command.notes,
                "assessment": assessment.model_dump(mode="json"),
            }
            state["reviews"].setdefault(question_id, {})[str(user.id)] = record
            state["revision"] += 1
            state["events"].append(
                {
                    "revision": state["revision"],
                    "question_id": question_id,
                    "kind": "HUMAN_REVIEW",
                    **record,
                }
            )
            self._save(identifier, state)
            logger.info(
                "Quality review saved: revision=%d decision=%s", state["revision"], command.decision
            )
            return self._response(state, inputs, user)

    def judge(
        self, identifier: str, question_id: str, user: User, command: QualityJudgeCommand
    ) -> dict[str, Any]:
        """Run one explicitly requested judge, preserving failures separately from scores."""
        _admin(user)
        if not self.settings.quality_judge_enabled:
            raise ServiceUnavailableError("Đánh giá bằng AI chưa được bật trong cấu hình.")
        with self.repository.lock:
            fingerprint, inputs = self._inputs(identifier)
            if question_id not in inputs:
                raise NotFoundError("Câu hỏi không thuộc lượt đánh giá này.")
            state = self._read(identifier, fingerprint)
            self._response(state, inputs, user)
            self._revision(state, command.expected_revision)
            now = datetime.now(timezone.utc)
            for attempts in state["ai_assessments"].values():
                for attempt in attempts:
                    if attempt["status"] == "PROCESSING":
                        elapsed = (
                            now - datetime.fromisoformat(attempt["created_at"])
                        ).total_seconds()
                        if elapsed < self.settings.quality_judge_timeout_seconds * 2 + 30:
                            raise ConflictError("Lượt chấm bằng AI trước đang xử lý.")
                        attempt.update(status="FAILED", error_type="INTERRUPTED")
            attempt = {
                "id": str(uuid4()),
                "created_at": utc_now(),
                "reviewer_id": str(user.id),
                "status": "PROCESSING",
            }
            state["ai_assessments"].setdefault(question_id, []).append(attempt)
            state["revision"] += 1
            self._save(identifier, state)
        failure: Exception | None = None
        result = None
        try:
            result = self.judge_factory(self.settings).evaluate(inputs[question_id][0])
            result = QualityJudgeResult.model_validate_json(result.model_dump_json())
            validate_assessment(inputs[question_id][0], result.assessment)
        except Exception as error:
            failure = error
        with self.repository.lock:
            current_fingerprint, current_inputs = self._inputs(identifier)
            if current_fingerprint != fingerprint:
                raise ConflictError("Đầu vào đã thay đổi trong lúc chấm.")
            state = self._read(identifier, fingerprint)
            current = next(
                entry
                for entry in state["ai_assessments"][question_id]
                if entry["id"] == attempt["id"]
            )
            if failure is not None:
                metadata = (
                    failure.metadata()
                    if isinstance(failure, QualityJudgeError)
                    else {"error_type": type(failure).__name__}
                )
                current.update(status="FAILED", **metadata)
                logger.warning("Quality judge failed: type=%s", type(failure).__name__)
            else:
                current.update(status="COMPLETED", result=result.model_dump(mode="json"))
            state["revision"] += 1
            state["events"].append(
                {
                    "revision": state["revision"],
                    "question_id": question_id,
                    "kind": "AI_JUDGE",
                    "attempt_id": attempt["id"],
                    "status": current["status"],
                    "created_at": utc_now(),
                }
            )
            self._save(identifier, state)
            response = self._response(state, current_inputs, user)
        if failure is not None:
            raise LLMError(
                "Không hoàn tất đánh giá bằng AI; không có điểm nào được tự điền."
            ) from None
        return response

    def export_csv(self, identifier: str, user: User) -> bytes:
        """Export reviewed cells only with explicit unscored values and safe strings."""
        state = self.get(identifier, user)
        stream = io.StringIO(newline="")
        columns = ("question_id", "reviewer_id", "decision", "reviewed_at", *CRITERIA, "notes")
        writer = csv.DictWriter(stream, fieldnames=columns)
        writer.writeheader()
        for question in state["questions"]:
            for review in question["reviews"]:
                row = {
                    "question_id": question["question_id"],
                    **{
                        key: review[key]
                        for key in ("reviewer_id", "decision", "reviewed_at", "notes")
                    },
                    **review["assessment"]["criteria"],
                }
                # This separate report is spreadsheet-safe; official CSVs stay verbatim.
                writer.writerow(
                    {
                        key: (
                            "'" + value
                            if isinstance(value, str)
                            and value.lstrip().startswith(("=", "+", "-", "@"))
                            else value
                        )
                        for key, value in row.items()
                    }
                )
        return stream.getvalue().encode("utf-8-sig")
