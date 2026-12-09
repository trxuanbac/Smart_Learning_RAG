"""Strict research artifact IO and reproducibility metadata without credentials."""

import csv
import hashlib
import json
import platform
import sys
from datetime import datetime, timezone
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
from app.core.config import Settings
from app.rag.answer_policy import answer_policy_metadata


def write_csv(path: Path, rows: list[dict[str, Any]], columns: list[str] | tuple[str, ...]) -> None:
    """Replace a complete UTF-8 CSV; empty rows are an explicitly requested template."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=path.parent, prefix=".research-") as temporary:
        staged = Path(temporary) / path.name
        with staged.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=columns)
            writer.writeheader()
            writer.writerows(rows)
        staged.replace(path)


def read_csv(path: Path, columns: set[str], *, allow_empty: bool = False) -> list[dict[str, str]]:
    """Reject duplicate headers, ragged records and missing measured rows."""
    try:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream, strict=True)
            if (
                not reader.fieldnames
                or len(reader.fieldnames) != len(set(reader.fieldnames))
                or not columns.issubset(reader.fieldnames)
            ):
                raise ValueError(f"{path.name}: invalid or missing CSV columns")
            rows = list(reader)
    except csv.Error as exc:
        raise ValueError(f"{path.name}: invalid CSV syntax: {exc}") from exc
    if any(None in row or any(value is None for value in row.values()) for row in rows):
        raise ValueError(f"{path.name}: malformed CSV record")
    if not rows and not allow_empty:
        raise ValueError(f"WAITING_FOR_DATA: {path.name} has no measured rows")
    return rows


def write_json(path: Path, value: Any) -> None:
    """Persist finite JSON atomically without serializing Settings or secrets."""
    payload = json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)
    path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=path.parent, prefix=".research-") as temporary:
        staged = Path(temporary) / path.name
        staged.write_text(payload, encoding="utf-8")
        staged.replace(path)


def sha256_file(path: str | Path) -> str:
    """Hash file bytes in bounded blocks for provenance checks."""
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def retrieval_metadata(settings: Settings) -> dict[str, str | int | bool]:
    """Describe the configured research retriever and native PDF extraction."""
    return {
        "retrieval_mode": "hybrid-bm25-vector-rrf" if settings.rag_hybrid_enabled else "vector",
        "hybrid_enabled": settings.rag_hybrid_enabled,
        "lexical_max_chunks": settings.rag_lexical_max_chunks,
        "ocr_enabled": False,
    }


def research_settings_from_snapshot(
    settings: Settings, configuration: dict[str, Any] | None,
) -> Settings:
    """Restore allowlisted queued algorithms while keeping credentials in memory.

    Old snapshots without upgrade flags describe the legacy vector/citation
    policy. Research PDF extraction always uses original text, independently of
    the application upload OCR setting.
    """
    frozen = configuration or {}
    policy = frozen.get("answer_policy", {})
    updates: dict[str, Any] = {
        "rag_hybrid_enabled": frozen.get("hybrid_enabled", policy.get("hybrid_enabled", False)),
        "rag_lexical_max_chunks": frozen.get("lexical_max_chunks", policy.get("lexical_max_chunks", 5000)),
        "rag_require_citations": frozen.get("require_citations", policy.get("require_citations", False)),
        "rag_citation_repair_attempts": policy.get("citation_repair_attempts", 0),
        "rag_summary_max_characters": policy.get("summary_max_characters", 40000),
        # Missing hierarchy metadata describes the original one-request limit.
        # A queued historical run must never inherit newer runtime algorithms.
        "rag_summary_max_total_characters": policy.get(
            "summary_max_total_characters", policy.get("summary_max_characters", 40000)
        ),
        "ocr_enabled": False,
    }
    for snapshot_key, setting_key in (
        ("embedding_model", "embedding_model_name"), ("llm_provider", "llm_provider"),
        ("llm_model", "llm_model_name"), ("gemini_thinking_level", "gemini_thinking_level"),
    ):
        if snapshot_key in frozen:
            updates[setting_key] = frozen[snapshot_key]
    for key in (
        "candidate_multiplier", "summary_max_chunks", "summary_max_characters", "summary_max_sources",
        "summary_max_total_characters", "summary_batch_characters", "summary_max_batches",
        "summary_max_output_characters",
    ):
        if key in policy:
            updates[f"rag_{key}"] = policy[key]
    return Settings(_env_file=None, **{**settings.model_dump(), **updates})


def research_manifest(
    dataset: str | Path, documents: dict[str, str], settings: Settings
) -> dict[str, Any]:
    """Record immutable inputs/model names/versions, never API keys or DB URLs."""
    return {
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "dataset_sha256": sha256_file(dataset),
        "documents": {
            identifier: {"document_name": Path(path).name, "sha256": sha256_file(path)}
            for identifier, path in sorted(documents.items())
        },
        "embedding_model": settings.embedding_model_name,
        "embedding_batch_size": settings.embedding_batch_size,
        "llm_provider": settings.llm_provider,
        "llm_model": settings.llm_model_name,
        "gemini_thinking_level": settings.gemini_thinking_level
        if settings.llm_provider == "gemini" else None,
        "score_threshold": settings.rag_score_threshold,
        "max_context_characters": settings.rag_max_context_characters,
        "max_output_tokens": settings.llm_max_output_tokens,
        "answer_policy": answer_policy_metadata(settings),
        **retrieval_metadata(settings),
        "python": sys.version.split()[0],
        "platform": platform.platform(),
        "packages": {
            name: version(name)
            for name in (
                "sentence-transformers", "chromadb", "PyMuPDF", "openai", "pydantic",
                "markdown-it-py",
            )
        },
    }


def verify_manifest(
    manifest: dict[str, Any], dataset: str | Path, documents: dict[str, str]
) -> None:
    """Prevent joining results with edited labels or a different corpus."""
    if not isinstance(manifest, dict):
        raise ValueError("Invalid research manifest")
    current = {
        identifier: {"document_name": Path(path).name, "sha256": sha256_file(path)}
        for identifier, path in sorted(documents.items())
    }
    if (
        manifest.get("dataset_sha256") != sha256_file(dataset)
        or manifest.get("documents") != current
    ):
        raise ValueError(
            "Results do not match the current dataset/corpus fingerprints; rerun or use the original inputs"
        )
