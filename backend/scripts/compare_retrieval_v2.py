"""Compare vector, real BM25 and hybrid using original PDFs/Word or frozen chunks.

Example (from backend):
python scripts/compare_retrieval_v2.py --dataset data/evaluation/questions.csv \
  --document doc-001=data/lesson.pdf --embedding-model-directory /path/to/local/model \
  --output-directory data/evaluation/results/comparison-v2-new --repetitions 3

No model is downloaded; this CLI never opens or mutates the application's index.
"""

import argparse
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import Settings
from app.core.exceptions import ApplicationError
from app.evaluation.retrieval_comparison_v2 import (
    ComparisonGold,
    FrozenComparisonCorpus,
    RetrievalComparisonV2Config,
    RetrievalComparisonV2Runner,
    build_frozen_comparison_corpus,
    local_model_fingerprint,
)
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider


def main(argv: list[str] | None = None) -> int:
    """Require explicit local inference, a common official dataset and fresh private output."""
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--embedding-model-directory", type=Path, required=True)
    parser.add_argument("--embedding-model-name", default=None)
    parser.add_argument("--output-directory", type=Path, required=True)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--document", action="append", metavar="ID=ORIGINAL_PDF_OR_WORD")
    source.add_argument("--corpus-snapshot", type=Path)
    parser.add_argument(
        "--gold",
        type=Path,
        help="Optional retrieval-gold-v2 sidecar with explicit exhaustiveness/grades",
    )
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--repetitions", type=int, default=1)
    parser.add_argument("--vector-top-k", type=int, default=20)
    parser.add_argument("--keyword-top-k", type=int, default=20)
    parser.add_argument("--vector-weight", type=float, default=1.0)
    parser.add_argument("--keyword-weight", type=float, default=1.0)
    parser.add_argument("--rrf-k", type=int, default=60)
    parser.add_argument("--vector-score-threshold", type=float, default=None)
    parser.add_argument("--max-chunks", type=int, default=5000)
    parser.add_argument("--chunk-size", type=int, default=500)
    parser.add_argument("--chunk-overlap", type=int, default=100)
    args = parser.parse_args(argv)
    try:
        if args.output_directory.exists():
            raise ValueError("Use a fresh output directory; historical results are immutable")
        model_directory = args.embedding_model_directory.resolve()
        model_hash = local_model_fingerprint(model_directory)
        config = RetrievalComparisonV2Config(
            top_k=args.top_k,
            repetitions=args.repetitions,
            vector_top_k=args.vector_top_k,
            keyword_top_k=args.keyword_top_k,
            vector_weight=args.vector_weight,
            keyword_weight=args.keyword_weight,
            rrf_k=args.rrf_k,
            vector_score_threshold=args.vector_score_threshold,
            max_chunks=args.max_chunks,
        )
        # Set before sentence-transformers' lazy import; no opt-out download path.
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
        embedding = SentenceTransformerEmbeddingProvider(
            Settings(_env_file=None, embedding_model_name=str(model_directory))
        )
        if args.corpus_snapshot:
            if args.corpus_snapshot.stat().st_size > 128 * 1024 * 1024:
                raise ValueError("Frozen corpus JSON exceeds the 128 MiB input limit")
            corpus = FrozenComparisonCorpus.model_validate_json(args.corpus_snapshot.read_bytes())
            if corpus.embedding_model_sha256 != model_hash:
                raise ValueError(
                    "Frozen corpus must carry the matching local model weights fingerprint"
                )
            model_name = args.embedding_model_name or corpus.embedding_model
        else:
            documents = {}
            for item in args.document:
                identity, separator, filename = item.partition("=")
                if (
                    not separator
                    or not identity.strip()
                    or identity != identity.strip()
                    or identity in documents
                ):
                    raise ValueError("Each --document must be a unique nonblank ID=ORIGINAL_PATH")
                documents[identity] = filename
            model_name = args.embedding_model_name or model_directory.name
            corpus = build_frozen_comparison_corpus(
                documents,
                embedding,
                embedding_model=model_name,
                embedding_model_sha256=model_hash,
                chunk_size=args.chunk_size,
                chunk_overlap=args.chunk_overlap,
            )
        gold = ComparisonGold.model_validate_json(args.gold.read_bytes()) if args.gold else None
        result = RetrievalComparisonV2Runner(
            embedding, embedding_model=model_name, embedding_model_directory=model_directory
        ).run(args.dataset, corpus, config, args.output_directory, gold=gold)
        print(
            f"Retrieval comparison v2 completed: {result.summary['total_questions']} questions, {args.repetitions} repetitions."
        )
        print(f"Report: {result.report_path}")
        print(
            "IN_MEMORY_EXACT_COSINE; not Chroma production latency. Unmeasured labels/costs/refusal stay null."
        )
        return 0
    except (ApplicationError, OSError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
