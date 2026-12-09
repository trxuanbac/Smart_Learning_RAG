"""Measure a real local PDF in an isolated temporary index; optional paid LLM call."""

import argparse
import csv
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import BACKEND_DIR, get_settings
from app.core.exceptions import ApplicationError
from app.evaluation.performance import measure_performance
from app.evaluation.research_corpus import build_research_indexer
from app.evaluation.research_io import retrieval_metadata
from app.rag.llms.factory import create_llm_provider, validate_llm_configuration
from app.rag.retriever import Retriever


def main(argv: list[str] | None = None) -> int:
    """Write a completed measurement only; do not save questions or document text."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file_path", type=Path)
    parser.add_argument("--document-id", required=True)
    parser.add_argument("--question", required=True)
    parser.add_argument(
        "--with-llm", action="store_true", help="Call configured real LLM; may incur API charges"
    )
    parser.add_argument(
        "--output", type=Path, default=BACKEND_DIR / "data/research/results/performance_results.csv"
    )
    args = parser.parse_args(argv)
    try:
        settings = get_settings()
        if not args.file_path.is_file():
            raise ValueError("Supply an existing local PDF")
        if args.with_llm:
            validate_llm_configuration(settings)
        with TemporaryDirectory(prefix="smart-learning-rag-benchmark-") as temporary:
            indexer, embedding, store = build_research_indexer(settings, Path(temporary))
            row = measure_performance(
                indexer,
                Retriever(
                    embedding, store, hybrid_enabled=settings.rag_hybrid_enabled,
                    lexical_max_chunks=settings.rag_lexical_max_chunks,
                ),
                create_llm_provider(settings) if args.with_llm else None,
                settings,
                str(args.file_path),
                args.document_id,
                args.question,
            )
            row.update(retrieval_metadata(settings))
            args.output.parent.mkdir(parents=True, exist_ok=True)
            if args.output.exists() and args.output.stat().st_size:
                with args.output.open(encoding="utf-8", newline="") as stream:
                    if next(csv.reader(stream), []) != list(row):
                        raise ValueError("Existing performance CSV has a different header")
            write_header = not args.output.exists() or args.output.stat().st_size == 0
            with args.output.open("a", encoding="utf-8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=list(row))
                if write_header:
                    writer.writeheader()
                writer.writerow(row)
        for key, value in row.items():
            print(f"{key}: {value if value is not None else 'not measured'}")
    except (ApplicationError, ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
