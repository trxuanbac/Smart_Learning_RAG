"""Shared preflight/composition for explicit selected-config research generation."""

import argparse
import json
from math import isfinite
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.experiment_runner import load_experiments
from app.evaluation.generation_evaluator import evaluate_answers, protect_manual_scores
from app.evaluation.research_corpus import (
    DATASET_PATH,
    DOCUMENTS_DIRECTORY,
    EXPERIMENTS_PATH,
    RESULTS_DIRECTORY,
    discover_research_documents,
    build_research_indexer,
)
from app.evaluation.research_io import research_manifest
from app.rag.retriever import Retriever
from app.rag.llms.factory import create_llm_provider, validate_llm_configuration


def run_answer_evaluation(argv: list[str] | None = None, *, out_of_scope: bool = False) -> int:
    """Require a user-selected experiment; never choose or change app defaults."""
    parser = argparse.ArgumentParser(
        description="Evaluate real RAG with an explicitly chosen retrieval experiment"
    )
    parser.add_argument(
        "--experiment-id",
        required=True,
        help="Configuration chosen by the user, never auto-selected",
    )
    parser.add_argument("--config", type=Path, default=EXPERIMENTS_PATH)
    parser.add_argument("--dataset", type=Path, default=DATASET_PATH)
    parser.add_argument("--documents-directory", type=Path, default=DOCUMENTS_DIRECTORY)
    parser.add_argument("--output-directory", type=Path, default=RESULTS_DIRECTORY)
    parser.add_argument("--score-threshold", type=float, default=None)
    args = parser.parse_args(argv)
    try:
        configs = load_experiments(args.config)
        config = next((item for item in configs if item.experiment_id == args.experiment_id), None)
        if config is None:
            raise ValueError("Unknown experiment_id; select a configuration from the supplied YAML")
        if config.top_k > 20:
            raise ValueError("Selected top_k exceeds current RAGService limit of 20")
        questions = load_evaluation_dataset(args.dataset)
        documents = discover_research_documents(args.documents_directory)
        selected = [q for q in questions if (q.question_type == "OUT_OF_SCOPE") == out_of_scope]
        if not documents or not selected:
            raise ValueError(
                "WAITING_FOR_DATA: real PDFs and questions of the selected type are required"
            )
        validate_dataset_sources(questions, documents)
        if not out_of_scope and (args.output_directory / "citation_results.csv").exists():
            raise ValueError(
                "Existing citation results refer to previous answers; use a fresh output directory"
            )
        if not out_of_scope:
            protect_manual_scores(args.output_directory / "answer_evaluation.csv")
        settings = get_settings()
        if args.score_threshold is not None:
            if not isfinite(args.score_threshold) or not -1 <= args.score_threshold <= 1:
                raise ValueError("Invalid cosine score threshold")
            settings = settings.model_copy(update={"rag_score_threshold": args.score_threshold})
        metadata = research_manifest(args.dataset, documents, settings)
        for name in ("generation_audit.json", "out_of_scope_audit.json"):
            path = args.output_directory / name
            if not path.exists():
                continue
            existing = json.loads(path.read_text(encoding="utf-8"))
            old = existing["manifest"]
            keys = (
                "dataset_sha256",
                "documents",
                "embedding_model",
                "llm_model",
                "score_threshold",
                "max_context_characters",
                "max_output_tokens",
                "answer_policy",
                "gemini_thinking_level",
            )
            if existing["configuration"] != config.model_dump() or any(
                old.get(key) != metadata.get(key) for key in keys
            ) or old.get("llm_provider", "openai") != metadata["llm_provider"] or (
                old.get("retrieval_mode", "vector") != metadata["retrieval_mode"]
                or old.get("ocr_enabled", False) != metadata["ocr_enabled"]
            ):
                raise ValueError(
                    "Do not mix selected configurations, models or input snapshots; use a different output directory"
                )
        validate_llm_configuration(settings)

        # Each evaluation rebuilds the chosen corpus/config in a private temporary index.
        with TemporaryDirectory(prefix="smart-learning-rag-generation-") as temporary:
            indexer, embedding, store = build_research_indexer(settings, Path(temporary))
            for identifier, path in documents.items():
                indexer.index_pdf(
                    path,
                    identifier,
                    chunk_size=config.chunk_size,
                    chunk_overlap=config.chunk_overlap,
                )
            rows = evaluate_answers(
                questions,
                Retriever(
                    embedding, store, hybrid_enabled=settings.rag_hybrid_enabled,
                    lexical_max_chunks=settings.rag_lexical_max_chunks,
                ),
                create_llm_provider(settings),
                settings,
                config,
                args.output_directory,
                metadata,
                out_of_scope=out_of_scope,
            )
        print(
            f"{'OOS' if out_of_scope else 'Generation'} evaluation completed: {len(rows)} questions; config={config.experiment_id}; results={args.output_directory}"
        )
    except (ApplicationError, ValueError, OSError, KeyError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0
