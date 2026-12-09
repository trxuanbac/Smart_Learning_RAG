"""Execute immutable web research snapshots through the existing evaluation core."""

import json
import threading
from math import isfinite
from pathlib import Path
from typing import Any

from app.core.config import Settings
from app.core.exceptions import ConfigurationError
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.experiment_runner import ExperimentConfig, ExperimentRunner
from app.evaluation.generation_evaluator import (
    ANSWER_COLUMNS,
    evaluate_answers,
    evaluate_citations,
    latency_summary,
)
from app.evaluation.research_analysis import analyze_retrieval_errors, rank_experiments
from app.evaluation.research_corpus import build_research_indexer, validate_index_directory
from app.evaluation.research_io import (
    read_csv, research_manifest, research_settings_from_snapshot, sha256_file, write_json,
)
from app.evaluation.research_scoring import (
    citation_statistics,
    out_of_scope_statistics,
    summarize_manual_answers,
)
from app.evaluation.research_visualization import generate_research_charts
from app.rag.retriever import Retriever
from app.rag.llms.factory import create_llm_provider, validate_llm_configuration


# Matplotlib shares process state with manual-score chart updates in request threads.
RESEARCH_PLOT_LOCK = threading.RLock()


_INTEGER_COLUMNS = {
    "rank",
    "chunk_size",
    "chunk_overlap",
    "top_k",
    "total_questions",
    "scored_questions",
    "out_of_scope_questions",
    "expected_page_number",
    "rank_found",
    "diagnostic_rank_found",
    "diagnostic_top_k",
    "top_1_page_number",
    "correctness_score",
    "faithfulness_score",
    "citation_score",
    "retrieved_count",
    "document_citation_correct",
    "page_citation_correct",
}
_FLOAT_COLUMNS = {
    "hit_at_1",
    "hit_at_3",
    "hit_at_5",
    "mrr",
    "reciprocal_rank",
    "average_latency_ms",
    "latency_ms",
    "retrieval_latency_ms",
    "llm_latency_ms",
    "top_1_score",
    "max_similarity_score",
    "score_threshold",
}
_JSON_COLUMNS = {
    "sources",
    "retrieved_documents",
    "retrieved_pages",
    "retrieved_sources",
    "diagnostic_sources",
}


def _typed_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Decode known exported columns without coercing identities or answer text."""
    result = []
    for row in rows:
        parsed = {}
        for name, value in row.items():
            if name in _INTEGER_COLUMNS or name in _FLOAT_COLUMNS:
                if value is None or value == "":
                    parsed[name] = None
                else:
                    parsed[name] = int(value) if name in _INTEGER_COLUMNS else float(value)
            elif name in _JSON_COLUMNS:
                parsed[name] = json.loads(value) if isinstance(value, str) else value
            elif name == "rejected_correctly" and isinstance(value, str):
                parsed[name] = value.lower() in {"true", "1"}
            else:
                parsed[name] = value
        result.append(parsed)
    return result


def _snapshot_documents(run_directory: Path, entries: Any) -> dict[str, str]:
    """Keep uploaded UUIDs and original names; refuse traversal and symlink escapes."""
    if not isinstance(entries, list) or not entries:
        raise ValueError("Run requires document snapshots")
    documents = {}
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("Invalid document snapshot")
        identifier = entry.get("document_id")
        name = entry.get("document_name")
        relative = entry.get("relative_file_path")
        if not isinstance(identifier, str) or not identifier.strip() or identifier in documents:
            raise ValueError("Document snapshot IDs must be nonempty and unique")
        if not isinstance(relative, str) or not relative or Path(relative).is_absolute():
            raise ValueError("Document snapshots require relative paths")
        path = (run_directory / relative).resolve()
        if not path.is_relative_to(run_directory) or not path.is_file():
            raise ValueError("Document snapshot must be a file within the run directory")
        if not isinstance(name, str) or Path(name).name != name or name != path.name:
            raise ValueError("Document snapshot must preserve the original filename")
        documents[identifier] = str(path)
    return documents


def execute_research_job(settings: Settings, run_directory: Path) -> dict[str, Any]:
    """Run a validated snapshot, returning measured JSON without changing job status.

    The coordinator owns job state and persists this return value. Each run owns
    results/, figures/ and index/ and must be a fresh attempt; paid calls are not
    retried here. No database sessions or production index are used.
    """
    root = Path(run_directory).resolve()
    state = json.loads((root / "run.json").read_text(encoding="utf-8"))
    settings = research_settings_from_snapshot(settings, state.get("model_configuration"))
    kind = state.get("kind")
    if kind not in {"RETRIEVAL", "GENERATION", "OUT_OF_SCOPE"}:
        raise ValueError("Unknown research run kind")
    documents = _snapshot_documents(root, state.get("documents"))
    questions_path = root / "questions.csv"
    questions = load_evaluation_dataset(questions_path)
    if not questions:
        raise ValueError("Evaluation dataset is empty")
    validate_dataset_sources(questions, documents)
    payload = json.loads((root / "experiments.json").read_text(encoding="utf-8"))
    if not isinstance(payload, list) or not payload:
        raise ValueError("Run requires an experiments list")
    configs = [ExperimentConfig.model_validate(item) for item in payload]
    identifiers = [config.experiment_id for config in configs]
    if len(set(identifiers)) != len(identifiers):
        raise ValueError("Experiment snapshot IDs must be unique")
    if kind == "RETRIEVAL":
        requested = state.get("experiment_ids")
        if (
            not isinstance(requested, list)
            or len(requested) != len(identifiers)
            or set(requested) != set(identifiers)
        ):
            raise ValueError("Selected experiment IDs differ from the snapshot")
    else:
        if len(configs) != 1 or state.get("experiment_id") != identifiers[0]:
            raise ValueError("Generation/OOS requires one explicit experiment configuration")
        if not state.get("source_run_id"):
            raise ValueError("Generation/OOS requires a retrieval source run")
        if configs[0].top_k > 20:
            raise ValueError("Selected top_k exceeds the current RAGService limit of 20")
        if not any(
            (q.question_type == "OUT_OF_SCOPE") == (kind == "OUT_OF_SCOPE") for q in questions
        ):
            raise ValueError("No questions for the selected evaluation mode")
        try:
            validate_llm_configuration(settings)
        except ConfigurationError as exc:
            raise ValueError(str(exc)) from None
    threshold = state.get("score_threshold")
    if threshold is not None:
        if (
            isinstance(threshold, bool)
            or not isinstance(threshold, (float, int))
            or not isfinite(threshold)
            or not -1 <= threshold <= 1
        ):
            raise ValueError("Invalid cosine score threshold")
        settings = settings.model_copy(update={"rag_score_threshold": float(threshold)})
    index = root / "index"
    validate_index_directory(index, settings.chroma_persist_directory)
    results, figures = root / "results", root / "figures"
    # Refuse retries over prior answers, charts or manually edited CSVs.
    if any(path.exists() and any(path.iterdir()) for path in (results, figures, index)):
        raise ValueError("Research outputs already exist; create a fresh run")
    if any(not path.resolve().is_relative_to(root) for path in (results, figures, index)):
        raise ValueError("Research output directories must remain within the run")
    metadata = research_manifest(questions_path, documents, settings)
    indexer, embedding, store = build_research_indexer(settings, index)
    retriever = Retriever(
        embedding, store, hybrid_enabled=settings.rag_hybrid_enabled,
        lexical_max_chunks=settings.rag_lexical_max_chunks,
    )
    output: dict[str, Any] = {
        "retrieval": [],
        "ranking": [],
        "generation": [],
        "out_of_scope_results": [],
        "manual_scores": None,
        "citation": None,
        "out_of_scope": None,
        "performance": None,
        "artifacts": [],
        "model_information": metadata.copy(),
    }
    # Local model directory names are useful provenance; host filesystem paths are not.
    for key in ("embedding_model", "llm_model"):
        if Path(str(output["model_information"][key])).is_absolute():
            output["model_information"][key] = Path(str(output["model_information"][key])).name
    if kind == "RETRIEVAL":
        output["retrieval"] = ExperimentRunner(indexer, retriever, store, isolated_index=True).run(
            documents, questions, configs, results
        )
        source = results / "retrieval_experiments.csv"
        output["ranking"] = _typed_rows(
            rank_experiments(source, results / "experiment_ranking.csv")
        )
        analyze_retrieval_errors(
            results / "retrieval_details.csv",
            results / "retrieval_error_analysis.csv",
            settings.rag_score_threshold,
        )
        details = _typed_rows(
            read_csv(results / "retrieval_details.csv", {"experiment_id", "latency_ms"})
        )
        output["performance"] = {
            "retrieval": [
                {
                    "experiment_id": identifier,
                    **latency_summary(
                        [row["latency_ms"] for row in details if row["experiment_id"] == identifier]
                    ),
                }
                for identifier in identifiers
            ]
        }
        write_json(
            results / "retrieval_manifest.json",
            {
                **metadata,
                "experiments": [config.model_dump() for config in configs],
                "artifact_sha256": {
                    name: sha256_file(results / name)
                    for name in (
                        "retrieval_experiments.csv",
                        "retrieval_details.csv",
                        "experiment_audit.json",
                    )
                },
            },
        )
    else:
        config = configs[0]
        for identifier, path in documents.items():
            indexer.index_pdf(
                path, identifier, chunk_size=config.chunk_size, chunk_overlap=config.chunk_overlap
            )
        rows = evaluate_answers(
            questions,
            retriever,
            create_llm_provider(settings),
            settings,
            config,
            results,
            metadata,
            out_of_scope=kind == "OUT_OF_SCOPE",
        )
        prefix = "out_of_scope" if kind == "OUT_OF_SCOPE" else "generation"
        output[f"{prefix}_results" if kind == "OUT_OF_SCOPE" else "generation"] = _typed_rows(rows)
        summary = json.loads((results / f"{prefix}_summary.json").read_text(encoding="utf-8"))
        output["performance"] = summary["performance"]
        if kind == "OUT_OF_SCOPE":
            output["out_of_scope"] = {
                **summary,
                **out_of_scope_statistics(results / "out_of_scope_results.csv"),
            }
        else:
            generation = results / "generation_results.csv"
            evaluate_citations(questions, generation, results / "citation_results.csv")
            output["citation"] = {
                **json.loads((results / "citation_summary.json").read_text(encoding="utf-8")),
                **citation_statistics(results / "citation_results.csv"),
            }
            manual_path = results / "answer_evaluation.csv"
            output["manual_scores"] = {
                "revision": 0,
                "rows": _typed_rows(read_csv(manual_path, set(ANSWER_COLUMNS))),
                "summary": summarize_manual_answers(manual_path, generation),
            }
    with RESEARCH_PLOT_LOCK:
        generate_research_charts(results, figures)
    output["artifacts"] = sorted(
        path.name
        for directory in (results, figures)
        if directory.exists()
        for path in directory.iterdir()
        if path.is_file() and path.suffix in {".csv", ".json", ".png"}
    )
    # Enforce the JSON boundary here, before the coordinator marks the run completed.
    json.dumps(output, ensure_ascii=False, allow_nan=False)
    return output
