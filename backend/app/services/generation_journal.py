"""Bounded private operational retention for generations with no committed message."""

import json
import logging
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any
from filelock import FileLock, Timeout

from app.rag.llms.telemetry import (
    ERROR_TYPES,
    MAX_REQUESTS,
    finite_measurement,
    safe_model,
    token_count,
    observation_id,
)

logger = logging.getLogger(__name__)
MAX_BYTES = 8 * 1024 * 1024
MAX_RECORDS = 2000


def clean_requests(value: Any) -> list[dict[str, Any]]:
    """Allowlist every retained field; corrupt/untrusted observations are omitted."""
    from datetime import datetime

    if not isinstance(value, list):
        return []
    result = []
    for item in value[:MAX_REQUESTS]:
        if (
            not isinstance(item, dict)
            or not isinstance(item.get("provider"), str)
            or item.get("provider") not in {"gemini", "openai"}
            or not isinstance(item.get("status"), str)
            or item.get("status") not in {"SUCCESS", "FAILURE"}
        ):
            continue
        try:
            timestamp = datetime.fromisoformat(item["started_at"])
            if timestamp.tzinfo is None:
                continue
        except (KeyError, ValueError, TypeError):
            continue
        result.append(
            {
                "provider": item["provider"],
                "request_id": observation_id(item.get("request_id")),
                "model": safe_model(str(item.get("model", ""))),
                "started_at": timestamp.isoformat(),
                "status": item["status"],
                "error_type": item.get("error_type")
                if isinstance(item.get("error_type"), str) and item["error_type"] in ERROR_TYPES
                else None,
                "latency_ms": finite_measurement(item.get("latency_ms")),
                "input_tokens": token_count(item.get("input_tokens")),
                "output_tokens": token_count(item.get("output_tokens")),
            }
        )
    return result


def clean_generation(value: dict[str, Any]) -> dict[str, Any]:
    """Keep coverage and deduplication metadata without retaining arbitrary fields."""
    from datetime import datetime, timezone

    result = {
        "version": 1,
        "operation_id": observation_id(value.get("operation_id")),
        "dropped_requests": token_count(value.get("dropped_requests")) or 0,
        "requests": clean_requests(value.get("requests")),
    }
    for field in ("request_started_min", "request_started_max"):
        try:
            timestamp = datetime.fromisoformat(value[field])
            result[field] = (
                timestamp.astimezone(timezone.utc).isoformat() if timestamp.tzinfo else None
            )
        except (KeyError, TypeError, ValueError):
            result[field] = None
    return result


class GenerationJournal:
    """Cross-process locked, size-limited atomic JSON; never a source of chat text."""

    def __init__(self, root: Path, *, limit: int = MAX_RECORDS) -> None:
        self.root = Path(root)
        self.path = self.root / "_operations" / "generation_failures.json"
        self.limit = min(MAX_RECORDS, max(1, limit))

    def _safe(self) -> bool:
        return not any(
            part.is_symlink()
            for part in (
                self.root,
                *self.root.parents,
                self.path.parent,
                self.path,
                self.path.with_suffix(".lock"),
            )
        )

    def _state(self) -> dict[str, Any]:
        empty = {"version": 1, "dropped_records": 0, "records": [], "status": "MISSING"}
        try:
            if not self._safe():
                return {**empty, "status": "UNAVAILABLE"}
            if not self.path.exists():
                return empty
            if self.path.stat().st_size > MAX_BYTES:
                return {**empty, "status": "OVERSIZED"}
            descriptor = os.open(self.path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
            with os.fdopen(descriptor, encoding="utf-8") as source:
                raw = source.read(MAX_BYTES + 1)
            if len(raw.encode()) > MAX_BYTES:
                return {**empty, "status": "OVERSIZED"}
            value = json.loads(raw)
            if value.get("version") != 1 or not isinstance(value.get("records"), list):
                return {**empty, "status": "CORRUPT"}
            records = []
            for row in value["records"][-self.limit :]:
                if not isinstance(row, dict) or not isinstance(row.get("requests"), list):
                    return {**empty, "status": "CORRUPT"}
                cleaned = clean_generation(row)
                if len(cleaned["requests"]) != len(row["requests"]):
                    return {**empty, "status": "CORRUPT"}
                if "dropped_requests" in row and token_count(row["dropped_requests"]) is None:
                    return {**empty, "status": "CORRUPT"}
                records.append(cleaned)
            return {
                "version": 1,
                "status": "OK",
                "dropped_records": max(0, int(value.get("dropped_records", 0))),
                "records": records,
            }
        except OSError:
            return {**empty, "status": "UNAVAILABLE"}
        except (ValueError, TypeError, AttributeError):
            return {**empty, "status": "CORRUPT"}

    def read(self) -> list[dict[str, Any]]:
        return self._state()["records"]

    def retention(self) -> dict[str, Any]:
        state = self._state()
        available = state["status"] in {"OK", "MISSING"}
        return {
            "status": state["status"],
            "available": available,
            "record_limit": self.limit,
            "retained_records": len(state["records"]) if available else None,
            "dropped_records": state["dropped_records"] if available else None,
        }

    def append(self, metadata: dict[str, Any]) -> None:
        generation = clean_generation(metadata)
        if not generation["requests"] or not self._safe():
            return
        temporary = None
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            self.path.parent.chmod(0o700)
            lock_path = self.path.with_suffix(".lock")
            descriptor = os.open(
                lock_path, os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0), 0o600
            )
            os.close(descriptor)
            with FileLock(lock_path, timeout=0.2, mode=0o600):
                if not self._safe():
                    return
                state = self._state()
                if state["status"] not in {"OK", "MISSING"}:
                    logger.warning("Generation observation unavailable: type=INVALID_JOURNAL")
                    return
                state.pop("status")
                state["records"].append(generation)
                while (
                    len(state["records"]) > self.limit
                    or len(json.dumps(state).encode()) > MAX_BYTES
                ):
                    state["records"].pop(0)
                    state["dropped_records"] += 1
                with NamedTemporaryFile(
                    mode="w", dir=self.path.parent, delete=False, encoding="utf-8"
                ) as output:
                    temporary = Path(output.name)
                    os.chmod(temporary, 0o600)
                    json.dump(state, output, allow_nan=False)
                    output.flush()
                    os.fsync(output.fileno())
                os.replace(temporary, self.path)
        except (OSError, Timeout):
            # Monitoring never breaks the already failing/cancelled chat transaction.
            logger.warning("Generation observation unavailable: type=STORAGE_ERROR")
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
