"""Run retrieval experiments in a separate Chroma directory (never the app index)."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import BACKEND_DIR, get_settings
from app.core.exceptions import ApplicationError
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.experiment_runner import ExperimentRunner, load_experiments
from app.evaluation.research_corpus import (
    DOCUMENTS_DIRECTORY,
    DATASET_PATH,
    EXPERIMENTS_PATH,
    RESULTS_DIRECTORY,
    discover_research_documents,
    validate_index_directory,
)
from app.evaluation.research_io import research_manifest, write_json, sha256_file
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.retriever import Retriever
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.chroma import ChromaVectorStore


def main(argv: list[str] | None = None) -> int:
    """Require explicit document IDs and paths to keep corpus labels reproducible."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--document", action="append", default=[], metavar="ID=PDF_PATH")
    parser.add_argument(
        "--research",
        action="store_true",
        help="Discover research PDFs and use research dataset/config/output defaults",
    )
    parser.add_argument("--documents-directory", type=Path, default=DOCUMENTS_DIRECTORY)
    parser.add_argument("--diagnostic-top-k", type=int, default=None)
    parser.add_argument("--dataset", default=None)
    parser.add_argument("--config", default=None)
    parser.add_argument("--output-directory", default=None)
    args = parser.parse_args(argv)
    if not args.research and not args.document:
        parser.error("provide --research or explicit --document ID=PDF_PATH")
    args.dataset = args.dataset or str(
        DATASET_PATH if args.research else BACKEND_DIR / "data/evaluation/questions.csv"
    )
    args.config = args.config or str(
        EXPERIMENTS_PATH if args.research else BACKEND_DIR / "data/evaluation/experiments.yaml"
    )
    args.output_directory = args.output_directory or str(
        RESULTS_DIRECTORY if args.research else BACKEND_DIR / "data/evaluation/results"
    )
    try:
        questions = load_evaluation_dataset(args.dataset)
        if not questions:
            raise ValueError("Dataset is empty; add verified research questions first")
        documents: dict[str, str] = (
            discover_research_documents(args.documents_directory)
            if args.research and not args.document
            else {}
        )
        for item in args.document:
            document_id, separator, path = item.partition("=")
            if (
                not separator
                or not document_id.strip()
                or document_id in documents
                or not Path(path).is_file()
            ):
                raise ValueError("Each --document must be a unique ID=existing_PDF_PATH")
            documents[document_id] = path
        if not documents:
            raise ValueError("WAITING_FOR_DATA: no research PDFs found")
        validate_dataset_sources(questions, documents)
        experiments = load_experiments(args.config)
        if not experiments:
            raise ValueError("Experiment configuration is empty")
        settings = get_settings()
        experiment_path = BACKEND_DIR / "data/experiments/chroma"
        validate_index_directory(experiment_path, settings.chroma_persist_directory)
        store = ChromaVectorStore(
            settings.model_copy(update={"chroma_persist_directory": experiment_path})
        )
        embedding = SentenceTransformerEmbeddingProvider(settings)
        runner = ExperimentRunner(
            DocumentIndexingService(
                PDFDocumentLoader(), TextCleaner(), DocumentChunker(), embedding, store
            ),
            Retriever(
                embedding, store, hybrid_enabled=settings.rag_hybrid_enabled,
                lexical_max_chunks=settings.rag_lexical_max_chunks,
            ),
            store,
            isolated_index=True,
            diagnostic_top_k=args.diagnostic_top_k
            if args.diagnostic_top_k is not None
            else 20
            if args.research
            else None,
        )
        runner.run(documents, questions, experiments, args.output_directory)
        manifest = research_manifest(args.dataset, documents, settings)
        manifest["experiments"] = [item.model_dump() for item in experiments]
        manifest["artifact_sha256"] = {
            name: sha256_file(Path(args.output_directory) / name)
            for name in (
                "retrieval_experiments.csv",
                "retrieval_details.csv",
                "experiment_audit.json",
            )
        }
        manifest["retrieval_policy"] = (
            "unfiltered top_k; no expected source filter; diagnostics excluded from latency"
        )
        write_json(Path(args.output_directory) / "retrieval_manifest.json", manifest)
        print(f"Experiments completed. Reports: {args.output_directory}")
        return 0
    except (ApplicationError, ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
