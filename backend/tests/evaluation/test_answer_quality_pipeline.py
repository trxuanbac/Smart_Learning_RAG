"""Answer policies through real offline PDF extraction, embeddings and Chroma."""

import json
from math import sqrt
from pathlib import Path

import pymupdf
import pytest

from app.core.config import Settings
from app.evaluation.experiment_runner import ExperimentConfig
from app.evaluation.generation_evaluator import evaluate_answers
from app.evaluation.performance import _MeasuredLLMProvider
from app.evaluation.schemas import EvaluationQuestion
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER, RAGPromptBuilder
from app.rag.retriever import Retriever
from app.rag.service import RAGService
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.chroma import ChromaVectorStore


SUMMARY_QUESTION = "Tóm tắt nội dung chính của tài liệu."
DOCUMENT_A = "2054beb2-62be-42e0-9e4b-ae10c0561453"
DOCUMENT_B = "39b7375e-3487-4107-bb6a-1cdc821f1980"
PAGES_A = (
    "Artificial intelligence algorithms introduce the FIRST_ALPHA learning topic.",
    "Machine learning data: Dung preserves the MIDDLE_ALPHA validation finding.",
    "Neural networks conclude with the LAST_ALPHA experiment limitation.",
)
PAGES_B = (
    "Artificial intelligence introduces the FIRST_BETA independent course topic.",
    "Machine learning algorithms describe the MIDDLE_BETA evaluation procedure.",
    "Neural networks data explain the LAST_BETA practical conclusion.",
)


@pytest.fixture(scope="module")
def answer_quality_model(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """A local model that embeds Vietnamese summary queries without downloads."""
    from sentence_transformers import SentenceTransformer

    try:
        from sentence_transformers.sentence_transformer.modules import BoW
    except ImportError:
        from sentence_transformers.models import BoW

    directory = tmp_path_factory.mktemp("answer-quality-model")
    SentenceTransformer(
        modules=[
            BoW(
                vocab=[
                    "tóm",
                    "tắt",
                    "nội",
                    "dung",
                    "chính",
                    "của",
                    "tài",
                    "liệu",
                    "artificial",
                    "intelligence",
                    "algorithms",
                    "machine",
                    "learning",
                    "data",
                    "neural",
                    "networks",
                    "mathematics",
                    "science",
                ]
            )
        ]
    ).save(str(directory))
    return directory


def make_pdf(path: Path, pages: tuple[str, ...]) -> None:
    with pymupdf.open() as pdf:
        for text in pages:
            page = pdf.new_page()
            page.insert_textbox((72, 72, 520, 720), text)
        pdf.save(path)


class CitingProvider(LLMProvider):
    """Replace only external generation; preserve every supplied citation ID."""

    def __init__(self) -> None:
        self.prompts: list[tuple[str, str]] = []

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.prompts.append((system_prompt, user_prompt))
        context = json.loads(user_prompt)["CONTEXT"]
        return "# Tóm tắt\n\n" + "\n".join(
            f"- Nội dung trang {chunk['page_number']} [Nguồn](source:{chunk['chunk_id']})."
            for chunk in context
        )


@pytest.fixture
def indexed_pipeline(tmp_path: Path, answer_quality_model: Path):
    settings = Settings(
        _env_file=None,
        app_env="test",
        embedding_model_name=str(answer_quality_model),
        chroma_persist_directory=tmp_path / "index",
        rag_top_k=1,
        rag_score_threshold=0.99,
    )
    embedding = SentenceTransformerEmbeddingProvider(settings)
    store = ChromaVectorStore(settings)
    indexer = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), embedding, store
    )
    for document_id, name, pages in (
        (DOCUMENT_A, "Alpha lecture.pdf", PAGES_A),
        (DOCUMENT_B, "Beta lecture.pdf", PAGES_B),
    ):
        path = tmp_path / name
        make_pdf(path, pages)
        result = indexer.index_pdf(str(path), document_id)
        assert result.chunk_count == 3
    return settings, Retriever(embedding, store)


@pytest.mark.integration
def test_full_summary_keeps_first_middle_last_pages_and_real_sources(indexed_pipeline):
    """A normal top-k/threshold route would discard all six low-score pages."""
    settings, retriever = indexed_pipeline
    provider = CitingProvider()
    measured = _MeasuredLLMProvider(provider)
    service = RAGService(retriever, measured, RAGPromptBuilder(), settings=settings)

    answer = service.ask(
        SUMMARY_QUESTION,
        top_k=1,
        document_ids=[DOCUMENT_A, DOCUMENT_B],
        score_threshold=0.99,
    )

    assert len(provider.prompts) == 1
    assert measured.latency_ms is not None and measured.latency_ms >= 0
    context = json.loads(provider.prompts[0][1])["CONTEXT"]
    assert [(chunk["document_id"], chunk["page_number"]) for chunk in context] == [
        (DOCUMENT_A, 1),
        (DOCUMENT_A, 2),
        (DOCUMENT_A, 3),
        (DOCUMENT_B, 1),
        (DOCUMENT_B, 2),
        (DOCUMENT_B, 3),
    ]
    assert [chunk["text"] for chunk in context] == [*PAGES_A, *PAGES_B]
    assert {source.chunk_id for source in answer.sources} == {
        chunk["chunk_id"] for chunk in context
    }
    assert len(answer.sources) == 6
    for source in answer.sources:
        assert source.text in (*PAGES_A, *PAGES_B)
        # Only Alpha page 2 shares 'dung': 1 / sqrt(8 query * 4 page tokens).
        expected_score = (
            1 / sqrt(32) if (source.document_id, source.page_number) == (DOCUMENT_A, 2) else 0.0
        )
        assert source.score == pytest.approx(expected_score, abs=1e-6)
        assert f"(source:{source.chunk_id})" in answer.answer


@pytest.mark.integration
def test_normal_question_keeps_similarity_threshold_and_skips_generation(indexed_pipeline):
    settings, retriever = indexed_pipeline
    provider = CitingProvider()
    service = RAGService(retriever, provider, RAGPromptBuilder(), settings=settings)

    answer = service.ask(
        "Mathematics science?",
        top_k=1,
        document_ids=[DOCUMENT_A],
        score_threshold=0.99,
    )

    assert answer.answer == INSUFFICIENT_CONTEXT_ANSWER
    assert answer.sources == []
    assert provider.prompts == []


@pytest.mark.integration
def test_research_generation_measures_one_summary_call_without_reference_leakage(
    indexed_pipeline, tmp_path: Path
):
    settings, retriever = indexed_pipeline
    provider = CitingProvider()
    gold_reference = "GOLD_REFERENCE_MUST_NEVER_ENTER_GENERATION_76145"
    question = EvaluationQuestion(
        question_id="summary",
        question=SUMMARY_QUESTION,
        reference_answer=gold_reference,
        expected_document_id=DOCUMENT_A,
        expected_document_name="Alpha lecture.pdf",
        expected_page_number=2,
        question_type="SYNTHESIS",
    )
    output = tmp_path / "answers"

    rows = evaluate_answers(
        [question],
        retriever,
        provider,
        settings,
        ExperimentConfig(
            experiment_id="summary-fixture", chunk_size=500, chunk_overlap=100, top_k=1
        ),
        output,
        {"fixture": "offline-answer-policy"},
    )

    assert len(provider.prompts) == 1
    assert all(gold_reference not in prompt for prompt in provider.prompts[0])
    row = rows[0]
    sources = json.loads(row["sources"])
    assert {(source["document_id"], source["page_number"]) for source in sources} == {
        (DOCUMENT_A, 1),
        (DOCUMENT_A, 2),
        (DOCUMENT_A, 3),
        (DOCUMENT_B, 1),
        (DOCUMENT_B, 2),
        (DOCUMENT_B, 3),
    }
    assert row["reference_answer"] == gold_reference
    assert row["llm_latency_ms"] is not None and row["llm_latency_ms"] >= 0
    assert row["retrieval_latency_ms"] is not None and row["retrieval_latency_ms"] >= 0
    for source in sources:
        expected_score = (
            1 / sqrt(32)
            if (source["document_id"], source["page_number"]) == (DOCUMENT_A, 2)
            else 0.0
        )
        assert source["score"] == pytest.approx(expected_score, abs=1e-6)
    audit = json.loads((output / "generation_audit.json").read_text())
    assert len(audit["runs"][0]["filtered_retrieval_sources"]) == 6
    assert gold_reference not in json.dumps(audit)
    summary = json.loads((output / "generation_summary.json").read_text())
    assert summary["performance"]["llm_latency_ms"]["count"] == 1
