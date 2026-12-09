"""Compare actual vector/hybrid retrieval in one temporary index, without an LLM."""

import argparse
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.research_corpus import build_research_indexer
from app.evaluation.retrieval_comparison import ComparisonConfig, RetrievalComparisonRunner


def main(argv: list[str] | None = None) -> int:
    """Require explicit inputs and a fresh output; cached embedding models by default."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--document", action="append", required=True, metavar="ID=PDF_PATH")
    parser.add_argument("--output-directory", type=Path, required=True)
    parser.add_argument("--chunk-size", type=int, default=500)
    parser.add_argument("--chunk-overlap", type=int, default=100)
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--score-threshold", type=float, default=None)
    parser.add_argument("--lexical-max-chunks", type=int, default=5000)
    parser.add_argument(
        "--allow-model-download",
        action="store_true",
        help="Allow downloading the configured embedding model; default uses cache only",
    )
    args = parser.parse_args(argv)
    try:
        if args.output_directory.exists():
            raise ValueError("Use a fresh output directory; existing reports are immutable")
        config = ComparisonConfig(
            chunk_size=args.chunk_size,
            chunk_overlap=args.chunk_overlap,
            top_k=args.top_k,
            score_threshold=args.score_threshold,
            lexical_max_chunks=args.lexical_max_chunks,
        )
        documents = {}
        for item in args.document:
            identifier, separator, path = item.partition("=")
            if (
                not separator
                or not identifier.strip()
                or identifier != identifier.strip()
                or identifier in documents
            ):
                raise ValueError("Each --document must be a unique nonblank ID=PDF_PATH")
            documents[identifier] = path
        questions = load_evaluation_dataset(args.dataset)
        if not questions:
            raise ValueError("Dataset must contain validated questions")
        validate_dataset_sources(questions, documents)
        settings = get_settings()
        configure_logging(settings.log_level)
        if not args.allow_model_download:
            os.environ["HF_HUB_OFFLINE"] = "1"
            os.environ["TRANSFORMERS_OFFLINE"] = "1"
        with TemporaryDirectory(prefix="smart-learning-rag-comparison-") as temporary:
            indexer, embedding, store = build_research_indexer(settings, Path(temporary))
            summary = RetrievalComparisonRunner(
                indexer,
                embedding,
                store,
                embedding_model=settings.embedding_model_name,
                isolated_index=True,
            ).run(args.dataset, documents, config, args.output_directory)
        print(
            f"Comparison completed: {summary['total_questions']} questions; scored={summary['scored_questions']}; OUT_OF_SCOPE={summary['out_of_scope_questions']}"
        )
        print(f"Reports: {args.output_directory}")
        print(
            "Descriptive retrieval results only; no answer evaluation or human-label approval implied."
        )
        return 0
    except (ApplicationError, ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
