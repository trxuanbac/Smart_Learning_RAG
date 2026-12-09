"""SQL-derived admin aggregates, with no implicit access to private conversations."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from math import ceil
from pathlib import Path
from typing import Any

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.enums import DocumentProcessingStatus, MessageRole, UserRole
from app.core.exceptions import ForbiddenError
from app.models.document import Document
from app.models.message import Message
from app.models.message_source import MessageSource
from app.models.user import User
from app.rag.llms.telemetry import finite_measurement
from app.schemas.admin_quality import QualityWindow
from app.services.generation_journal import GenerationJournal, clean_generation


def latency_summary(values: list[float]) -> dict[str, Any]:
    ordered = sorted(values)
    return {
        "sample_count": len(values),
        "average_ms": sum(values) / len(values) if values else None,
        "p95_ms": ordered[ceil(len(values) * 0.95) - 1] if values else None,
    }


def utc(value: datetime) -> datetime:
    return (
        value.replace(tzinfo=timezone.utc)
        if value.tzinfo is None
        else value.astimezone(timezone.utc)
    )


class AdminQualityService:
    def __init__(self, session: Session, operational_root: Path) -> None:
        self.session = session
        self.journal = GenerationJournal(operational_root)

    def snapshot(self, start: datetime, end: datetime, user: User) -> dict[str, Any]:
        if user.role != UserRole.ADMIN or not user.is_active:
            raise ForbiddenError("Insufficient permissions")
        window = QualityWindow(start=start, end=end)
        start, end = window.start, window.end
        bounded = (Message.created_at >= start, Message.created_at < end)
        daily = {}
        cursor = start.replace(hour=0, minute=0, second=0, microsecond=0)
        while cursor < end:
            daily[cursor.date().isoformat()] = {
                "date": cursor.date().isoformat(),
                "answers": 0,
                "rated": 0,
                "unhelpful": 0,
                "provider_requests": 0,
                "provider_failures": 0,
            }
            cursor += timedelta(days=1)
        counts = Counter()
        reasons: Counter[str] = Counter()
        latencies: list[float] = []
        requests = []
        truncated: dict[str, int] = {}

        def observe(metadata: dict[str, Any]) -> None:
            generation = clean_generation(metadata)
            retained = [
                row
                for row in generation["requests"]
                if start <= datetime.fromisoformat(row["started_at"]) < end
            ]
            requests.extend(retained)
            minimum, maximum = generation["request_started_min"], generation["request_started_max"]
            overlaps = (
                minimum is not None
                and maximum is not None
                and datetime.fromisoformat(minimum) < end
                and datetime.fromisoformat(maximum) >= start
            )
            if generation["dropped_requests"] and (retained or overlaps):
                key = generation["operation_id"] or f"legacy-{len(truncated)}"
                truncated.setdefault(key, generation["dropped_requests"])

        source_counts = (
            select(MessageSource.message_id, func.count().label("source_count"))
            .group_by(MessageSource.message_id)
            .subquery()
        )
        # Select only required non-content columns: private text/notes/identity never enter this service.
        rows = self.session.execute(
            select(
                Message.created_at,
                Message.feedback_rating,
                Message.feedback_reason,
                Message.generation_metadata,
                source_counts.c.source_count,
            )
            .outerjoin(source_counts, source_counts.c.message_id == Message.id)
            .where(*bounded, Message.role == MessageRole.ASSISTANT)
        )
        for created_at, rating, reason, metadata, source_count in rows:
            counts["total"] += 1
            day = daily[utc(created_at).date().isoformat()]
            day["answers"] += 1
            if source_count:
                counts["answers_with_sources"] += 1
                counts["source_links"] += source_count
            if rating in {"HELPFUL", "UNHELPFUL"}:
                counts["rated"] += 1
                counts[rating.lower()] += 1
                day["rated"] += 1
                if rating == "UNHELPFUL":
                    day["unhelpful"] += 1
                    if reason in {
                        "INCORRECT",
                        "MISSING_CONTEXT",
                        "WRONG_SOURCES",
                        "UNCLEAR",
                        "OTHER",
                    }:
                        reasons[reason] += 1
            if not isinstance(metadata, dict) or metadata.get("version") != 1:
                continue
            measured = finite_measurement(metadata.get("latency_ms"))
            if measured is not None:
                latencies.append(measured)
            if metadata.get("citation_status") in {"CITED", "RETRIEVED_ONLY", "NO_SOURCES"}:
                counts["citation_sample_count"] += 1
                counts["cited_answers"] += metadata["citation_status"] == "CITED"
        # Provider cohorts use actual request start, independently of answer save time.
        # Bounds cover newly collected metadata; legacy metadata-only fallback is streamed.
        minimum = Message.generation_metadata["request_started_min"].as_string()
        maximum = Message.generation_metadata["request_started_max"].as_string()
        legacy_count = 0
        observed = self.session.scalars(
            select(Message.generation_metadata)
            .where(
                Message.role == MessageRole.ASSISTANT,
                Message.created_at >= start,
                Message.generation_metadata.is_not(None),
                or_(
                    and_(minimum < end.isoformat(), maximum >= start.isoformat()),
                    and_(
                        minimum.is_(None),
                        Message.generation_metadata["requests"][0]["started_at"]
                        .as_string()
                        .is_not(None),
                    ),
                ),
            )
            .execution_options(yield_per=200)
        )
        for metadata in observed:
            if isinstance(metadata, dict) and metadata.get("version") == 1:
                legacy_count += metadata.get("request_started_min") is None
                observe(metadata)
        for record in self.journal.read():
            observe(record)
        # A durable commit can succeed before acknowledgment fails; prefer SQL observations.
        seen: set[str] = set()
        unique = []
        for row in requests:
            identifier = row.get("request_id")
            if identifier is not None:
                if identifier in seen:
                    continue
                seen.add(identifier)
            unique.append(row)
        requests = unique
        providers: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
        errors: Counter[str] = Counter()
        for row in requests:
            providers[(row["provider"], row["model"])].append(row)
            day = daily[utc(datetime.fromisoformat(row["started_at"])).date().isoformat()]
            day["provider_requests"] += 1
            if row["status"] == "FAILURE":
                errors[row["error_type"] or "MODEL_ERROR"] += 1
                day["provider_failures"] += 1
        inputs = [row["input_tokens"] for row in requests if row["input_tokens"] is not None]
        outputs = [row["output_tokens"] for row in requests if row["output_tokens"] is not None]
        failures = sum(row["status"] == "FAILURE" for row in requests)
        retention = self.journal.retention()
        return {
            "window": {
                "start": start.isoformat(),
                "end": end.isoformat(),
                "timezone": "UTC",
                "end_exclusive": True,
            },
            "system": {
                "users": self.session.scalar(select(func.count()).select_from(User)),
                "documents": self.session.scalar(select(func.count()).select_from(Document)),
                "scope": "ALL_TIME",
            },
            "questions": self.session.scalar(
                select(func.count())
                .select_from(Message)
                .where(*bounded, Message.role == MessageRole.USER)
            ),
            "answers": {
                **{
                    key: counts[key]
                    for key in (
                        "total",
                        "rated",
                        "helpful",
                        "unhelpful",
                        "answers_with_sources",
                        "source_links",
                        "cited_answers",
                        "citation_sample_count",
                    )
                },
                "helpful_rate": counts["helpful"] / counts["rated"] if counts["rated"] else None,
                "feedback_reasons": dict(reasons),
            },
            "latency": latency_summary(latencies),
            "tokens": {
                "input_tokens": sum(inputs) if inputs else None,
                "output_tokens": sum(outputs) if outputs else None,
                "input_sample_count": len(inputs),
                "output_sample_count": len(outputs),
                "estimated_cost_usd": None,
                "cost_status": "NO_VERIFIED_PRICING",
            },
            "quality": {
                "faithfulness": None,
                "correctness": None,
                "sample_count": 0,
                "status": "CHAT_ANSWERS_NOT_HUMAN_SCORED",
            },
            "sources": {
                "failed_documents": self.session.scalar(
                    select(func.count())
                    .select_from(Document)
                    .where(
                        Document.processing_status == DocumentProcessingStatus.FAILED,
                        Document.created_at >= start,
                        Document.created_at < end,
                    )
                ),
                "scope": "DOCUMENTS_CREATED_IN_WINDOW",
            },
            "monitoring": {
                "request_count": len(requests),
                "success_count": len(requests) - failures,
                "failure_count": failures,
                "error_rate": failures / len(requests) if requests else None,
                "errors": dict(errors),
                "latency": latency_summary(
                    [row["latency_ms"] for row in requests if row["latency_ms"] is not None]
                ),
                "providers": [
                    {
                        "provider": provider,
                        "model": model,
                        "request_count": len(items),
                        "failure_count": sum(row["status"] == "FAILURE" for row in items),
                        "latency": latency_summary(
                            [row["latency_ms"] for row in items if row["latency_ms"] is not None]
                        ),
                    }
                    for (provider, model), items in sorted(providers.items())
                ],
                "retention": retention,
                "legacy_metadata_rows": legacy_count,
                "dropped_requests": sum(truncated.values()),
                "truncated_generations": len(truncated),
                "coverage_status": "JOURNAL_UNAVAILABLE"
                if not retention["available"]
                else "TRUNCATED_REQUESTS"
                if truncated
                else "AVAILABLE_WITH_RETENTION_LIMIT",
                "counting_policy": "Observed adapter calls by request start time. Legacy metadata without aggregate timestamp bounds is read in batches and filtered using each call timestamp; older messages without metadata remain unmeasured. OpenAI SDK internal retries are not separately observable. Failed unpersisted generations have bounded private retention; unavailable journals make coverage incomplete.",
            },
            "daily": list(daily.values()),
            "policies": [
                "Provider statistics use observed call start time, including answers saved after the window ends; ongoing calls appear after completion.",
                "Dropped-call counts belong to overlapping truncated generations; exact window attribution and token usage of dropped calls remain unknown. Observed request/token totals exclude dropped calls.",
                "Answer/feedback/citation statistics use answer creation time; feedback is the current owner opinion.",
                "Citations are measured only for observed saved answers; source-link presence is reported separately.",
                "Latency uses nearest-rank P95 and only measured samples. Tokens are provider-reported, never estimated.",
                "Quality review scores from research experiments are separate from live chat feedback.",
            ],
        }
