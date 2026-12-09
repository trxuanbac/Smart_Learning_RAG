"""Evaluate source retrieval on labeled questions; export only measured results."""

import argparse
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.core.logging import configure_logging
from app.evaluation.dataset_loader import DEFAULT_EVALUATION_DATASET_PATH, load_evaluation_dataset
from app.evaluation.evaluator import DEFAULT_RESULTS_DIRECTORY, RetrievalEvaluator
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.retriever import Retriever
from app.rag.vectorstores.chroma import ChromaVectorStore


def main(argv: list[str] | None = None) -> int:
    """Load labels, execute the configured Retriever and print aggregate metrics."""
    parser = argparse.ArgumentParser(description="Measure retrieval Hit@1/3/5, MRR and latency.")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_EVALUATION_DATASET_PATH)
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--output-directory", type=Path, default=DEFAULT_RESULTS_DIRECTORY)
    args = parser.parse_args(argv)
    if args.top_k < 5:
        parser.error("--top-k must be >= 5 to measure Hit@5")
    try:
        settings = get_settings()
        configure_logging(settings.log_level)
        questions = load_evaluation_dataset(args.dataset)
        if not questions:
            raise ValueError("Evaluation dataset is empty; add verified questions before evaluation")
        retriever = Retriever(
            SentenceTransformerEmbeddingProvider(settings), ChromaVectorStore(settings),
            hybrid_enabled=settings.rag_hybrid_enabled,
            lexical_max_chunks=settings.rag_lexical_max_chunks,
        )
        summary = RetrievalEvaluator(retriever).evaluate(
            questions, top_k=args.top_k, output_directory=args.output_directory,
        )
    except (ApplicationError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    print(f"Questions: {summary.total_questions}")
    print(f"Scored questions: {summary.scored_questions}")
    for label, value in (
        ("Hit@1", summary.hit_at_1), ("Hit@3", summary.hit_at_3),
        ("Hit@5", summary.hit_at_5), ("MRR", summary.mrr),
    ):
        print(f"{label}: {value:.6f}" if value is not None else f"{label}: N/A (no in-scope questions)")
    print(f"Average Retrieval Latency: {summary.average_retrieval_latency_ms:.3f} ms")
    print(f"Results: {args.output_directory / 'retrieval_results.csv'}")
    print(f"Summary: {args.output_directory / 'retrieval_summary.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
