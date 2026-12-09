"""Versioned comparison inputs; original RAG and official CSV schemas stay unchanged."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
import hashlib
import json
from math import isfinite
from pathlib import Path
from typing import Annotated, Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.evaluation.schemas import EvaluationQuestion
from app.rag.schemas import DocumentChunk

Hash = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Strategy = Literal["vector", "bm25", "hybrid", "hybrid_rerank"]
LocationType = Literal["PAGE", "SEGMENT"]


def canonical_hash(value: Any) -> str:
    """Fingerprint finite canonical JSON without including filesystem paths or secrets."""
    return hashlib.sha256(
        json.dumps(
            value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
        ).encode()
    ).hexdigest()


class StrictComparisonModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, frozen=True)


class ComparisonDocument(StrictComparisonModel):
    document_id: Label
    document_name: Label
    source_sha256: Hash
    source_format: Literal["PDF", "DOC", "DOCX"]
    location_type: LocationType
    locator_count: int = Field(gt=0)

    @model_validator(mode="after")
    def meaningful_locator(self) -> Self:
        if (self.source_format == "PDF") != (self.location_type == "PAGE"):
            raise ValueError("PDF uses physical PAGE; DOC/DOCX use logical SEGMENT")
        return self


class ComparisonChunkRecord(StrictComparisonModel):
    chunk: DocumentChunk
    embedding: list[float] = Field(min_length=1, max_length=8192)

    @model_validator(mode="after")
    def usable_vector(self) -> Self:
        if not all(isfinite(v) for v in self.embedding) or not any(self.embedding):
            raise ValueError("Frozen embeddings must be finite and nonzero")
        if not self.chunk.chunk_id.strip() or not self.chunk.document_id.strip():
            raise ValueError("Frozen chunk identities must not be blank")
        return self


class FrozenComparisonCorpus(StrictComparisonModel):
    """Exact chunk/vector snapshot shared by all strategies; no persistent index handle."""

    schema_version: Literal["retrieval-corpus-v2"] = "retrieval-corpus-v2"
    embedding_model: Label
    embedding_dimension: int = Field(gt=0, le=8192)
    embedding_model_sha256: Hash | None = None
    embedding_metric: Literal["cosine"] = "cosine"
    embedding_normalization: Literal["L2", "NONE", "UNKNOWN"] = "UNKNOWN"
    chunk_size: int = Field(default=500, gt=0, le=100000)
    chunk_overlap: int = Field(default=100, ge=0)
    preprocessing_policy: Literal[
        "existing-loaders-cleaner-chunker; OCR disabled; Word logical segments"
    ] = "existing-loaders-cleaner-chunker; OCR disabled; Word logical segments"
    documents: list[ComparisonDocument] = Field(min_length=1, max_length=200)
    records: list[ComparisonChunkRecord] = Field(min_length=1, max_length=50000)

    @model_validator(mode="after")
    def complete_consistent_snapshot(self) -> Self:
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be smaller than chunk_size")
        documents = {document.document_id: document for document in self.documents}
        if len(documents) != len(self.documents):
            raise ValueError("Frozen document IDs must be unique")
        identities = [record.chunk.chunk_id for record in self.records]
        if len(set(identities)) != len(identities):
            raise ValueError("Frozen chunk IDs must be unique")
        represented: set[str] = set()
        positions: set[tuple[str, int]] = set()
        for record in self.records:
            chunk = record.chunk
            document = documents.get(chunk.document_id)
            if document is None or chunk.document_name != document.document_name:
                raise ValueError("Chunk must belong to its declared original document")
            if chunk.page_number > document.locator_count:
                raise ValueError("Chunk PAGE/SEGMENT locator exceeds original source bounds")
            if len(record.embedding) != self.embedding_dimension:
                raise ValueError("Frozen embedding dimension mismatch")
            position = chunk.document_id, chunk.chunk_index
            if position in positions:
                raise ValueError("chunk_index must be unique within each document")
            positions.add(position)
            represented.add(chunk.document_id)
        if represented != set(documents):
            raise ValueError("Every frozen document must contain indexed text chunks")
        return self


class GoldSource(StrictComparisonModel):
    document_id: Label
    page_number: int = Field(ge=1)
    location_type: LocationType
    grade: int | None = Field(default=None, ge=1, le=3)


class QuestionGold(StrictComparisonModel):
    """Exhaustiveness is an annotation assertion, never inferred from a primary CSV label."""

    question_id: Label
    sources: list[GoldSource] = Field(default_factory=list, max_length=1000)
    relevance_complete: bool = False
    graded: bool = False

    @model_validator(mode="after")
    def distinct_sources(self) -> Self:
        keys = [(source.document_id, source.page_number) for source in self.sources]
        if len(set(keys)) != len(keys):
            raise ValueError("Duplicate gold document/locator pairs")
        return self


class ComparisonGold(StrictComparisonModel):
    schema_version: Literal["retrieval-gold-v2"] = "retrieval-gold-v2"
    dataset_sha256: Hash
    corpus_sha256: Hash
    questions: list[QuestionGold] = Field(min_length=1, max_length=2000)
    annotation_status: Literal["SUPPLIED_LABELS_NOT_INDEPENDENTLY_VERIFIED"] = (
        "SUPPLIED_LABELS_NOT_INDEPENDENTLY_VERIFIED"
    )

    @model_validator(mode="after")
    def unique_questions(self) -> Self:
        if len({row.question_id for row in self.questions}) != len(self.questions):
            raise ValueError("Gold question IDs must be unique")
        return self


class RetrievalComparisonV2Config(StrictComparisonModel):
    """Central experimental parameters; thresholds apply only to cosine vector candidates."""

    top_k: int = Field(default=5, ge=1, le=100)
    repetitions: int = Field(default=1, ge=1, le=10)
    vector_top_k: int = Field(default=20, ge=1, le=1000)
    keyword_top_k: int = Field(default=20, ge=1, le=1000)
    vector_weight: float = Field(default=1.0, ge=0, le=100)
    keyword_weight: float = Field(default=1.0, ge=0, le=100)
    rrf_k: int = Field(default=60, ge=1, le=10000)
    vector_score_threshold: float | None = Field(default=None, ge=-1, le=1)
    rerank_top_n: int = Field(default=20, ge=1, le=1000)
    max_chunks: int = Field(default=5000, ge=1, le=50000)

    @model_validator(mode="after")
    def nonzero_fusion(self) -> Self:
        if self.vector_weight + self.keyword_weight == 0:
            raise ValueError("At least one fusion branch must have positive weight")
        if self.vector_top_k < self.top_k or self.keyword_top_k < self.top_k:
            raise ValueError("Candidate top-k must cover final top_k")
        if self.rerank_top_n < self.top_k:
            raise ValueError("rerank_top_n must cover final top_k")
        return self


class ComparisonV2Identity(StrictComparisonModel):
    chunk_id: Label
    document_id: Label
    document_name: Label
    page_number: int = Field(ge=1)
    chunk_index: int = Field(ge=0)
    location_type: LocationType


class ComparisonV2Source(ComparisonV2Identity):
    score: float
    score_kind: Literal["COSINE", "BM25", "RRF", "RERANKER"]
    rank: int = Field(ge=1)


class ComparisonV2Observation(StrictComparisonModel):
    question_id: Label
    strategy: Strategy
    repeat_index: int = Field(ge=0)
    latency_ms: float = Field(ge=0)
    sources: list[ComparisonV2Source] = Field(max_length=100)

    @model_validator(mode="after")
    def valid_ranks(self) -> Self:
        if [source.rank for source in self.sources] != list(range(1, len(self.sources) + 1)):
            raise ValueError("Consecutive source ranks must start at one")
        if len({source.chunk_id for source in self.sources}) != len(self.sources):
            raise ValueError("Returned chunks must be unique")
        return self


class ComparisonV2Manifest(StrictComparisonModel):
    created_at_utc: str
    dataset_sha256: Hash
    corpus_sha256: Hash
    gold_sha256: Hash
    configuration_sha256: Hash
    configuration: RetrievalComparisonV2Config
    embedding_model: Label
    embedding_dimension: int = Field(gt=0)
    embedding_model_sha256: Hash | None = None
    documents: list[ComparisonDocument] = Field(min_length=1, max_length=200)
    chunk_identities: dict[Label, ComparisonV2Identity] = Field(min_length=1, max_length=50000)
    source_sha256: dict[str, Hash] = Field(min_length=1, max_length=30)
    python: str
    packages: dict[str, str]
    reranker_name: Label | None = None
    search_engine: Literal["IN_MEMORY_EXACT_COSINE"] = "IN_MEMORY_EXACT_COSINE"
    latency_policy: Literal[
        "perf_counter around each method; vector/hybrid include query embedding; document embedding and model dimension preparation excluded; rotated paired order; no explicit warmup; not Chroma production latency"
    ] = "perf_counter around each method; vector/hybrid include query embedding; document embedding and model dimension preparation excluded; rotated paired order; no explicit warmup; not Chroma production latency"
    relevance_policy: Literal[
        "exact document_id + PAGE/SEGMENT; top-k chunk positions; repeated locator gains zero; exhaustive labels required for Recall/Precision/AP; complete grades required for graded nDCG"
    ] = "exact document_id + PAGE/SEGMENT; top-k chunk positions; repeated locator gains zero; exhaustive labels required for Recall/Precision/AP; complete grades required for graded nDCG"
    out_of_scope_policy: Literal[
        "retrieval metrics null; candidate-return rate only; answer refusal and costs not measured"
    ] = "retrieval metrics null; candidate-return rate only; answer refusal and costs not measured"

    @model_validator(mode="after")
    def consistent_frozen_identities(self) -> Self:
        if datetime.fromisoformat(self.created_at_utc).utcoffset() is None:
            raise ValueError("Comparison timestamp requires an explicit timezone")
        documents = {doc.document_id: doc for doc in self.documents}
        if len(documents) != len(self.documents):
            raise ValueError("Manifest document IDs must be unique")
        for key, source in self.chunk_identities.items():
            document = documents.get(source.document_id)
            if (
                key != source.chunk_id
                or document is None
                or source.document_name != document.document_name
                or source.location_type != document.location_type
                or source.page_number > document.locator_count
            ):
                raise ValueError("Manifest chunk identity lies outside frozen original source")
        return self


def validate_gold_scope(
    questions: list[EvaluationQuestion], gold: ComparisonGold, documents: list[ComparisonDocument]
) -> None:
    """Validate source meaning and bounds, including during independent bundle imports."""
    corpus = {doc.document_id: doc for doc in documents}
    labels = {row.question_id: row for row in gold.questions}
    official = {row.question_id: row for row in questions}
    if len(official) != len(questions) or set(labels) != set(official):
        raise ValueError("Question IDs must exactly match gold labels")
    for question in questions:
        label = labels[question.question_id]
        if question.question_type == "OUT_OF_SCOPE":
            if label.sources or any(
                (
                    question.expected_document_id,
                    question.expected_page_number,
                    question.expected_document_name,
                )
            ):
                raise ValueError("OUT_OF_SCOPE has no scored document/locator source")
            continue
        primary = question.expected_document_id, question.expected_page_number
        if primary not in {(s.document_id, s.page_number) for s in label.sources}:
            raise ValueError("Gold must preserve the official primary document/locator")
        for source in label.sources:
            document = corpus.get(source.document_id)
            if (
                document is None
                or source.location_type != document.location_type
                or source.page_number > document.locator_count
            ):
                raise ValueError(
                    "Gold lies outside frozen original document/PAGE or SEGMENT bounds"
                )


class ComparisonV2Bundle(StrictComparisonModel):
    """An integrity-checked portable observation bundle is still not human research approval."""

    schema_version: Literal["2"] = "2"
    manifest: ComparisonV2Manifest
    questions: list[EvaluationQuestion] = Field(min_length=1, max_length=2000)
    gold: ComparisonGold
    observations: list[ComparisonV2Observation] = Field(min_length=1, max_length=80000)
    summary: dict[str, Any]

    @model_validator(mode="after")
    def measured_consistency(self) -> Self:
        from app.evaluation.retrieval_comparison_v2_metrics import summarize_observations

        manifest = self.manifest
        if manifest.configuration_sha256 != canonical_hash(
            manifest.configuration.model_dump(mode="json")
        ):
            raise ValueError("Configuration fingerprint mismatch")
        if (
            self.gold.dataset_sha256 != manifest.dataset_sha256
            or self.gold.corpus_sha256 != manifest.corpus_sha256
        ):
            raise ValueError("Gold inputs do not match frozen corpus/dataset")
        if manifest.gold_sha256 != canonical_hash(self.gold.model_dump(mode="json")):
            raise ValueError("Gold fingerprint mismatch")
        questions = {q.question_id: q for q in self.questions}
        gold = {q.question_id: q for q in self.gold.questions}
        if len(questions) != len(self.questions) or set(questions) != set(gold):
            raise ValueError("Question IDs must exactly match gold labels")
        validate_gold_scope(self.questions, self.gold, manifest.documents)
        strategies = ["vector", "bm25", "hybrid"] + (
            ["hybrid_rerank"] if manifest.reranker_name else []
        )
        expected = {
            (q, method, repeat)
            for q in questions
            for method in strategies
            for repeat in range(manifest.configuration.repetitions)
        }
        actual = {(row.question_id, row.strategy, row.repeat_index) for row in self.observations}
        if len(actual) != len(self.observations) or actual != expected:
            raise ValueError(
                "Every method must measure the same questions and repetitions exactly once"
            )
        expected_order = []
        sequence = 0
        for question in self.questions:
            for repeat in range(manifest.configuration.repetitions):
                offset = sequence % len(strategies)
                sequence += 1
                expected_order.extend(
                    (question.question_id, method, repeat)
                    for method in strategies[offset:] + strategies[:offset]
                )
        if [
            (row.question_id, row.strategy, row.repeat_index) for row in self.observations
        ] != expected_order:
            raise ValueError("Counterbalanced rotated method order differs from manifest policy")
        for row in self.observations:
            if len(row.sources) > manifest.configuration.top_k:
                raise ValueError("Observation exceeds shared top_k")
            for source in row.sources:
                identity = ComparisonV2Identity.model_validate(
                    source.model_dump(exclude={"score", "rank", "score_kind"})
                )
                if manifest.chunk_identities.get(source.chunk_id) != identity:
                    raise ValueError("Retrieved source identity differs from frozen corpus")
                kind = {
                    "vector": "COSINE",
                    "bm25": "BM25",
                    "hybrid": "RRF",
                    "hybrid_rerank": "RERANKER",
                }[row.strategy]
                if source.score_kind != kind:
                    raise ValueError("Score semantics differ from retrieval method")
                if kind == "COSINE" and (
                    not -1 <= source.score <= 1
                    or (
                        manifest.configuration.vector_score_threshold is not None
                        and source.score < manifest.configuration.vector_score_threshold
                    )
                ):
                    raise ValueError("Invalid cosine result or threshold")
                if kind in {"BM25", "RRF"} and source.score <= 0:
                    raise ValueError("BM25/RRF require positive actual scores")
        computed = summarize_observations(
            self.observations, self.questions, self.gold, manifest.configuration
        )
        if canonical_hash(computed) != canonical_hash(self.summary):
            raise ValueError("Summary does not match measured observations")
        return self


@dataclass(frozen=True)
class ComparisonV2Result:
    """Reusable service result; HTTP callers never need a CLI subprocess."""

    output_directory: Path
    bundle_path: Path
    summary_path: Path
    results_path: Path
    report_path: Path
    corpus_path: Path
    config_path: Path
    bundle: ComparisonV2Bundle

    @property
    def summary(self) -> dict[str, Any]:
        return self.bundle.summary
