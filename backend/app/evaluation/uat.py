"""Private, offline UAT observations; no participants or results are synthesized."""

from collections import Counter
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime
import csv
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
from typing import Annotated, Any, Literal, Self
from uuid import UUID

from filelock import FileLock, Timeout
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

TASK_IDS = tuple(f"UAT{number:02d}" for number in range(1, 18))
MAX_RECORDS = 10000
MAX_RECORD_BYTES = 64 * 1024
LOCK_TIMEOUT_SECONDS = 5
ErrorCode = Annotated[str, StringConstraints(pattern=r"^[A-Z][A-Z0-9_]{0,63}$")]


class UATObservation(BaseModel):
    """One facilitator-supplied result, with independently nullable human scores."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    session_id: UUID
    participant_user_id: UUID
    task_id: str
    test_date: date
    started_at: datetime | None
    ended_at: datetime | None
    status: Literal["COMPLETED", "FAILED", "SKIPPED"]
    error_types: list[ErrorCode] = Field(default_factory=list, max_length=100)
    assistance: bool = Field(strict=True)
    feedback: str | None = Field(default=None, max_length=4096)
    satisfaction_score: int | None = Field(default=None, strict=True, ge=1, le=5)
    observed_by_facilitator: bool = Field(strict=True)

    @model_validator(mode="after")
    def observed_consistency(self) -> Self:
        """Reject guessed durations and scores rather than filling missing observations."""
        if self.observed_by_facilitator is not True:
            raise ValueError("Only explicitly observed facilitator results can be recorded")
        if self.task_id not in TASK_IDS:
            raise ValueError("Unknown master UAT task")
        if self.status == "SKIPPED":
            if any((self.started_at, self.ended_at, self.satisfaction_score)) or (
                self.error_types or self.assistance
            ):
                raise ValueError("Skipped tasks cannot claim measured times, errors or satisfaction")
        elif self.started_at is None or self.ended_at is None:
            raise ValueError("Attempted tasks require actual start and end timestamps")
        else:
            if self.started_at.utcoffset() is None or self.ended_at.utcoffset() is None:
                raise ValueError("UAT timestamps require an explicit timezone")
            if self.ended_at < self.started_at:
                raise ValueError("UAT task end must not precede its start")
            if self.started_at.date() != self.test_date:
                raise ValueError("UAT test_date must match the actual task start date")
        return self

    @property
    def duration_seconds(self) -> float | None:
        if self.started_at is None or self.ended_at is None:
            return None
        return (self.ended_at - self.started_at).total_seconds()


def _json(value: Any) -> bytes:
    return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()


def _create_private_file(path: Path, payload: bytes) -> None:
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(descriptor, "wb") as stream:
            stream.write(payload)
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def initialize_uat_study(directory: str | Path) -> Path:
    """Create empty private storage; no user identity, observation or score is generated."""
    root = Path(directory)
    try:
        root.mkdir(parents=True, mode=0o700, exist_ok=False)
    except FileExistsError as exc:
        raise ValueError("Use a fresh study directory; existing studies are immutable") from exc
    (root / "records").mkdir(mode=0o700)
    _create_private_file(root / ".participant-key", secrets.token_bytes(32))
    _create_private_file(root / "protocol.json", _json({
        "schema_version": "uat-study-v1", "task_ids": TASK_IDS,
        "evidence_status": "FACILITATOR_RECORDED_NOT_INDEPENDENTLY_VERIFIED",
    }))
    return root


@contextmanager
def _study_lock(root: Path) -> Iterator[None]:
    _guard_storage(root)
    if not root.is_dir():
        raise ValueError("Initialize the UAT study before recording or exporting")
    try:
        with FileLock(str(root / ".lock"), timeout=LOCK_TIMEOUT_SECONDS, mode=0o600):
            _guard_storage(root)
            yield
    except Timeout:
        raise ValueError("UAT study is busy or locked; try again shortly") from None


def _guard_storage(root: Path) -> None:
    if any(path.is_symlink() for path in (
        root, root / "records", root / ".participant-key", root / "protocol.json", root / ".lock",
    )):
        raise ValueError("UAT study storage must not contain symlinks")


def _load_study(root: Path) -> tuple[bytes, list[UATObservation]]:
    """Refuse corrupt input rather than silently omitting observations from the denominator."""
    try:
        key = (root / ".participant-key").read_bytes()
        protocol = json.loads((root / "protocol.json").read_bytes())
        if len(key) != 32 or not isinstance(protocol, dict) or (
            protocol.get("schema_version") != "uat-study-v1"
        ) or (
            protocol.get("task_ids") != list(TASK_IDS)
        ):
            raise ValueError("Invalid UAT study or participant key")
        paths = sorted((root / "records").iterdir())
        if len(paths) > MAX_RECORDS:
            raise ValueError("UAT study exceeds the observation limit")
        observations = []
        sessions: dict[UUID, UUID] = {}
        seen: set[tuple[UUID, str]] = set()
        for path in paths:
            if path.is_symlink() or not path.is_file() or path.suffix != ".json" or (
                path.stat().st_size > MAX_RECORD_BYTES
            ):
                raise ValueError("Invalid UAT observation file")
            record = UATObservation.model_validate_json(path.read_bytes())
            identity = record.session_id, record.task_id
            if identity in seen or path.name != f"{record.session_id}-{record.task_id}.json":
                raise ValueError("Duplicate or misidentified UAT observation")
            seen.add(identity)
            if sessions.setdefault(record.session_id, record.participant_user_id) != (
                record.participant_user_id
            ):
                raise ValueError("A UAT session must belong to one participant")
            observations.append(record)
    except OSError as exc:
        raise ValueError("UAT study files or participant key are unavailable") from exc
    return key, observations


def record_uat_observation(directory: str | Path, payload: dict[str, Any]) -> Path:
    """Persist an explicit observed result exactly once, without accessing account tables."""
    record = UATObservation.model_validate(payload)
    root = Path(directory)
    with _study_lock(root):
        _, existing = _load_study(root)
        if len(existing) >= MAX_RECORDS:
            raise ValueError("UAT study exceeds the observation limit")
        for previous in existing:
            if previous.session_id == record.session_id:
                if previous.participant_user_id != record.participant_user_id:
                    raise ValueError("A UAT session must belong to one participant")
                if previous.task_id == record.task_id:
                    raise ValueError("This session/task already has a recorded observation")
        path = root / "records" / f"{record.session_id}-{record.task_id}.json"
        _create_private_file(path, _json(record.model_dump(mode="json")))
        return path


def _metric(numerator: int | float, denominator: int) -> dict[str, Any]:
    return {
        "value": numerator / denominator if denominator else None,
        "numerator": numerator, "denominator": denominator,
    }


def summarize_uat(observations: list[UATObservation]) -> dict[str, Any]:
    """Describe recorded tasks; missing or skipped measurements never become zeros."""
    completed = [row for row in observations if row.status == "COMPLETED"]
    failed = [row for row in observations if row.status == "FAILED"]
    scores = [row.satisfaction_score for row in observations if row.satisfaction_score is not None]
    durations = [row.duration_seconds for row in completed]
    return {
        "schema_version": "uat-summary-v1",
        "status": "RECORDED_OBSERVATIONS" if observations else "WAITING_FOR_REAL_OBSERVATIONS",
        "evidence_status": "FACILITATOR_RECORDED_NOT_INDEPENDENTLY_VERIFIED",
        "participant_count": len({row.participant_user_id for row in observations}),
        "session_count": len({row.session_id for row in observations}),
        "observation_count": len(observations),
        "task_completion_rate": _metric(len(completed), len(completed) + len(failed)),
        "task_failure_rate": _metric(len(failed), len(completed) + len(failed)),
        "skipped_count": sum(row.status == "SKIPPED" for row in observations),
        "average_completion_time_seconds": _metric(sum(durations), len(durations)),
        "satisfaction_score": _metric(sum(scores), len(scores)),
        "error_frequency": dict(sorted(Counter(
            error for row in observations for error in row.error_types
        ).items())),
        "assisted_attempt_count": sum(row.assistance for row in observations),
        "feedback_count": sum(bool(row.feedback and row.feedback.strip()) for row in observations),
        "per_task": {
            task_id: {
                "completed": sum(row.task_id == task_id and row.status == "COMPLETED"
                                 for row in observations),
                "failed": sum(row.task_id == task_id and row.status == "FAILED"
                              for row in observations),
                "skipped": sum(row.task_id == task_id and row.status == "SKIPPED"
                               for row in observations),
            } for task_id in TASK_IDS
        },
        "policy": "Attempt denominator excludes SKIPPED; completion time uses COMPLETED only; missing satisfaction stays null. No answer correctness, independent verification or representative sampling is inferred. Free feedback stays private and requires manual anonymized review.",
    }


def export_uat_study(directory: str | Path, output_directory: str | Path) -> dict[str, Any]:
    """Export fresh aggregate/CSV artifacts with study-specific pseudonyms and no free text."""
    root, output = Path(directory), Path(output_directory)
    if output.exists() or output.is_symlink():
        raise ValueError("Use a fresh export directory; existing reports are immutable")
    with _study_lock(root):
        key, observations = _load_study(root)
    summary = summarize_uat(observations)

    def alias(kind: str, identity: UUID) -> str:
        digest = hmac.new(key, f"{kind}:{identity}".encode(), hashlib.sha256).hexdigest()
        return f"{kind}-{digest[:32]}"

    try:
        output.mkdir(parents=True, mode=0o700, exist_ok=False)
    except FileExistsError as exc:
        raise ValueError("Use a fresh export directory") from exc
    _create_private_file(output / "incomplete.json", _json({"status": "INCOMPLETE"}))
    columns = (
        "participant_code", "session_code", "task_id", "test_date", "status",
        "completion_time_seconds", "error_types", "assistance", "satisfaction_score",
    )
    with (output / "observations.csv").open("x", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=columns)
        writer.writeheader()
        for row in observations:
            writer.writerow({
                "participant_code": alias("participant", row.participant_user_id),
                "session_code": alias("session", row.session_id),
                "task_id": row.task_id,
                "test_date": row.test_date.isoformat(),
                "status": row.status,
                "completion_time_seconds": row.duration_seconds,
                "error_types": ";".join(row.error_types),
                "assistance": row.assistance,
                "satisfaction_score": row.satisfaction_score,
            })
    _create_private_file(output / "summary.json", _json(summary))
    (output / "incomplete.json").unlink()
    return summary
