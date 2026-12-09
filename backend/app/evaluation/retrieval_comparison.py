"""Controlled vector/BM25 comparison without generation or application-index writes."""

from datetime import datetime, timezone
import hashlib
from importlib.metadata import version
import json
from pathlib import Path
import platform
from statistics import fmean
from time import perf_counter
from typing import Annotated, Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.metrics import first_relevant_rank, hit_at_k, reciprocal_rank
from app.evaluation.research_io import sha256_file, write_csv, write_json
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.retriever import Retriever
from app.rag.schemas import RetrievedChunk
from app.rag.vectorstores.base import VectorStore

MAX_COMPARISON_BYTES = 4 * 1024 * 1024
STRATEGIES = ("vector", "hybrid")
SOURCE_FILES = (
    "app/evaluation/retrieval_comparison.py",
    "app/evaluation/metrics.py",
    "app/rag/retriever.py",
    "app/rag/lexical.py",
    "app/rag/chunker.py",
    "app/rag/text_cleaner.py",
    "app/rag/document_loader.py",
    "app/rag/embeddings/sentence_transformer.py",
    "app/rag/vectorstores/chroma.py",
    "app/rag/indexing_service.py",
    "app/evaluation/dataset_loader.py",
    "app/evaluation/corpus_validation.py",
    "app/evaluation/retrieval_comparison_report.py",
)
Hash = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
QuestionType = Literal["FACTUAL", "DEFINITION", "COMPARISON", "SYNTHESIS", "OUT_OF_SCOPE"]


class ComparisonConfig(BaseModel):
    """Shared knobs; only retrieval strategy changes between the two branches."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)
    chunk_size: int = Field(default=500, gt=0, le=100000)
    chunk_overlap: int = Field(default=100, ge=0)
    top_k: int = Field(default=5, ge=5, le=100)
    score_threshold: float | None = Field(default=None, ge=-1, le=1)
    lexical_max_chunks: int = Field(default=5000, gt=0, le=1000000)

    @model_validator(mode="after")
    def overlap_below_size(self) -> Self:
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be less than chunk_size")
        return self


class ComparisonSource(BaseModel):
    """Export source identity and real score without exporting document text."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)
    chunk_id: Label
    document_id: Label
    document_name: Label
    page_number: int = Field(ge=1)
    chunk_index: int = Field(ge=0)
    score: float = Field(ge=-1, le=1)
    rank: int = Field(ge=1)


class ComparisonOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)
    latency_ms: float = Field(ge=0)
    sources: list[ComparisonSource] = Field(max_length=100)

    @model_validator(mode="after")
    def consistent_ranks(self) -> Self:
        if [source.rank for source in self.sources] != list(range(1, len(self.sources) + 1)):
            raise ValueError("Source ranks must be consecutive from one")
        if len({source.chunk_id for source in self.sources}) != len(self.sources):
            raise ValueError("Source chunk IDs must be unique within a retrieval")
        return self


class ComparisonRow(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    question_id: Label
    question: str = Field(min_length=1, max_length=10000)
    question_type: QuestionType
    expected_document_id: Label | None
    expected_page_number: int | None = Field(ge=1)
    first_strategy: Literal["vector", "hybrid"]
    vector: ComparisonOutcome
    hybrid: ComparisonOutcome

    @model_validator(mode="after")
    def source_required_in_scope(self) -> Self:
        if not self.question.strip():
            raise ValueError("Question must not be blank")
        if self.question_type == "OUT_OF_SCOPE":
            if self.expected_document_id is not None or self.expected_page_number is not None:
                raise ValueError("OUT_OF_SCOPE has no scored expected source")
        elif self.expected_document_id is None or self.expected_page_number is None:
            raise ValueError("In-scope expected document/page is required")
        return self


class DocumentFingerprint(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    document_name: Label
    sha256: Hash
    page_count: int = Field(gt=0)
    chunk_count: int = Field(gt=0)


class ComparisonManifest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    created_at_utc: str = Field(min_length=20, max_length=40)
    dataset_sha256: Hash
    documents: dict[Label, DocumentFingerprint] = Field(min_length=1, max_length=200)
    configuration: ComparisonConfig
    configuration_sha256: Hash
    embedding_model: Label
    embedding_dimension: int = Field(gt=0)
    source_sha256: dict[str, Hash] = Field(min_length=1, max_length=20)
    packages: dict[Label, Label] = Field(min_length=1, max_length=20)
    python: Label
    latency_policy: Literal[
        "perf_counter around retrieve; no explicit warmup; index/model-document embedding excluded; alternating paired order"
    ]
    relevance_policy: Literal[
        "exact document_id + original PDF page; OUT_OF_SCOPE excluded from Hit/MRR; MRR truncated at top_k"
    ]
    out_of_scope_policy: Literal[
        "candidate-return false positive after shared cosine threshold; not answer refusal or factual correctness"
    ]

    @model_validator(mode="after")
    def provenance_valid(self) -> Self:
        moment = datetime.fromisoformat(self.created_at_utc)
        if moment.utcoffset() is None:
            raise ValueError("Provenance timestamp must contain a timezone")
        if self.configuration_sha256 != _hash_json(self.configuration.model_dump()):
            raise ValueError("configuration hash mismatch")
        if set(self.source_sha256) != set(SOURCE_FILES):
            raise ValueError("Unexpected source-code fingerprint keys")
        return self


class ComparisonBundle(BaseModel):
    """Portable completed-run export; imports remain self-reported observations."""

    model_config = ConfigDict(extra="forbid", strict=True)
    schema_version: Literal["1"] = "1"
    manifest: ComparisonManifest
    rows: list[ComparisonRow] = Field(min_length=1, max_length=2000)
    summary: dict[str, Any]

    @model_validator(mode="after")
    def all_rows_same_inputs(self) -> Self:
        if len({row.question_id for row in self.rows}) != len(self.rows):
            raise ValueError("question_id must be unique")
        for index, row in enumerate(self.rows):
            if row.first_strategy != STRATEGIES[index % 2]:
                raise ValueError("Paired strategy order must alternate")
            if row.expected_document_id is not None:
                document = self.manifest.documents.get(row.expected_document_id)
                if document is None or row.expected_page_number > document.page_count:
                    raise ValueError("Expected source is outside the corpus")
            for strategy in STRATEGIES:
                outcome = getattr(row, strategy)
                if len(outcome.sources) > self.manifest.configuration.top_k:
                    raise ValueError("Retrieved source count exceeds top_k")
                for source in outcome.sources:
                    document = self.manifest.documents.get(source.document_id)
                    if document is None or source.page_number > document.page_count:
                        raise ValueError("Retrieved source is outside the corpus")
                    if source.document_name != document.document_name:
                        raise ValueError("Retrieved filename does not match corpus provenance")
                    threshold = self.manifest.configuration.score_threshold
                    if threshold is not None and source.score < threshold:
                        raise ValueError("Retrieved source is below configured threshold")
        if _hash_json(self.summary) != _hash_json(summarize_comparison(self.rows)):
            raise ValueError("Reported summary does not match actual row observations")
        return self


def _hash_json(value: Any) -> str:
    return hashlib.sha256(
        json.dumps(
            value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
        ).encode()
    ).hexdigest()


def _metric_values(row: ComparisonRow, strategy: str) -> dict[str, int | float | None]:
    outcome = getattr(row, strategy)
    if row.question_type == "OUT_OF_SCOPE":
        return {
            "hit_at_1": None,
            "hit_at_3": None,
            "hit_at_5": None,
            "reciprocal_rank": None,
            "first_relevant_rank": None,
        }
    sources = [
        RetrievedChunk(**source.model_dump(), text="Source identity only")
        for source in outcome.sources
    ]
    return {
        **{
            f"hit_at_{k}": hit_at_k(sources, row.expected_document_id, row.expected_page_number, k)
            for k in (1, 3, 5)
        },
        "reciprocal_rank": reciprocal_rank(
            sources, row.expected_document_id, row.expected_page_number
        ),
        "first_relevant_rank": first_relevant_rank(
            sources, row.expected_document_id, row.expected_page_number
        ),
    }


def _percentile(values: list[float], percentile: float) -> float:
    """Linear interpolation between ordered measured values, including small n."""
    ordered = sorted(values)
    position = (len(ordered) - 1) * percentile
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def summarize_comparison(rows: list[ComparisonRow]) -> dict[str, Any]:
    """Describe paired observations, without p-values or causal/generalization claims."""
    if not rows:
        raise ValueError("Measured comparison rows are required")
    scored = [row for row in rows if row.question_type != "OUT_OF_SCOPE"]
    oos = [row for row in rows if row.question_type == "OUT_OF_SCOPE"]
    summaries: dict[str, Any] = {}
    for strategy in STRATEGIES:
        metrics = [_metric_values(row, strategy) for row in scored]
        latencies = [getattr(row, strategy).latency_ms for row in rows]
        summaries[strategy] = {
            **{
                name: fmean([values[name] for values in metrics]) if metrics else None
                for name in ("hit_at_1", "hit_at_3", "hit_at_5")
            },
            "mrr": fmean([values["reciprocal_rank"] for values in metrics]) if metrics else None,
            "average_latency_ms": fmean(latencies),
            "latency_p50_ms": _percentile(latencies, 0.50),
            "latency_p95_ms": _percentile(latencies, 0.95),
            "out_of_scope_candidate_false_positives": sum(
                bool(getattr(row, strategy).sources) for row in oos
            ),
            "out_of_scope_candidate_false_positive_rate": fmean(
                [int(bool(getattr(row, strategy).sources)) for row in oos]
            )
            if oos
            else None,
        }
    differences = {
        name: summaries["hybrid"][name] - summaries["vector"][name] if scored else None
        for name in ("hit_at_1", "hit_at_3", "hit_at_5", "mrr")
    }
    differences["out_of_scope_candidate_false_positive_rate"] = (
        (
            summaries["hybrid"]["out_of_scope_candidate_false_positive_rate"]
            - summaries["vector"]["out_of_scope_candidate_false_positive_rate"]
        )
        if oos
        else None
    )
    paired_latencies = [row.hybrid.latency_ms - row.vector.latency_ms for row in rows]
    paired_ranks = [
        (
            _metric_values(row, "hybrid")["reciprocal_rank"],
            _metric_values(row, "vector")["reciprocal_rank"],
        )
        for row in scored
    ]
    return {
        "total_questions": len(rows),
        "scored_questions": len(scored),
        "out_of_scope_questions": len(oos),
        "latency_question_count": len(rows),
        "strategies": summaries,
        "paired_differences": {
            **differences,
            "average_latency_ms": fmean(paired_latencies),
            "latency_delta_p50_ms": _percentile(paired_latencies, 0.5),
            "latency_delta_p95_ms": _percentile(paired_latencies, 0.95),
            "reciprocal_rank_improved": sum(h > v for h, v in paired_ranks),
            "reciprocal_rank_worsened": sum(h < v for h, v in paired_ranks),
            "reciprocal_rank_tied": sum(h == v for h, v in paired_ranks),
        },
        "interpretation": "Descriptive paired results only; no significance test, no independent holdout or human-label approval implied; small-n p95 is unstable; retrieval candidates do not measure answer correctness/refusal.",
    }


class RetrievalComparisonRunner:
    """Build one explicitly isolated index, then vary only the Retriever strategy."""

    def __init__(
        self,
        indexing_service: DocumentIndexingService,
        embedding_provider: EmbeddingProvider,
        vector_store: VectorStore,
        *,
        embedding_model: str,
        isolated_index: bool = False,
    ) -> None:
        self._indexer = indexing_service
        self._embedding = embedding_provider
        self._store = vector_store
        self._model = embedding_model
        self._isolated = isolated_index

    def run(
        self,
        dataset: str | Path,
        documents: dict[str, str],
        config: ComparisonConfig,
        output_directory: str | Path,
    ) -> dict[str, Any]:
        """Publish completed actual observations only in a fresh output directory."""
        if not self._isolated:
            raise ValueError("An explicitly isolated index is required")
        output = Path(output_directory)
        if output.exists():
            raise ValueError("Use a fresh output directory; existing reports are immutable")
        questions = load_evaluation_dataset(dataset)
        if not questions or len(questions) > 2000:
            raise ValueError("Require 1..2000 validated evaluation questions")
        validate_dataset_sources(questions, documents)
        if not documents:
            raise ValueError("Corpus must not be empty")
        initial_dataset_hash = sha256_file(dataset)
        document_hashes = {identifier: sha256_file(path) for identifier, path in documents.items()}
        source_hashes = {
            name: sha256_file(Path(__file__).resolve().parents[2] / name) for name in SOURCE_FILES
        }
        # Reserve the run before index writes; a failure remains visibly incomplete.
        try:
            output.mkdir(parents=True, exist_ok=False)
        except FileExistsError as exc:
            raise ValueError("Use a fresh output directory") from exc
        write_json(
            output / "incomplete.json",
            {"status": "INCOMPLETE", "dataset_sha256": initial_dataset_hash},
        )
        self._store.clear()
        fingerprints = {}
        import pymupdf

        for identifier, path in sorted(documents.items()):
            indexed = self._indexer.index_pdf(
                path, identifier, chunk_size=config.chunk_size, chunk_overlap=config.chunk_overlap
            )
            with pymupdf.open(path) as pdf:
                total_pages = pdf.page_count
            fingerprints[identifier] = DocumentFingerprint(
                document_name=Path(path).name,
                sha256=document_hashes[identifier],
                page_count=total_pages,
                chunk_count=indexed.chunk_count,
            )
        retrievers = {
            strategy: Retriever(
                self._embedding,
                self._store,
                hybrid_enabled=strategy == "hybrid",
                lexical_max_chunks=config.lexical_max_chunks,
            )
            for strategy in STRATEGIES
        }
        rows = []
        for index, question in enumerate(questions):
            order = STRATEGIES if index % 2 == 0 else tuple(reversed(STRATEGIES))
            outcomes = {}
            for strategy in order:
                started = perf_counter()
                chunks = retrievers[strategy].retrieve(
                    question.question, top_k=config.top_k, score_threshold=config.score_threshold
                )
                latency = (perf_counter() - started) * 1000
                outcomes[strategy] = ComparisonOutcome(
                    latency_ms=latency,
                    sources=[
                        ComparisonSource.model_validate(chunk.model_dump(exclude={"text"}))
                        for chunk in chunks
                    ],
                )
            rows.append(
                ComparisonRow(
                    question_id=question.question_id,
                    question=question.question,
                    question_type=question.question_type,
                    expected_document_id=question.expected_document_id
                    if question.question_type != "OUT_OF_SCOPE"
                    else None,
                    expected_page_number=question.expected_page_number
                    if question.question_type != "OUT_OF_SCOPE"
                    else None,
                    first_strategy=order[0],
                    **outcomes,
                )
            )
        if (
            initial_dataset_hash != sha256_file(dataset)
            or document_hashes
            != {identifier: sha256_file(path) for identifier, path in documents.items()}
            or source_hashes
            != {
                name: sha256_file(Path(__file__).resolve().parents[2] / name)
                for name in SOURCE_FILES
            }
        ):
            raise ValueError("Dataset, corpus or source code changed during comparison")
        manifest = ComparisonManifest(
            created_at_utc=datetime.now(timezone.utc).isoformat(),
            dataset_sha256=initial_dataset_hash,
            documents=fingerprints,
            configuration=config,
            configuration_sha256=_hash_json(config.model_dump()),
            embedding_model=self._model,
            embedding_dimension=self._embedding.get_dimension(),
            source_sha256=source_hashes,
            packages={
                name: version(name)
                for name in ("sentence-transformers", "chromadb", "PyMuPDF", "pydantic")
            },
            python=platform.python_version(),
            latency_policy="perf_counter around retrieve; no explicit warmup; index/model-document embedding excluded; alternating paired order",
            relevance_policy="exact document_id + original PDF page; OUT_OF_SCOPE excluded from Hit/MRR; MRR truncated at top_k",
            out_of_scope_policy="candidate-return false positive after shared cosine threshold; not answer refusal or factual correctness",
        )
        summary = summarize_comparison(rows)
        bundle = ComparisonBundle(manifest=manifest, rows=rows, summary=summary)
        _write_reports(output, bundle)
        (output / "incomplete.json").unlink()
        return summary


def _unique_json_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    record = {}
    for key, value in pairs:
        if key in record:
            raise ValueError("Duplicate JSON object key")
        record[key] = value
    return record


def inspect_comparison_bundle(payload: bytes) -> dict[str, Any]:
    """Validate bounded uploaded observations and recompute all displayed metrics.

    This never reads paths or executes HTML. Hash format/integrity checks cannot
    establish that an uploaded run occurred; the UI always labels that limitation.
    """
    if len(payload) > MAX_COMPARISON_BYTES:
        raise ValueError("Comparison upload is too large (maximum 4 MiB)")
    try:
        parsed = json.loads(payload, object_pairs_hook=_unique_json_keys)
        bundle = ComparisonBundle.model_validate(parsed)
    except (UnicodeError, json.JSONDecodeError, ValueError, RecursionError) as exc:
        raise ValueError(f"Invalid comparison bundle: {str(exc)[:300]}") from None
    return {
        "verification_status": "IMPORTED_UNVERIFIED",
        "manifest": bundle.manifest.model_dump(mode="json"),
        "summary": summarize_comparison(bundle.rows),
        "paired_results": [_export_row(row) for row in bundle.rows],
    }


def _export_row(row: ComparisonRow) -> dict[str, Any]:
    record = {
        "question_id": row.question_id,
        "question": row.question,
        "question_type": row.question_type,
        "expected_document_id": row.expected_document_id,
        "expected_page_number": row.expected_page_number,
        "first_strategy": row.first_strategy,
    }
    for strategy in STRATEGIES:
        outcome = getattr(row, strategy)
        record.update(
            {f"{strategy}_{key}": value for key, value in _metric_values(row, strategy).items()}
        )
        top = outcome.sources[0] if outcome.sources else None
        record.update(
            {
                f"{strategy}_latency_ms": outcome.latency_ms,
                f"{strategy}_retrieved_count": len(outcome.sources),
                f"{strategy}_top_1_document_id": top.document_id if top else None,
                f"{strategy}_top_1_page_number": top.page_number if top else None,
                f"{strategy}_sources": json.dumps(
                    [source.model_dump() for source in outcome.sources],
                    ensure_ascii=False,
                    allow_nan=False,
                ),
            }
        )
    record["hybrid_minus_vector_latency_ms"] = row.hybrid.latency_ms - row.vector.latency_ms
    return record


def _write_reports(directory: Path, bundle: ComparisonBundle) -> None:
    rows = [_export_row(row) for row in bundle.rows]
    write_csv(directory / "retrieval_comparison_results.csv", rows, list(rows[0]))
    write_json(directory / "retrieval_comparison_summary.json", bundle.summary)
    write_json(
        directory / "retrieval_comparison_manifest.json", bundle.manifest.model_dump(mode="json")
    )
    from app.evaluation.retrieval_comparison_report import render_comparison_report

    html, svg = render_comparison_report(bundle)
    (directory / "retrieval_comparison_report.html").write_text(html, encoding="utf-8")
    (directory / "retrieval_comparison_metrics.svg").write_text(svg, encoding="utf-8")
    # Completion bundle is published last; incomplete.json is removed only after it.
    write_json(directory / "retrieval_comparison_bundle.json", bundle.model_dump(mode="json"))
