"""Isolated, versioned vector/BM25/hybrid measurements on one frozen corpus.

This experiment uses exact in-memory cosine search. It deliberately has no
Chroma handle and is not a production Chroma latency benchmark. No generation,
database writes, external judge calls, or model downloads happen in this module.
"""

from __future__ import annotations

from datetime import datetime, timezone
from importlib.metadata import version
import json
from math import fsum, hypot, isfinite
from pathlib import Path
import platform
from tempfile import TemporaryDirectory
from time import perf_counter
from typing import Any, Protocol

from app.core.config import Settings
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.research_io import sha256_file
from app.evaluation.retrieval_comparison_v2_metrics import summarize_observations
from app.evaluation.retrieval_comparison_v2_schemas import (
    ComparisonDocument,
    ComparisonGold,
    ComparisonV2Bundle,
    ComparisonV2Identity,
    ComparisonV2Manifest,
    ComparisonV2Observation,
    ComparisonV2Result,
    ComparisonV2Source,
    FrozenComparisonCorpus,
    GoldSource,
    QuestionGold,
    RetrievalComparisonV2Config,
    canonical_hash,
    validate_gold_scope,
)
from app.evaluation.schemas import EvaluationQuestion
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.lexical import score_lexical
from app.rag.schemas import DocumentPage, RetrievedChunk
from app.rag.text_cleaner import TextCleaner
from app.rag.word_document_loader import WordDocumentLoader

MAX_BUNDLE_BYTES = 64 * 1024 * 1024
SOURCE_FILES = (
    "app/evaluation/retrieval_comparison_v2.py",
    "app/evaluation/retrieval_comparison_v2_schemas.py",
    "app/evaluation/retrieval_comparison_v2_metrics.py",
    "app/evaluation/retrieval_comparison_v2_report.py",
    "app/rag/lexical.py",
    "app/rag/document_loader.py",
    "app/rag/word_document_loader.py",
    "app/rag/chunker.py",
    "app/rag/text_cleaner.py",
    "app/rag/embeddings/sentence_transformer.py",
)


class ComparisonReranker(Protocol):
    """Optional local capability; returned scores must be real provider relevance scores.

    The adapter must enforce its own inference/time budgets. Return only supplied
    chunks, ordered by relevance, preserving text and source metadata.
    """

    def rerank(
        self, question: str, chunks: list[RetrievedChunk], top_n: int
    ) -> list[RetrievedChunk]: ...


def local_model_fingerprint(directory: str | Path) -> str:
    """Hash local weights/configuration without reading credentials or downloading files."""
    root = Path(directory)
    if not root.is_dir():
        raise ValueError("An existing local embedding model directory is required")
    extensions = {".json", ".safetensors", ".bin", ".model", ".txt", ".vocab", ".merges", ".onnx"}
    entries = {
        path.relative_to(root).as_posix(): sha256_file(path)
        for path in sorted(root.rglob("*"))
        if path.is_file() and path.suffix.lower() in extensions
    }
    if not entries:
        raise ValueError("Local embedding model has no recognized weights or configuration")
    return canonical_hash(entries)


def build_frozen_comparison_corpus(
    documents: dict[str, str],
    embedding_provider: EmbeddingProvider,
    *,
    embedding_model: str,
    chunk_size: int = 500,
    chunk_overlap: int = 100,
    embedding_model_sha256: str | None = None,
) -> FrozenComparisonCorpus:
    """Read original PDFs/Word once and embed chunks once, without any vector-store writes.

    OCR is explicitly disabled, so raster-only evidence is not silently invented.
    Word stays native text and logical segments; no preview/PDF page mapping is used.
    Original paths are never placed in the portable snapshot.
    """
    if not documents or any(
        not isinstance(key, str) or not key.strip() or key != key.strip() for key in documents
    ):
        raise ValueError("Explicit unique nonblank corpus document IDs are required")
    if (
        type(chunk_size) is not int
        or type(chunk_overlap) is not int
        or not 0 <= chunk_overlap < chunk_size
    ):
        raise ValueError("Require chunk_size > 0 and 0 <= chunk_overlap < chunk_size")
    originals = {identity: sha256_file(path) for identity, path in documents.items()}
    cleaner, chunker = TextCleaner(), DocumentChunker()
    word_loader = WordDocumentLoader(Settings(_env_file=None, ocr_enabled=False))
    all_chunks = []
    sources = []
    for identity, filename in sorted(documents.items()):
        path = Path(filename)
        suffix = path.suffix.lower()
        if suffix == ".pdf":
            import pymupdf

            pages = PDFDocumentLoader().load(str(path), identity)
            with pymupdf.open(path) as pdf:
                count = pdf.page_count
            source_format, location = "PDF", "PAGE"
        elif suffix in {".doc", ".docx"}:
            pages = word_loader.load(str(path), identity)
            count = max((page.page_number for page in pages), default=0)
            source_format, location = suffix[1:].upper(), "SEGMENT"
        else:
            raise ValueError("Comparison corpus accepts original PDF/DOC/DOCX only")
        cleaned = [
            DocumentPage(**page.model_dump(exclude={"text"}), text=text)
            for page in pages
            if (text := cleaner.clean(page.text)).strip()
        ]
        chunks = chunker.chunk_pages(cleaned, chunk_size=chunk_size, chunk_overlap=chunk_overlap)
        if not chunks:
            raise ValueError("Every comparison document must contain indexable text")
        all_chunks.extend(chunks)
        sources.append(
            ComparisonDocument(
                document_id=identity,
                document_name=path.name,
                source_sha256=originals[identity],
                source_format=source_format,
                location_type=location,
                locator_count=count,
            )
        )
    vectors = embedding_provider.embed_documents([chunk.text for chunk in all_chunks])
    if len(vectors) != len(all_chunks):
        raise ValueError("Embedding provider returned incorrect document vector count")
    if originals != {identity: sha256_file(path) for identity, path in documents.items()}:
        raise ValueError("Original corpus changed while preparing frozen embeddings")
    return FrozenComparisonCorpus(
        embedding_model=embedding_model,
        embedding_dimension=embedding_provider.get_dimension(),
        embedding_model_sha256=embedding_model_sha256,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        documents=sources,
        records=[
            {"chunk": chunk, "embedding": vector}
            for chunk, vector in zip(all_chunks, vectors, strict=True)
        ],
    )


def _unit(vector: list[float], dimension: int) -> list[float]:
    if (
        not isinstance(vector, list)
        or len(vector) != dimension
        or any(type(value) not in (int, float) or not isfinite(value) for value in vector)
        or not any(vector)
    ):
        raise ValueError(
            "Embedding provider must return a finite nonzero vector of the frozen dimension"
        )
    scale = max(abs(value) for value in vector)
    scaled = [value / scale for value in vector]
    length = hypot(*scaled)
    return [value / length for value in scaled]


def _json(path: Path, value: Any) -> None:
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )


def _source_hashes() -> dict[str, str]:
    root = Path(__file__).resolve().parents[2]
    return {name: sha256_file(root / name) for name in SOURCE_FILES}


def _gold_for_dataset(
    questions: list[EvaluationQuestion],
    corpus: FrozenComparisonCorpus,
    dataset_hash: str,
    supplied: ComparisonGold | None,
) -> ComparisonGold:
    documents = {doc.document_id: doc for doc in corpus.documents}
    corpus_hash = canonical_hash(corpus.model_dump(mode="json"))
    if supplied is None:
        supplied = ComparisonGold(
            dataset_sha256=dataset_hash,
            corpus_sha256=corpus_hash,
            questions=[
                QuestionGold(
                    question_id=q.question_id,
                    sources=[]
                    if q.question_type == "OUT_OF_SCOPE"
                    else [
                        GoldSource(
                            document_id=q.expected_document_id,
                            page_number=q.expected_page_number,
                            location_type=documents[q.expected_document_id].location_type,
                        )
                    ],
                )
                for q in questions
            ],
        )
    supplied = ComparisonGold.model_validate(supplied.model_dump())
    if supplied.dataset_sha256 != dataset_hash or supplied.corpus_sha256 != corpus_hash:
        raise ValueError("Gold dataset/corpus fingerprints mismatch")
    validate_gold_scope(questions, supplied, corpus.documents)
    return supplied


class RetrievalComparisonV2Runner:
    """Measure actual methods on immutable inputs, with no application index dependency."""

    def __init__(
        self,
        embedding_provider: EmbeddingProvider,
        *,
        embedding_model: str,
        reranker: ComparisonReranker | None = None,
        reranker_name: str | None = None,
        embedding_model_directory: str | Path | None = None,
    ) -> None:
        if not embedding_model.strip():
            raise ValueError("Embedding model identity is required")
        if (reranker is None) != (reranker_name is None) or (
            reranker_name is not None and not reranker_name.strip()
        ):
            raise ValueError("Optional reranker requires both explicit provider and model name")
        self._embedding, self._model = embedding_provider, embedding_model
        self._reranker, self._reranker_name = reranker, reranker_name
        self._model_directory = embedding_model_directory

    def _search(
        self,
        question: str,
        strategy: str,
        corpus: FrozenComparisonCorpus,
        units: list[list[float]],
        config: RetrievalComparisonV2Config,
    ) -> list[tuple[int, float]]:
        vector: list[tuple[int, float]] = []
        if strategy != "bm25":
            query = _unit(self._embedding.embed_query(question), corpus.embedding_dimension)
            # Same cosine similarity range/roundoff clamp as Chroma's 1-distance.
            vector = [
                (index, max(-1.0, min(1.0, fsum(a * b for a, b in zip(query, unit, strict=True)))))
                for index, unit in enumerate(units)
            ]
            vector = [
                (index, score)
                for index, score in sorted(vector, key=lambda entry: -entry[1])
                if config.vector_score_threshold is None or score >= config.vector_score_threshold
            ][: config.vector_top_k]
            if strategy == "vector":
                return vector[: config.top_k]
        lexical = score_lexical(question, [record.chunk.text for record in corpus.records])[
            : config.keyword_top_k
        ]
        if strategy == "bm25":
            return lexical[: config.top_k]
        fused: dict[int, float] = {}
        for branch, weight in ((vector, config.vector_weight), (lexical, config.keyword_weight)):
            if weight:
                for rank, (index, _) in enumerate(branch, 1):
                    fused[index] = fused.get(index, 0.0) + weight / (config.rrf_k + rank)
        ordered = sorted(fused.items(), key=lambda item: -item[1])
        if strategy != "hybrid_rerank":
            return ordered[: config.top_k]
        assert self._reranker is not None
        candidates = [
            RetrievedChunk(**corpus.records[index].chunk.model_dump(), score=score, rank=rank)
            for rank, (index, score) in enumerate(ordered[: config.rerank_top_n], 1)
        ]
        trusted = {chunk.chunk_id: index for (index, _), chunk in zip(ordered, candidates)}
        reranked = self._reranker.rerank(question, candidates, config.rerank_top_n)
        if not isinstance(reranked, list) or len(reranked) > len(candidates):
            raise ValueError("Reranker must return a bounded subset of trusted candidates")
        seen: set[str] = set()
        result = []
        for chunk in reranked:
            if (
                not isinstance(chunk, RetrievedChunk)
                or chunk.chunk_id not in trusted
                or chunk.chunk_id in seen
            ):
                raise ValueError("Reranker returned duplicate or foreign source")
            seen.add(chunk.chunk_id)
            index = trusted[chunk.chunk_id]
            if chunk.model_dump(exclude={"score", "rank"}) != corpus.records[
                index
            ].chunk.model_dump() or not isfinite(chunk.score):
                raise ValueError(
                    "Reranker changed trusted source text/metadata or returned invalid score"
                )
            result.append((index, chunk.score))
        return result[: config.top_k]

    def run(
        self,
        dataset_path: str | Path,
        corpus: FrozenComparisonCorpus,
        config: RetrievalComparisonV2Config,
        output_directory: str | Path,
        *,
        gold: ComparisonGold | None = None,
    ) -> ComparisonV2Result:
        """Return structured measured results and immutable paths for CLI or API adapters."""
        output, dataset = Path(output_directory), Path(dataset_path)
        if output.exists():
            raise ValueError("Use a fresh output directory; existing comparisons are immutable")
        config = RetrievalComparisonV2Config.model_validate(config.model_dump())
        corpus = FrozenComparisonCorpus.model_validate(corpus.model_dump())
        if corpus.embedding_model != self._model:
            raise ValueError("Query embedding model must match the frozen corpus model")
        if (
            self._model_directory is not None
            and corpus.embedding_model_sha256 != local_model_fingerprint(self._model_directory)
        ):
            raise ValueError("Local embedding model weights differ from the frozen corpus")
        if self._embedding.get_dimension() != corpus.embedding_dimension:
            raise ValueError("Query embedding dimension must match the frozen corpus")
        if len(corpus.records) > config.max_chunks:
            raise ValueError("Frozen corpus exceeds the configured complete-scan limit")
        dataset_hash = sha256_file(dataset)
        questions = load_evaluation_dataset(dataset)
        if not 1 <= len(questions) <= 2000:
            raise ValueError("Require 1..2000 official evaluation questions")
        documents = {doc.document_id: doc for doc in corpus.documents}
        for question in questions:
            if question.question_type != "OUT_OF_SCOPE" and (
                question.expected_document_id not in documents
                or question.expected_page_number is None
                or question.expected_page_number
                > documents[question.expected_document_id].locator_count
            ):
                raise ValueError(
                    "Expected document ID/PAGE or SEGMENT is outside the frozen corpus"
                )
        labels = _gold_for_dataset(questions, corpus, dataset_hash, gold)
        code_hashes = _source_hashes()
        units = [_unit(record.embedding, corpus.embedding_dimension) for record in corpus.records]
        try:
            output.mkdir(parents=True, mode=0o700, exist_ok=False)
        except FileExistsError as exc:
            raise ValueError("Use a fresh output directory") from exc
        _json(
            output / "incomplete.json",
            {"schema_version": "2", "status": "INCOMPLETE", "dataset_sha256": dataset_hash},
        )
        strategies = ["vector", "bm25", "hybrid"] + (["hybrid_rerank"] if self._reranker else [])
        observations = []
        sequence = 0
        for question in questions:
            for repeat in range(config.repetitions):
                offset = sequence % len(strategies)
                order = strategies[offset:] + strategies[:offset]
                sequence += 1
                for strategy in order:
                    started = perf_counter()
                    ranked = self._search(question.question, strategy, corpus, units, config)
                    latency = (perf_counter() - started) * 1000
                    kind = {
                        "vector": "COSINE",
                        "bm25": "BM25",
                        "hybrid": "RRF",
                        "hybrid_rerank": "RERANKER",
                    }[strategy]
                    sources = [
                        ComparisonV2Source(
                            **corpus.records[index].chunk.model_dump(exclude={"text"}),
                            location_type=documents[
                                corpus.records[index].chunk.document_id
                            ].location_type,
                            score=score,
                            score_kind=kind,
                            rank=rank,
                        )
                        for rank, (index, score) in enumerate(ranked, 1)
                    ]
                    observations.append(
                        ComparisonV2Observation(
                            question_id=question.question_id,
                            strategy=strategy,
                            repeat_index=repeat,
                            latency_ms=latency,
                            sources=sources,
                        )
                    )
        if (
            dataset_hash != sha256_file(dataset)
            or code_hashes != _source_hashes()
            or (
                self._model_directory is not None
                and corpus.embedding_model_sha256 != local_model_fingerprint(self._model_directory)
            )
        ):
            raise ValueError("Dataset or source code changed during comparison")
        manifest = ComparisonV2Manifest(
            created_at_utc=datetime.now(timezone.utc).isoformat(),
            dataset_sha256=dataset_hash,
            corpus_sha256=canonical_hash(corpus.model_dump(mode="json")),
            gold_sha256=canonical_hash(labels.model_dump(mode="json")),
            configuration_sha256=canonical_hash(config.model_dump(mode="json")),
            configuration=config,
            embedding_model=self._model,
            embedding_dimension=corpus.embedding_dimension,
            embedding_model_sha256=corpus.embedding_model_sha256,
            documents=corpus.documents,
            chunk_identities={
                record.chunk.chunk_id: ComparisonV2Identity(
                    **record.chunk.model_dump(exclude={"text"}),
                    location_type=documents[record.chunk.document_id].location_type,
                )
                for record in corpus.records
            },
            source_sha256=code_hashes,
            python=platform.python_version(),
            packages={
                name: version(name) for name in ("sentence-transformers", "pydantic", "PyMuPDF")
            },
            reranker_name=self._reranker_name,
        )
        summary = summarize_observations(observations, questions, labels, config)
        bundle = ComparisonV2Bundle(
            manifest=manifest,
            questions=questions,
            gold=labels,
            observations=observations,
            summary=summary,
        )
        from app.evaluation.retrieval_comparison_v2_report import write_comparison_v2_reports

        with TemporaryDirectory(prefix=".comparison-v2-", dir=output) as temporary:
            staging = Path(temporary)
            write_comparison_v2_reports(staging, bundle, corpus, dataset)
            if sha256_file(staging / "questions.csv") != dataset_hash:
                raise ValueError("Dataset changed while staging frozen reports")
            # Bundle is published last; incomplete marker remains on all failures.
            for path in sorted(
                staging.iterdir(),
                key=lambda path: path.name == "retrieval_comparison_v2_bundle.json",
            ):
                path.replace(output / path.name)
        (output / "incomplete.json").unlink()
        return ComparisonV2Result(
            output,
            output / "retrieval_comparison_v2_bundle.json",
            output / "retrieval_comparison_v2_summary.json",
            output / "retrieval_comparison_v2_results.csv",
            output / "retrieval_comparison_v2_report.html",
            output / "corpus_snapshot.json",
            output / "configuration.json",
            bundle,
        )


def inspect_comparison_v2_bundle(payload: bytes) -> dict[str, Any]:
    """Check portable observations/summary; never attest to external truth or approval."""
    if not isinstance(payload, bytes) or not 0 < len(payload) <= MAX_BUNDLE_BYTES:
        raise ValueError("Comparison v2 bundle exceeds the supported byte budget")
    bundle = ComparisonV2Bundle.model_validate_json(payload)
    return {
        "schema_version": "2",
        "verification_status": "IMPORTED_UNVERIFIED",
        "summary": bundle.summary,
        "manifest": bundle.manifest.model_dump(mode="json"),
    }
