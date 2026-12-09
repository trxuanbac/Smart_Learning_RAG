"""Unit and component tests for Heading-aware Chunking and Second-stage Reranking."""

from __future__ import annotations

import hashlib
from pathlib import Path
from unittest.mock import MagicMock, create_autospec, patch

import pytest

from app.core.config import Settings
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.heading_context import enrich_pages_with_headings, extract_heading_prefix
from app.rag.indexing_service import DocumentIndexingService
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.reranker import CrossEncoderReranker, HybridAcademicReranker, create_reranker
from app.rag.retriever import Retriever
from app.rag.schemas import DocumentPage, RetrievedChunk
from app.rag.service import RAGService
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.base import VectorStore
from app.rag.word_document_loader import WordDocumentLoader
from app.rag.word_structure_schemas import WordSegmentMetadata, WordStructureSidecar


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def test_enrich_pages_inherits_chapter_and_section_across_pdf_pages() -> None:
    pages = [
        DocumentPage(
            document_id="doc-1",
            document_name="csdl.pdf",
            page_number=1,
            text=(
                "Chương 2: Cơ sở dữ liệu quan hệ\n"
                "2.1. Ràng buộc khóa ngoại\n"
                "1. Ràng buộc toàn vẹn tham chiếu phải luôn thỏa mãn."
            ),
        ),
        DocumentPage(
            document_id="doc-1",
            document_name="csdl.pdf",
            page_number=2,
            text="Khi xóa bản ghi cha, tùy chọn ON DELETE CASCADE sẽ xóa bản ghi phụ thuộc.",
        ),
        DocumentPage(
            document_id="doc-1",
            document_name="csdl.pdf",
            page_number=3,
            text="2.2. Dạng chuẩn Boyce-Codd (BCNF)\nMọi định thức đều là siêu khóa.",
        ),
    ]

    enriched = enrich_pages_with_headings(pages, chunk_size=500)
    assert extract_heading_prefix(enriched[0].text) is None
    assert extract_heading_prefix(enriched[1].text) == (
        "Chương 2: Cơ sở dữ liệu quan hệ > 2.1. Ràng buộc khóa ngoại"
    )
    # Numbered sentence ending with '.' on page 1 must NOT overwrite section 2.1!
    assert "Ràng buộc toàn vẹn" not in (extract_heading_prefix(enriched[1].text) or "")
    # Page 3 starts with section 2.2, so it attaches parent chapter 2 without duplicating 2.2.
    assert extract_heading_prefix(enriched[2].text) == "Chương 2: Cơ sở dữ liệu quan hệ"
    # Original input pages remain untouched.
    assert extract_heading_prefix(pages[1].text) is None


def test_enrich_pages_skips_micro_chunk_sizes() -> None:
    pages = [
        DocumentPage(document_id="d", document_name="a.pdf", page_number=1, text="Chương 1: Mở đầu"),
        DocumentPage(document_id="d", document_name="a.pdf", page_number=2, text="Nội dung tiếp theo."),
    ]
    enriched = enrich_pages_with_headings(pages, chunk_size=32)
    assert [p.text for p in enriched] == [p.text for p in pages]


def test_enrich_pages_uses_word_structure_headings_without_mutating_snapshot() -> None:
    raw_pages = [
        DocumentPage(document_id="w1", document_name="bai.docx", page_number=1, text="Chương 3: Mạng nơ-ron"),
        DocumentPage(document_id="w1", document_name="bai.docx", page_number=2, text="3.1 Lan truyền ngược"),
        DocumentPage(
            document_id="w1",
            document_name="bai.docx",
            page_number=3,
            text="Đạo hàm riêng được tính theo quy tắc dây chuyền.",
        ),
    ]
    joined = "\n".join(p.text for p in raw_pages)
    offsets: list[tuple[int, int]] = []
    cursor = 0
    for page in raw_pages:
        offsets.append((cursor, cursor + len(page.text)))
        cursor += len(page.text) + 1
    assert len(joined) == cursor - 1

    sidecar = WordStructureSidecar(
        document_id="w1",
        document_name="bai.docx",
        source_sha256=_sha256("word-bytes"),
        structure_kind="DOCX_XML",
        segments=[
            WordSegmentMetadata(
                document_id="w1",
                segment_number=1,
                anchor="word/document.xml#body/p[1]",
                part_name="word/document.xml",
                paragraph_index=0,
                heading_level=1,
                section_title="Chương 3: Mạng nơ-ron",
                heading_path=["Chương 3: Mạng nơ-ron"],
                source_start=offsets[0][0],
                source_end=offsets[0][1],
                content_hash=_sha256(raw_pages[0].text),
            ),
            WordSegmentMetadata(
                document_id="w1",
                segment_number=2,
                anchor="word/document.xml#body/p[2]",
                part_name="word/document.xml",
                paragraph_index=1,
                heading_level=2,
                section_title="3.1 Lan truyền ngược",
                heading_path=["Chương 3: Mạng nơ-ron", "3.1 Lan truyền ngược"],
                source_start=offsets[1][0],
                source_end=offsets[1][1],
                content_hash=_sha256(raw_pages[1].text),
            ),
            WordSegmentMetadata(
                document_id="w1",
                segment_number=3,
                anchor="word/document.xml#body/p[3]",
                part_name="word/document.xml",
                paragraph_index=2,
                heading_level=None,
                section_title="3.1 Lan truyền ngược",
                heading_path=["Chương 3: Mạng nơ-ron", "3.1 Lan truyền ngược"],
                source_start=offsets[2][0],
                source_end=offsets[2][1],
                content_hash=_sha256(raw_pages[2].text),
            ),
        ],
    )

    word_loader = MagicMock(spec=WordDocumentLoader)
    word_loader.load_with_structure.return_value = (raw_pages, sidecar)
    embedder = create_autospec(EmbeddingProvider, instance=True)
    embedder.get_dimension.return_value = 3
    embedder.embed_documents.side_effect = lambda texts: [[0.1, 0.2, 0.3] for _ in texts]
    store = create_autospec(VectorStore, instance=True)

    indexer = DocumentIndexingService(
        PDFDocumentLoader(),
        TextCleaner(),
        DocumentChunker(),
        embedder,
        store,
        word_document_loader=word_loader,
        heading_context_enabled=True,
    )
    result = indexer.index_document("/tmp/bai.docx", "w1", chunk_size=500, chunk_overlap=80)
    assert result.page_count == 3
    stored_chunks = store.add_chunks.call_args.args[0]
    assert extract_heading_prefix(stored_chunks[2].text) == (
        "Chương 3: Mạng nơ-ron > 3.1 Lan truyền ngược"
    )
    # Frozen Word source snapshot must remain identical to raw loader output!
    assert [p.text for p in (indexer.word_source_pages or [])] == [p.text for p in raw_pages]


def test_hybrid_academic_reranker_promotes_specific_evidence_and_preserves_cosine() -> None:
    candidates = [
        RetrievedChunk(
            chunk_id="generic",
            document_id="d1",
            document_name="csdl.pdf",
            page_number=2,
            chunk_index=0,
            text="Cơ sở dữ liệu quan hệ giúp lưu trữ dữ liệu có cấu trúc trong hệ thống thông tin.",
            score=0.79,
            rank=1,
        ),
        RetrievedChunk(
            chunk_id="exact-bcnf",
            document_id="d1",
            document_name="csdl.pdf",
            page_number=14,
            chunk_index=9,
            text=(
                "[Đề mục: Chương 3: Chuẩn hóa dữ liệu > 3.3 Dạng chuẩn BCNF]\n"
                "Một lược đồ quan hệ đạt dạng chuẩn BCNF khi mọi phụ thuộc hàm không tầm thường "
                "X -> Y đều có X là siêu khóa."
            ),
            score=0.72,
            rank=2,
        ),
    ]
    reranker = HybridAcademicReranker(preserve_cosine_score=True)
    reranked = reranker.rerank("Khi nào lược đồ đạt dạng chuẩn BCNF?", candidates, top_n=2)
    assert [c.chunk_id for c in reranked] == ["exact-bcnf", "generic"]
    assert [c.rank for c in reranked] == [1, 2]
    # Original cosine similarity must be preserved when preserve_cosine_score=True
    assert reranked[0].score == pytest.approx(0.72)
    assert reranked[1].score == pytest.approx(0.79)

    calibrated = HybridAcademicReranker(preserve_cosine_score=False).rerank(
        "Khi nào lược đồ đạt dạng chuẩn BCNF?", candidates, top_n=1
    )
    assert len(calibrated) == 1
    assert calibrated[0].chunk_id == "exact-bcnf"
    assert 0.0 < calibrated[0].score <= 1.0


def test_cross_encoder_reranker_uses_lazy_model_and_reorders_chunks(tmp_path: Path) -> None:
    chunks = [
        RetrievedChunk(
            chunk_id="c1",
            document_id="d1",
            document_name="ai.pdf",
            page_number=1,
            chunk_index=0,
            text="Đoạn nhiễu chung chung.",
            score=0.81,
            rank=1,
        ),
        RetrievedChunk(
            chunk_id="c2",
            document_id="d1",
            document_name="ai.pdf",
            page_number=5,
            chunk_index=4,
            text="Thuật toán A* sử dụng hàm đánh giá f(n) = g(n) + h(n).",
            score=0.70,
            rank=2,
        ),
    ]
    fake_ce = MagicMock()
    fake_ce.predict.return_value = [-2.4, 3.1]

    with patch("sentence_transformers.CrossEncoder", return_value=fake_ce) as mocked_cls:
        reranker = CrossEncoderReranker(
            "cross-encoder/ms-marco-MiniLM-L-6-v2",
            cache_dir=tmp_path,
            preserve_cosine_score=True,
        )
        mocked_cls.assert_not_called()
        out = reranker.rerank("Công thức hàm đánh giá của thuật toán A* là gì?", chunks)
        mocked_cls.assert_called_once()
        assert [c.chunk_id for c in out] == ["c2", "c1"]
        assert [c.rank for c in out] == [1, 2]
        assert out[0].score == pytest.approx(0.70)


def test_rag_service_applies_enabled_reranker_before_context_selection() -> None:
    retriever = create_autospec(Retriever, instance=True)
    llm = create_autospec(LLMProvider, instance=True)
    llm.generate.return_value = "Dạng chuẩn BCNF yêu cầu vế trái là siêu khóa (csdl.pdf, p. 14)."

    retriever.retrieve.return_value = [
        RetrievedChunk(
            chunk_id="distractor-1",
            document_id="d1",
            document_name="csdl.pdf",
            page_number=1,
            chunk_index=0,
            text="Giới thiệu tổng quan về môn học cơ sở dữ liệu.",
            score=0.82,
            rank=1,
        ),
        RetrievedChunk(
            chunk_id="distractor-2",
            document_id="d1",
            document_name="csdl.pdf",
            page_number=2,
            chunk_index=1,
            text="Lịch sử phát triển các hệ quản trị dữ liệu.",
            score=0.80,
            rank=2,
        ),
        RetrievedChunk(
            chunk_id="target-bcnf",
            document_id="d1",
            document_name="csdl.pdf",
            page_number=14,
            chunk_index=12,
            text="[Đề mục: Chương 3 > 3.3 BCNF]\nĐịnh nghĩa BCNF: mọi phụ thuộc hàm X -> Y có X là siêu khóa.",
            score=0.71,
            rank=3,
        ),
    ]
    settings = Settings(_env_file=None, rag_reranker_enabled=True)
    assert isinstance(create_reranker(settings), HybridAcademicReranker)

    service = RAGService(retriever, llm, RAGPromptBuilder(), settings=settings)
    answer = service.ask("Định nghĩa BCNF có X là siêu khóa là gì?", top_k=1, document_ids=["d1"])
    assert [s.chunk_id for s in answer.sources] == ["target-bcnf"]
    assert answer.sources[0].rank == 1
