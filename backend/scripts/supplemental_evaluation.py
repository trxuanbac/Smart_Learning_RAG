"""Prepare/validate/run a separate Word/PDF and Vietnamese/English retrieval study."""

from __future__ import annotations

import argparse
import csv
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings
from app.core.exceptions import ApplicationError
from app.evaluation.dataset_loader import CSV_COLUMNS
from app.evaluation.supplemental_dataset import load_supplemental_dataset, prepare_supplemental_protocol


def main(argv: list[str] | None = None) -> int:
    """Create only an empty template; all research labels must come from real sources."""
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    initialize = commands.add_parser("init", help="Create an empty official-format CSV")
    initialize.add_argument("--directory", type=Path, required=True)
    for name in ("prepare", "validate", "run"):
        command = commands.add_parser(name)
        command.add_argument("--dataset", type=Path, required=True)
        command.add_argument("--protocol", type=Path, required=True)
        command.add_argument("--corpus-directory", type=Path, required=True)
        if name == "prepare":
            command.add_argument("--study-id", required=True)
            command.add_argument("--source", action="append", required=True, metavar="DOCUMENT_ID=RELATIVE_FILE")
            command.add_argument("--question-language", choices=("vi", "en"), default="vi")
            command.add_argument("--answer-language", choices=("vi", "en"), default="vi")
        elif name == "run":
            command.add_argument("--output-directory", type=Path, required=True)
            command.add_argument("--top-k", type=int, default=5)
    args = parser.parse_args(argv)
    try:
        if args.command == "init":
            args.directory.mkdir(parents=True, exist_ok=True)
            target = args.directory / "questions.csv"
            with target.open("x", encoding="utf-8", newline="") as stream:
                csv.writer(stream).writerow(CSV_COLUMNS)
            print(f"Empty template: {target}; add real verified questions before preparing a protocol.")
            return 0
        settings = get_settings()
        if args.command == "prepare":
            sources: dict[str, str] = {}
            for item in args.source:
                identity, separator, path = item.partition("=")
                if not separator or not identity.strip() or not path.strip() or identity in sources:
                    raise ValueError("Each --source requires a unique DOCUMENT_ID=RELATIVE_FILE")
                sources[identity] = path
            protocol = prepare_supplemental_protocol(
                args.dataset, args.corpus_directory, sources, args.protocol,
                study_id=args.study_id, question_language=args.question_language,
                answer_language=args.answer_language, settings=settings,
            )
            print(f"Protocol: {args.protocol}; label status: {protocol.label_status} (not human approved).")
            return 0
        loaded = load_supplemental_dataset(args.dataset, args.protocol, args.corpus_directory, settings=settings)
        if args.command == "validate":
            print(f"Structurally valid: {len(loaded.questions)} questions, {len(loaded.protocol.sources)} sources; label status: {loaded.protocol.label_status}.")
            return 0
        if loaded.protocol.label_status != "REVIEWED":
            raise ValueError("Human label review is required; DRAFT studies cannot run")
        if args.top_k < 5:
            raise ValueError("--top-k must be >= 5")
        from app.evaluation.supplemental_runner import evaluate_supplemental_retrieval
        from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
        from app.rag.retriever import Retriever
        from app.rag.vectorstores.chroma import ChromaVectorStore

        retriever = Retriever(
            SentenceTransformerEmbeddingProvider(settings), ChromaVectorStore(settings),
            hybrid_enabled=settings.rag_hybrid_enabled, lexical_max_chunks=settings.rag_lexical_max_chunks,
        )
        summary = evaluate_supplemental_retrieval(
            retriever, args.dataset, args.protocol, args.corpus_directory, args.output_directory,
            top_k=args.top_k, settings=settings,
        )
        print(f"Retrieval completed: {summary.total_questions} questions; results: {args.output_directory}")
        print("No LLM generation performed. These results belong only to the supplemental protocol.")
        return 0
    except (ApplicationError, OSError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
