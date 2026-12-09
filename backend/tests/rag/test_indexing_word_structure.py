"""Indexing exposes versioned Word evidence only after a successful write."""

from pathlib import Path

import pytest

from app.core.config import Settings
from app.core.exceptions import DocumentIndexingError, VectorStoreError
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.text_cleaner import TextCleaner
from app.rag.word_document_loader import WordDocumentLoader
from tests.business.test_document_processing import MemoryStore
from tests.rag.test_word_document_loader import write_docx


class LocalEmbeddings(EmbeddingProvider):
    """Exercise the real indexing pipeline without loading a model or network."""

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [[1.0, 0.0] for _ in texts]

    def embed_query(self, text: str) -> list[float]:
        return [1.0, 0.0]

    def get_dimension(self) -> int:
        return 2


def service(word_loader, store=None):
    return DocumentIndexingService(
        PDFDocumentLoader(),
        TextCleaner(),
        DocumentChunker(),
        LocalEmbeddings(),
        store or MemoryStore(),
        word_document_loader=word_loader,
    )


def test_indexing_calls_structured_word_loader_once_and_keeps_safe_copies(tmp_path: Path):
    source = write_docx(
        tmp_path / "source.docx",
        """
      <w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>Heading</w:t></w:r></w:p>
      <w:p><w:r><w:t xml:space="preserve">  Native   source text. </w:t></w:r></w:p>
    """,
    )
    reader = WordDocumentLoader(Settings(_env_file=None, ocr_enabled=False))

    class SinglePass:
        calls = 0

        def load(self, *_):
            pytest.fail("Structured Word indexing must not extract or OCR twice")

        def load_with_structure(self, *args):
            self.calls += 1
            return reader.load_with_structure(*args)

    loader = SinglePass()
    store = MemoryStore()
    indexer = service(loader, store)
    assert indexer.word_structure is None
    result = indexer.index_document(str(source), "structured")
    assert loader.calls == 1
    assert result.chunk_count == 2
    structure = indexer.word_structure
    assert structure.document_id == "structured"
    assert structure.segments[1].heading_path == ["Heading"]
    assert indexer.word_source_pages[1].text == "  Native   source text. "
    assert store.rows["structured"][1].text == "Native source text."
    structure.segments[1].heading_path.append("Untrusted mutation")
    structure.tables.clear()
    assert indexer.word_structure.segments[1].heading_path == ["Heading"]


def test_load_only_injected_word_loader_keeps_existing_interface(tmp_path: Path):
    source = write_docx(
        tmp_path / "legacy-interface.docx", "<w:p><w:r><w:t>Original.</w:t></w:r></w:p>"
    )

    class LoadOnly:
        def load(self, *args):
            return WordDocumentLoader(Settings(_env_file=None, ocr_enabled=False)).load(*args)

    indexer = service(LoadOnly())
    assert indexer.index_document(str(source), "load-only").chunk_count == 1
    assert indexer.word_structure is None
    assert indexer.word_source_pages[0].text == "Original."


def test_failed_store_cannot_publish_structure_or_retain_previous_capture(tmp_path: Path):
    source = write_docx(tmp_path / "source.docx", "<w:p><w:r><w:t>Original.</w:t></w:r></w:p>")

    class FailingStore(MemoryStore):
        fail = False

        def add_chunks(self, *args):
            if self.fail:
                raise VectorStoreError("Synthetic failure")
            super().add_chunks(*args)

    store = FailingStore()
    indexer = service(WordDocumentLoader(Settings(_env_file=None, ocr_enabled=False)), store)
    indexer.index_document(str(source), "first")
    assert indexer.word_structure is not None
    store.fail = True
    with pytest.raises(VectorStoreError):
        indexer.index_document(str(source), "second")
    assert indexer.word_structure is None
    assert indexer.word_source_pages is None


@pytest.mark.parametrize(
    "changed", ["identity", "segment_hash", "segment_number", "offset", "anchor"]
)
def test_inconsistent_structure_is_rejected_before_indexed_writes(tmp_path: Path, changed: str):
    source = write_docx(tmp_path / "source.docx", "<w:p><w:r><w:t>Original.</w:t></w:r></w:p>")
    reader = WordDocumentLoader(Settings(_env_file=None, ocr_enabled=False))

    class Inconsistent:
        def load_with_structure(self, *args):
            pages, structure = reader.load_with_structure(*args)
            if changed == "identity":
                structure.document_id = "other-document"
            elif changed == "segment_hash":
                structure.segments[0].content_hash = "0" * 64
            elif changed == "segment_number":
                structure.segments[0].segment_number = 2
            elif changed == "offset":
                structure.segments[0].source_start = 1
            else:
                structure.segments[0].anchor = "javascript:untrusted"
            return pages, structure

    store = MemoryStore()
    indexer = service(Inconsistent(), store)
    with pytest.raises(DocumentIndexingError):
        indexer.index_document(str(source), "expected")
    assert store.rows == {}
    assert indexer.word_structure is None
