"""Compare actual RAG sources with expected document IDs and original PDF pages."""

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.exceptions import ApplicationError
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.research_corpus import (
    DATASET_PATH,
    DOCUMENTS_DIRECTORY,
    RESULTS_DIRECTORY,
    discover_research_documents,
)
from app.evaluation.research_io import verify_manifest, sha256_file
from app.evaluation.generation_evaluator import evaluate_citations


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DATASET_PATH)
    parser.add_argument("--documents-directory", type=Path, default=DOCUMENTS_DIRECTORY)
    parser.add_argument("--results-directory", type=Path, default=RESULTS_DIRECTORY)
    args = parser.parse_args(argv)
    try:
        questions = load_evaluation_dataset(args.dataset)
        documents = discover_research_documents(args.documents_directory)
        if not questions or not documents:
            raise ValueError("WAITING_FOR_DATA: real PDFs and labeled questions are required")
        validate_dataset_sources(questions, documents)
        audit = json.loads(
            (args.results_directory / "generation_audit.json").read_text(encoding="utf-8")
        )
        verify_manifest(audit["manifest"], args.dataset, documents)
        if audit.get("results_sha256") != sha256_file(
            args.results_directory / "generation_results.csv"
        ):
            raise ValueError("Generation CSV changed after its measured run")
        rows = evaluate_citations(
            questions,
            args.results_directory / "generation_results.csv",
            args.results_directory / "citation_results.csv",
        )
        print(
            f"Citation ID/page matches evaluated: {len(rows)} questions. Semantic support still requires manual scoring."
        )
    except (ApplicationError, ValueError, OSError, KeyError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
