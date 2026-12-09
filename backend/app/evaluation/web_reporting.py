"""Export a frozen web study from verified measurements, without PDFs or raw audits."""

from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timezone
from hashlib import sha256
import json
from math import isclose
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from typing import Any
from uuid import UUID

from app.core.config import Settings
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.experiment_runner import ExperimentConfig
from app.evaluation.generation_evaluator import latency_summary
from app.evaluation.research_analysis import load_retrieval_results, number, source_metadata
from app.evaluation.research_io import read_csv, sha256_file, verify_manifest, write_json
from app.evaluation.research_scoring import (
    citation_statistics,
    out_of_scope_statistics,
    summarize_manual_answers,
)
from app.evaluation.research_visualization import generate_research_charts
from app.rag.answer_policy import answer_policy_metadata

RETRIEVAL_ARTIFACTS = frozenset(
    {
        "retrieval_experiments.csv",
        "retrieval_details.csv",
        "experiment_results.csv",
        "experiment_ranking.csv",
        "retrieval_error_analysis.csv",
        "retrieval_errors.csv",
    }
)
EXPORT_ARTIFACTS = RETRIEVAL_ARTIFACTS | frozenset(
    {
        "generation_results.csv",
        "citation_results.csv",
        "out_of_scope_results.csv",
        "generation_summary.json",
        "out_of_scope_summary.json",
        "citation_summary.json",
    }
)


def _json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"{path.name}: expected a JSON object")
    return value


def _contained(root: Path, relative: str) -> Path:
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError("Missing file or path escapes its study directory")
    return path


def _uuid(value: Any) -> str:
    try:
        parsed = str(UUID(str(value)))
    except (ValueError, TypeError, AttributeError) as exc:
        raise ValueError("A canonical run/dataset UUID is required") from exc
    if parsed != value:
        raise ValueError("A canonical run/dataset UUID is required")
    return parsed


def _protocol_amendment(
    protocol_path: Path,
    protocol: dict[str, Any],
    protocol_hash: str,
    state: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any] | None, dict[Path, str]]:
    """Apply a checksum-bound v1 model/transport amendment without changing its parent."""
    if "protocol_amendment" not in state:
        return protocol, None, {}
    reference = state["protocol_amendment"]
    if not isinstance(reference, dict):
        raise ValueError("Protocol amendment requires a relative path and source checksum")
    relative = reference.get("path")
    if (
        not isinstance(relative, str)
        or not relative
        or Path(relative).is_absolute()
        or "\\" in relative
        or ".." in Path(relative).parts
    ):
        raise ValueError("Unsafe protocol amendment path")
    path = _contained(protocol_path.parent, relative)
    raw = path.read_bytes()
    digest = sha256(raw).hexdigest()
    if reference.get("sha256") != digest:
        raise ValueError("Protocol amendment source checksum is missing or mismatched")
    amendment = json.loads(raw)
    if not isinstance(amendment, dict):
        raise ValueError("Protocol amendment must be a JSON object")
    if type(amendment.get("amendment_version")) is not int or amendment["amendment_version"] != 1:
        raise ValueError("Unsupported protocol amendment version")
    if amendment.get("parent_protocol_sha256") != protocol_hash:
        raise ValueError("Protocol amendment parent differs from the original frozen protocol")
    metadata = ("created_at_utc", "reason", "code_change_scope")
    if any(
        not isinstance(amendment.get(key), str) or not amendment[key].strip() for key in metadata
    ):
        raise ValueError("Protocol amendment requires documented provenance and code scope")
    overrides = amendment.get("settings_overrides")
    if (
        not isinstance(overrides, dict)
        or set(overrides) != {"llm_model_name"}
        or protocol["settings"].get("llm_provider") != "gemini"
        or not isinstance(overrides["llm_model_name"], str)
        or not overrides["llm_model_name"].strip()
    ):
        raise ValueError("Protocol amendment settings may override only the Gemini model name")
    original_code = protocol.get("frozen_rag_code_sha256")
    amended_code = amendment.get("frozen_rag_code_sha256")
    transport = "app/rag/llms/gemini_provider.py"
    if (
        not isinstance(original_code, dict)
        or transport not in original_code
        or not isinstance(amended_code, dict)
        or set(amended_code) != set(original_code)
        or any(
            not isinstance(value, str)
            or len(value) != 64
            or any(char not in "0123456789abcdef" for char in value)
            for value in amended_code.values()
        )
    ):
        raise ValueError("Protocol amendment must preserve the complete frozen code file set")
    code_overrides = {
        key: value for key, value in amended_code.items() if value != original_code[key]
    }
    if set(code_overrides) != {transport}:
        raise ValueError("Protocol amendment code changes must be limited to Gemini transport")
    effective = {
        **protocol,
        "settings": {**protocol["settings"], **overrides},
        "frozen_rag_code_sha256": {**original_code, **amended_code},
    }
    provenance = {
        "path": Path(relative).as_posix(),
        "sha256": digest,
        "parent_protocol_sha256": protocol_hash,
        "amendment_version": 1,
        **{key: amendment[key] for key in metadata},
        "settings_overrides": overrides,
        "code_sha256_overrides": code_overrides,
    }
    return effective, provenance, {path: digest}


@dataclass
class _Run:
    """Validated local inputs, retained only while preparing one export."""

    directory: Path
    state: dict[str, Any]
    questions: list[Any]
    configs: list[dict[str, Any]]
    manifest: dict[str, Any]
    copies: dict[str, Path] = field(default_factory=dict)
    hashes: dict[Path, str] = field(default_factory=dict)

    def read(self, relative: str) -> Path:
        path = _contained(self.directory, relative)
        self.hashes[path] = sha256_file(path)
        return path

    def verify(self, relative: str, digest: str | None) -> Path:
        path = self.read(relative)
        if not digest or self.hashes[path] != digest:
            raise ValueError(f"{Path(relative).name}: missing or mismatched source checksum")
        return path


def _load_run(
    runtime: Path,
    identifier: str,
    kind: str,
    dataset_id: str,
    revision: int,
    dataset_digest: str,
    protocol: dict[str, Any],
) -> _Run:
    identifier = _uuid(identifier)
    directory = (runtime / "runs" / identifier).resolve()
    if not directory.is_relative_to(runtime) or not directory.is_dir():
        raise ValueError("Run directory escapes runtime storage or does not exist")
    state = _json(_contained(directory, "run.json"))
    if (
        state.get("id") != identifier
        or state.get("kind") != kind
        or state.get("status") != "COMPLETED"
    ):
        raise ValueError("Every requested run must have completed with the expected identity/kind")
    if state.get("dataset_id") != _uuid(dataset_id) or state.get("dataset_revision") != revision:
        raise ValueError("Run dataset identity/revision differs from the frozen study")
    run = _Run(directory, state, [], [], {})
    run.read("run.json")
    questions_path = run.verify("questions.csv", state.get("dataset_sha256"))
    if sha256_file(questions_path) != dataset_digest:
        raise ValueError("Run questions differ from the frozen CSV checksum")
    run.questions = load_evaluation_dataset(questions_path)
    if not run.questions:
        raise ValueError("Measured study datasets must not be empty")
    config_path = run.verify("experiments.json", state.get("experiments_sha256"))
    config_payload = json.loads(config_path.read_text(encoding="utf-8"))
    run.configs = [ExperimentConfig.model_validate(item).model_dump() for item in config_payload]
    if not run.configs or len({item["experiment_id"] for item in run.configs}) != len(run.configs):
        raise ValueError("Invalid/duplicate experiment configurations")
    selected = ExperimentConfig.model_validate(protocol["selected_configuration"]).model_dump()
    if kind == "RETRIEVAL":
        if selected not in run.configs or set(state.get("experiment_ids", [])) != {
            item["experiment_id"] for item in run.configs
        }:
            raise ValueError("Selected retrieval configurations differ from the frozen study")
    elif run.configs != [selected] or state.get("experiment_id") != selected["experiment_id"]:
        raise ValueError("Answer configuration differs from the frozen selection")
    documents = {}
    observed_corpus = {}
    for entry in state.get("documents", []):
        document_id = _uuid(entry["document_id"])
        if document_id in documents:
            raise ValueError("Duplicate corpus document")
        path = run.verify(entry["relative_file_path"], entry.get("sha256"))
        documents[document_id] = str(path)
        observed_corpus[document_id] = {
            key: entry[key] for key in ("document_name", "sha256", "page_count")
        }
    expected_corpus = {
        item["document_id"]: {key: item[key] for key in ("document_name", "sha256", "page_count")}
        for item in protocol["corpus"]
    }
    if not documents or observed_corpus != expected_corpus:
        raise ValueError("Run corpus differs from frozen document IDs/names/checksums")
    validate_dataset_sources(run.questions, documents)
    primary = (
        {"retrieval_experiments.csv", "retrieval_details.csv"}
        if kind == "RETRIEVAL"
        else {
            "generation_results.csv",
            "generation_summary.json",
            "citation_results.csv",
            "citation_summary.json",
        }
        if kind == "GENERATION"
        else {"out_of_scope_results.csv", "out_of_scope_summary.json"}
    )
    artifact_hashes = state.get("artifact_sha256", {})
    if not primary.issubset(artifact_hashes):
        raise ValueError("Run is missing primary measured artifact checksums")
    for name, digest in artifact_hashes.items():
        if Path(name).name != name or "\\" in name:
            raise ValueError("Unsafe artifact name")
        path = run.verify("results/" + name, digest)
        if name in (RETRIEVAL_ARTIFACTS if kind == "RETRIEVAL" else EXPORT_ARTIFACTS):
            run.copies[name] = path
    if kind == "RETRIEVAL":
        manifest = _json(run.read("results/retrieval_manifest.json"))
        if manifest.get("experiments") != run.configs:
            raise ValueError("Retrieval manifest configuration differs from snapshot")
        required = {"retrieval_experiments.csv", "retrieval_details.csv", "experiment_audit.json"}
        if not required.issubset(manifest.get("artifact_sha256", {})):
            raise ValueError("Retrieval manifest is missing primary artifact checksums")
        for name, digest in manifest["artifact_sha256"].items():
            if Path(name).name != name or "\\" in name:
                raise ValueError("Unsafe manifest artifact path")
            run.verify("results/" + name, digest)
    else:
        prefix = "generation" if kind == "GENERATION" else "out_of_scope"
        audit = _json(run.read(f"results/{prefix}_audit.json"))
        manifest = audit["manifest"]
        if audit.get("configuration") != selected:
            raise ValueError("Answer audit configuration differs from snapshot")
        run.verify(f"results/{prefix}_results.csv", audit.get("results_sha256"))
    verify_manifest(manifest, questions_path, documents)
    if manifest.get("embedding_model") != protocol["settings"]["embedding_model_name"]:
        raise ValueError("Embedding model differs from frozen settings")
    if state.get("model_configuration", {}).get("embedding_model") != manifest["embedding_model"]:
        raise ValueError("Run embedding metadata differs from its manifest")
    if kind != "RETRIEVAL":
        _answer_settings(manifest, protocol["settings"])
        if state.get("score_threshold") != protocol["settings"]["rag_score_threshold"]:
            raise ValueError("Run threshold differs from frozen settings")
    run.manifest = manifest
    return run


def _answer_settings(manifest: dict[str, Any], settings: dict[str, Any]) -> None:
    pairs = {
        "embedding_batch_size": "embedding_batch_size",
        "llm_provider": "llm_provider",
        "llm_model": "llm_model_name",
        "gemini_thinking_level": "gemini_thinking_level",
        "score_threshold": "rag_score_threshold",
        "max_context_characters": "rag_max_context_characters",
        "max_output_tokens": "llm_max_output_tokens",
    }
    for key, setting in pairs.items():
        expected = settings[setting]
        if key == "gemini_thinking_level" and settings["llm_provider"] != "gemini":
            expected = None
        if manifest.get(key) != expected:
            raise ValueError(f"Answer {key} differs from frozen settings")
    # _env_file=None disables dotenv only; process environment would otherwise
    # supply flags missing from historical protocols and even legitimize an
    # altered policy. Give every setting an explicit frozen/default value.
    defaults = {
        name: field.get_default(call_default_factory=True)
        for name, field in Settings.model_fields.items()
    }
    defaults["rag_summary_max_total_characters"] = settings.get("rag_summary_max_characters", 40000)
    expected_policy = answer_policy_metadata(Settings(_env_file=None, **{**defaults, **settings}))
    if manifest.get("answer_policy") != expected_policy:
        raise ValueError("Answer policy differs from the frozen generation policy")


def _timings(rows: list[dict[str, str]]) -> dict[str, Any]:
    return {
        key: latency_summary([number(row[key], key) for row in rows if row[key].strip()])
        for key in ("retrieval_latency_ms", "llm_latency_ms", "latency_ms")
    }


def _same_number(left: Any, right: Any) -> bool:
    return (
        left is None
        and right is None
        or (
            isinstance(left, (int, float))
            and isinstance(right, (int, float))
            and isclose(left, right, rel_tol=1e-9, abs_tol=1e-9)
        )
    )


def _answers(run: _Run, out_of_scope: bool) -> tuple[list[dict[str, str]], dict[str, Any]]:
    prefix = "out_of_scope" if out_of_scope else "generation"
    rows = read_csv(
        run.copies[f"{prefix}_results.csv"],
        {
            "question_id",
            "question",
            "question_type",
            "system_answer",
            "experiment_id",
            "retrieval_latency_ms",
            "llm_latency_ms",
            "latency_ms",
            "sources",
        },
    )
    expected = {
        q.question_id: q
        for q in run.questions
        if (q.question_type == "OUT_OF_SCOPE") == out_of_scope
    }
    if len(rows) != len(expected) or {r["question_id"] for r in rows} != set(expected):
        raise ValueError("Answer CSV does not cover the expected questions exactly once")
    for row in rows:
        question = expected[row["question_id"]]
        if row["question"] != question.question or row["question_type"] != question.question_type:
            raise ValueError("Answer question/type differs from frozen dataset")
        if row["experiment_id"] != run.configs[0]["experiment_id"]:
            raise ValueError("Answer row experiment differs from selected configuration")
        if not out_of_scope and row.get("reference_answer") != question.reference_answer:
            raise ValueError("Generation reference answer differs from frozen dataset")
        if not row["retrieval_latency_ms"].strip() or not row["latency_ms"].strip():
            raise ValueError("Answer row has missing measured latency")
        source_metadata(row["sources"])
    performance = _timings(rows)
    summary = _json(run.copies[f"{prefix}_summary.json"])
    if (
        summary.get("total_questions") != len(rows)
        or summary.get("experiment_id") != run.configs[0]["experiment_id"]
    ):
        raise ValueError("Hashed answer summary count/configuration differs from CSV")
    if "performance" in summary:
        for key, stats in performance.items():
            actual = summary["performance"].get(key, {})
            if any(not _same_number(actual.get(name), value) for name, value in stats.items()):
                raise ValueError("Hashed answer summary timing differs from measured rows")
    return rows, performance


def _split_summary(runs: dict[str, _Run], *, retrieval_only: bool = False) -> dict[str, Any]:
    retrieval = runs["retrieval"]
    measured = load_retrieval_results(retrieval.copies["retrieval_experiments.csv"])
    config_by_id = {item["experiment_id"]: item for item in retrieval.configs}
    if {row["experiment_id"] for row in measured} != set(config_by_id):
        raise ValueError("Retrieval CSV configuration set differs from snapshot")
    typed = []
    for row in measured:
        if any(
            int(row[key]) != config_by_id[row["experiment_id"]][key]
            for key in ("chunk_size", "chunk_overlap", "top_k")
        ):
            raise ValueError("Retrieval CSV configuration differs from snapshot")
        if int(row["total_questions"]) != len(retrieval.questions):
            raise ValueError("Retrieval CSV question count differs from frozen dataset")
        numeric = {
            "chunk_size",
            "chunk_overlap",
            "top_k",
            "total_questions",
            "scored_questions",
            "out_of_scope_questions",
        }
        typed.append(
            {
                key: (int(value) if key in numeric else float(value)) if value.strip() else None
                for key, value in row.items()
                if key != "experiment_id"
            }
            | {"experiment_id": row["experiment_id"]}
        )
    details = read_csv(
        retrieval.copies["retrieval_details.csv"], {"experiment_id", "question_id", "latency_ms"}
    )
    performance_retrieval = []
    for identifier in config_by_id:
        selected = [row for row in details if row["experiment_id"] == identifier]
        if len(selected) != len(retrieval.questions) or {
            row["question_id"] for row in selected
        } != {q.question_id for q in retrieval.questions}:
            raise ValueError("Retrieval details do not cover frozen questions exactly once")
        performance_retrieval.append(
            {
                "experiment_id": identifier,
                **latency_summary(
                    [number(row["latency_ms"], "retrieval latency") for row in selected]
                ),
            }
        )
    if len(details) != len(retrieval.questions) * len(config_by_id):
        raise ValueError("Retrieval details contain unexpected experiment rows")
    summary = {
        "dataset": {
            "id": retrieval.state["dataset_id"],
            "revision": retrieval.state["dataset_revision"],
            "sha256": retrieval.state["dataset_sha256"],
            "total_questions": len(retrieval.questions),
            "question_type_counts": dict(Counter(q.question_type for q in retrieval.questions)),
            "annotation_origin": "ASSISTANT_SOURCE_REVIEWED; independent human validation not recorded",
        },
        "runs": {key: run.state["id"] for key, run in runs.items()},
        "retrieval": typed,
        "performance": {"retrieval": performance_retrieval},
    }
    if retrieval_only:
        return summary
    generation, oos = (runs[key] for key in ("generation", "out_of_scope"))
    for child in (generation, oos):
        if child.state.get("source_run_id") != retrieval.state["id"]:
            raise ValueError("Generation/OOS must share their split's retrieval parent")
    answers, gen_performance = _answers(generation, False)
    oos_rows, oos_performance = _answers(oos, True)
    citation = citation_statistics(generation.copies["citation_results.csv"])
    citation_summary = _json(generation.copies["citation_summary.json"])
    for filename, key in (
        ("generation_results.csv", "generation_results_sha256"),
        ("citation_results.csv", "citation_results_sha256"),
    ):
        generation.verify("results/" + filename, citation_summary.get(key))
    if any(not _same_number(citation_summary.get(key), value) for key, value in citation.items()):
        raise ValueError("Hashed citation summary differs from CSV")
    citation_rows = read_csv(generation.copies["citation_results.csv"], {"question_id"})
    if len(citation_rows) != len(answers) or {row["question_id"] for row in citation_rows} != {
        row["question_id"] for row in answers
    }:
        raise ValueError("Citation CSV does not cover generated answers")
    answer_by_id = {row["question_id"]: row for row in answers}
    gold_by_id = {question.question_id: question for question in generation.questions}
    for row in citation_rows:
        question = gold_by_id[row["question_id"]]
        sources = source_metadata(answer_by_id[row["question_id"]]["sources"])
        doc_hit = any(item["document_id"] == question.expected_document_id for item in sources)
        page_hit = any(
            item["document_id"] == question.expected_document_id
            and item["page_number"] == question.expected_page_number
            for item in sources
        )
        if (
            row.get("expected_document_id") != question.expected_document_id
            or int(row.get("expected_page_number", "0")) != question.expected_page_number
            or int(row["document_citation_correct"]) != int(doc_hit)
            or int(row["page_citation_correct"]) != int(page_hit)
        ):
            raise ValueError(
                "Citation source-match flags differ from actual generated sources/gold labels"
            )
    out = out_of_scope_statistics(oos.copies["out_of_scope_results.csv"])
    oos_summary = _json(oos.copies["out_of_scope_summary.json"])
    for key, value in out.items():
        if key in oos_summary and not _same_number(oos_summary[key], value):
            raise ValueError("Hashed OOS summary differs from CSV")
    manual_path = generation.directory / "results/answer_evaluation.csv"
    if manual_path.exists():
        generation.read("results/answer_evaluation.csv")
        generation.copies[manual_path.name] = manual_path
        manual = summarize_manual_answers(manual_path, generation.copies["generation_results.csv"])
    else:
        manual = {
            "total_questions": len(answers),
            **{
                key: {"count": 0, "average": None, "distribution": {0: 0, 1: 0, 2: 0}}
                for key in ("correctness_score", "faithfulness_score", "citation_score")
            },
        }
    return {
        **summary,
        "generation": {"total_questions": len(answers), "manual_scores": manual},
        "citation": citation,
        "out_of_scope": out,
        "performance": {
            "retrieval": performance_retrieval,
            "generation": gen_performance,
            "out_of_scope": oos_performance,
        },
        "out_of_scope_question_count": len(oos_rows),
    }


def _provenance(run: _Run) -> dict[str, Any]:
    safe_keys = (
        "embedding_model",
        "embedding_batch_size",
        "llm_provider",
        "llm_model",
        "gemini_thinking_level",
        "score_threshold",
        "max_context_characters",
        "max_output_tokens",
        "answer_policy",
        "python",
        "platform",
        "packages",
    )
    information = {key: run.manifest[key] for key in safe_keys if key in run.manifest}
    if "packages" in information:
        information["packages"] = {
            key: value
            for key, value in information["packages"].items()
            if key
            in {
                "sentence-transformers",
                "chromadb",
                "PyMuPDF",
                "openai",
                "pydantic",
                "markdown-it-py",
            }
        }
    for key in ("embedding_model", "llm_model"):
        if key in information and Path(str(information[key])).is_absolute():
            information[key] = Path(str(information[key])).name
    return {
        "run_id": run.state["id"],
        "kind": run.state["kind"],
        "status": run.state["status"],
        "dataset_id": run.state["dataset_id"],
        "dataset_revision": run.state["dataset_revision"],
        "source_run_id": run.state.get("source_run_id"),
        "configurations": run.configs,
        "started_at": run.state.get("started_at"),
        "finished_at": run.state.get("finished_at"),
        "model_information": information,
        "documents": [
            {key: entry[key] for key in ("document_id", "document_name", "sha256", "page_count")}
            for entry in run.state["documents"]
        ],
        "source_file_sha256": {
            path.relative_to(run.directory).as_posix(): digest
            for path, digest in run.hashes.items()
        },
    }


def export_web_study(
    runtime_root: Path,
    protocol_path: Path,
    study_state_path: Path,
    output_dir: Path,
    *,
    retrieval_only: bool = False,
) -> dict[str, Any]:
    """Verify all six frozen jobs, then atomically publish tables/figures/provenance.

    CSVs and hashed summaries are authoritative. Mutable result.json is never read.
    The export contains local report data but no PDF snapshots or full audit JSON.
    Explicit retrieval-only exports contain no answer measurements and are incomplete.
    """
    runtime, output = Path(runtime_root).resolve(), Path(output_dir).resolve()
    if output == runtime or output.is_relative_to(runtime) or runtime.is_relative_to(output):
        raise ValueError("Report output and research runtime must be disjoint")
    if output.exists() and (not output.is_dir() or any(output.iterdir())):
        raise ValueError("Use a fresh or empty output directory to preserve prior study exports")
    protocol_path, study_state_path = (
        Path(protocol_path).resolve(),
        Path(study_state_path).resolve(),
    )
    protocol, state = _json(protocol_path), _json(study_state_path)
    protocol_hash = sha256_file(protocol_path)
    if state.get("protocol_sha256") != protocol_hash:
        raise ValueError("Study state refers to a different frozen protocol")
    freeze_path = protocol_path.with_name("holdout_freeze.json")
    freeze = _json(freeze_path)
    if freeze.get("protocol_sha256") != protocol_hash:
        raise ValueError("Holdout was frozen against another protocol")
    holdout_digest = next(
        (
            freeze[key]
            for key in ("csv_sha256", "questions_sha256", "dataset_sha256")
            if freeze.get(key)
        ),
        None,
    )
    if not holdout_digest:
        raise ValueError("Holdout freeze has no CSV checksum")
    protocol, amendment, amendment_hashes = _protocol_amendment(
        protocol_path, protocol, protocol_hash, state
    )
    input_hashes = {
        protocol_path: protocol_hash,
        study_state_path: sha256_file(study_state_path),
        freeze_path: sha256_file(freeze_path),
        **amendment_hashes,
    }
    for relative, digest in protocol.get("frozen_rag_code_sha256", {}).items():
        path = _contained(Path(__file__).resolve().parents[2], relative)
        if sha256_file(path) != digest:
            raise ValueError("RAG code changed after the study freeze")
        input_hashes[path] = digest
    all_runs = {}
    export_metadata: dict[str, Any] = {
        "protocol_sha256": protocol_hash,
        "status": "incomplete_generation" if retrieval_only else "complete",
        "export_mode": "retrieval_only" if retrieval_only else "full",
    }
    if amendment is not None:
        export_metadata["protocol_amendment"] = amendment
    if retrieval_only:
        export_metadata["omitted_stages"] = [
            f"{split}_{stage}"
            for split in ("development", "holdout")
            for stage in ("generation", "out_of_scope")
        ]
    summary: dict[str, Any] = {
        "exported_at_utc": datetime.now(timezone.utc).isoformat(),
        **export_metadata,
        "selected_configuration": protocol["selected_configuration"],
    }
    for split in ("development", "holdout"):
        dev = protocol["development"]
        dataset_id = dev["dataset_id"] if split == "development" else state["holdout_dataset_id"]
        revision = dev["revision"] if split == "development" else state["holdout_dataset_revision"]
        digest = dev["questions_sha256"] if split == "development" else holdout_digest
        split_runs = {}
        for suffix, kind in (
            ("retrieval", "RETRIEVAL"),
            ("generation", "GENERATION"),
            ("out_of_scope", "OUT_OF_SCOPE"),
        ):
            if retrieval_only and kind != "RETRIEVAL":
                continue
            entry = state["runs"].get(split + "_" + suffix)
            identifier = entry.get("id") if isinstance(entry, dict) else entry
            if split == "development" and suffix == "retrieval":
                identifier = dev["retrieval_run_id"]
            if not identifier:
                raise ValueError(f"Missing completed {split} {suffix} run")
            split_runs[suffix] = _load_run(
                runtime, identifier, kind, dataset_id, revision, digest, protocol
            )
        count = dev["question_count"] if split == "development" else freeze["question_count"]
        if len(split_runs["retrieval"].questions) != count:
            raise ValueError("Question count differs from the pre-experiment freeze")
        summary[split] = _split_summary(split_runs, retrieval_only=retrieval_only)
        all_runs[split] = split_runs
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent, prefix=".study-export-") as temporary:
        staged = Path(temporary) / "report"
        staged.mkdir()
        for split, runs in all_runs.items():
            destination = staged / split
            destination.mkdir()
            provenance = {}
            for suffix, run in runs.items():
                for name, source in run.copies.items():
                    if (destination / name).exists():
                        raise ValueError("Different study stages attempt to overwrite one artifact")
                    shutil.copyfile(source, destination / name)
                provenance[suffix] = _provenance(run)
                input_hashes.update(run.hashes)
            write_json(destination / "provenance.json", provenance)
            generate_research_charts(destination, destination / "figures")
        write_json(staged / "study_summary.json", summary)
        write_json(
            staged / "export_manifest.json",
            {
                **export_metadata,
                "study_state_sha256": input_hashes[study_state_path],
                "holdout_freeze_sha256": input_hashes[freeze_path],
                "derived_file_sha256": {
                    p.relative_to(staged).as_posix(): sha256_file(p)
                    for p in sorted(staged.rglob("*"))
                    if p.is_file()
                },
                "policy": "Verified CSV and hashed summary inputs; no result.json metrics, PDFs, secrets or raw audit JSON exported",
            },
        )
        if any(
            not path.is_file() or sha256_file(path) != digest
            for path, digest in input_hashes.items()
        ):
            raise ValueError("Study inputs changed while the export was being prepared")
        if output.exists():
            output.rmdir()
        staged.rename(output)
    return summary
