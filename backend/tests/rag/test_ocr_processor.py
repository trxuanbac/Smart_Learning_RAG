"""Exercise selective OCR on synthetic PDFs, never on research artifacts."""

from pathlib import Path

import pymupdf
import pytest

from app.core.config import Settings
from app.core.exceptions import DocumentIndexingError, DocumentLoadError, PDFReadError
from app.rag.chunker import DocumentChunker
from app.rag.document_loader import PDFDocumentLoader
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.indexing_service import DocumentIndexingService
from app.rag.schemas import DocumentPage
from app.rag.text_cleaner import TextCleaner
from app.rag.vectorstores.chroma import ChromaVectorStore

BACKEND_DIR = Path(__file__).resolve().parents[2]


def processor(**options: object):
    """Import lazily so missing implementation is reported by each test."""
    from app.rag.ocr_processor import PDFOCRProcessor

    return PDFOCRProcessor(**options)


@pytest.fixture
def tessdata() -> Path:
    directory = BACKEND_DIR / "data/ocr"
    if not all((directory / f"{language}.traineddata").is_file() for language in ("vie", "eng")):
        pytest.skip("Real OCR requires local official vie+eng Tesseract trained data")
    return directory


def add_image_text(page: pymupdf.Page, text: str) -> None:
    """Rasterize a synthetic sentence so the target PDF has no embedded text."""
    with pymupdf.open() as source:
        source_page = source.new_page(width=600, height=180)
        source_page.insert_htmlbox(
            pymupdf.Rect(20, 20, 580, 160), f"<p>{text}</p>",
            css="* {font-family: sans-serif; font-size: 24pt;}",
        )
        page.insert_image(
            pymupdf.Rect(0, 100, 600, 280), pixmap=source_page.get_pixmap(dpi=200),
        )


def make_pdf(path: Path, *, native: str | None = None, image: str | None = None) -> Path:
    with pymupdf.open() as document:
        page = document.new_page(width=600, height=300)
        if native:
            page.insert_htmlbox(
                pymupdf.Rect(20, 10, 580, 70), f"<p>{native}</p>",
                css="* {font-family: sans-serif; font-size: 18pt;}",
            )
        if image:
            add_image_text(page, image)
        document.save(path)
    return path


def test_recovers_scan_and_keeps_original_page_numbers(tmp_path: Path, tessdata: Path) -> None:
    path = tmp_path / "synthetic.pdf"
    with pymupdf.open() as document:
        document.new_page(width=600, height=300).insert_text((30, 40), "Native introduction.")
        document.new_page(width=600, height=300)
        add_image_text(document.new_page(width=600, height=300), "Trí tuệ nhân tạo giúp học tập.")
        document.save(path)
    original = PDFDocumentLoader().load(str(path), "synthetic-doc")
    result = processor(tessdata_directory=tessdata).process(str(path), original)
    assert [page.page_number for page in result] == [1, 3]
    assert result[0] == original[0]
    assert result[1].document_id == "synthetic-doc"
    assert result[1].document_name == "synthetic.pdf"
    assert "Trí" in result[1].text and "học tập" in result[1].text
    assert len(original) == 1


def test_recovers_image_only_document_with_explicit_id(tmp_path: Path, tessdata: Path) -> None:
    path = make_pdf(tmp_path / "scan.pdf", image="Tiếng Việt có dấu.")
    pages = PDFDocumentLoader().load(str(path), "scan-document")
    assert pages == []
    recovered = processor(tessdata_directory=tessdata).process(
        str(path), pages, document_id="scan-document",
    )
    assert len(recovered) == 1
    assert recovered[0].document_id == "scan-document"
    assert recovered[0].document_name == "scan.pdf"
    assert recovered[0].page_number == 1
    assert "Tiếng Việt có dấu." in recovered[0].text


def test_keeps_native_unicode_verbatim_and_appends_mixed_page_image_text(
    tmp_path: Path, tessdata: Path,
) -> None:
    path = make_pdf(
        tmp_path / "mixed.pdf", native="Tiếng Việt có dấu.", image="Additional image evidence.",
    )
    original = PDFDocumentLoader().load(str(path), "mixed")
    ocr = processor(tessdata_directory=tessdata)
    result = ocr.process(str(path), original)
    assert result[0].text.startswith(original[0].text)
    assert result[0].text.count("Tiếng Việt có dấu.") == 1
    assert "Additional image evidence." in result[0].text
    assert result == ocr.process(str(path), original)


def test_does_not_duplicate_native_paragraph_rasterized_in_image(tmp_path: Path, tessdata: Path) -> None:
    path = make_pdf(
        tmp_path / "duplicate.pdf", native="Shared native paragraph.",
        image="Shared native paragraph.<br>Additional image evidence.",
    )
    original = PDFDocumentLoader().load(str(path), "duplicate")
    result = processor(tessdata_directory=tessdata).process(str(path), original)
    assert result[0].text.startswith(original[0].text)
    assert result[0].text.count("Shared native paragraph.") == 1
    assert "Additional image evidence." in result[0].text


def test_short_image_term_is_not_dropped_as_substring_of_native_word(
    tmp_path: Path, tessdata: Path,
) -> None:
    path = make_pdf(tmp_path / "short-term.pdf", native="Paragraph native material.", image="RAG")
    original = PDFDocumentLoader().load(str(path), "short-term")
    result = processor(tessdata_directory=tessdata).process(str(path), original)
    assert "\nRAG\n" in result[0].text


@pytest.mark.parametrize(("native", "image"), [
    ("Condition x > 0.", "Condition x < 0."),
    ("Learn C programming.", "Learn C++ programming."),
    ("INPUT", "IN PUT"),
])
def test_ocr_merge_retains_meaningful_punctuation_and_word_boundaries(
    tmp_path: Path, tessdata: Path, native: str, image: str,
) -> None:
    path = make_pdf(tmp_path / "distinct-evidence.pdf", native=native, image=image)
    original = PDFDocumentLoader().load(str(path), "distinct-evidence")
    with pymupdf.open(path) as document:
        recognized = document[0].get_textpage_ocr(
            language="vie+eng", dpi=200, full=False, tessdata=str(tessdata),
        ).extractText()
    assert image in recognized, "Synthetic fixture must be recognized before testing the merge"
    result = processor(tessdata_directory=tessdata).process(str(path), original)
    assert result[0].text.startswith(original[0].text)
    assert image in result[0].text


def test_ocr_dedup_normalizes_case_and_whitespace_without_changing_native_text(
    tmp_path: Path, tessdata: Path,
) -> None:
    path = make_pdf(
        tmp_path / "duplicate-whitespace.pdf", native="SHARED NATIVE PARAGRAPH.",
        image="Shared native paragraph.",
    )
    pages = PDFDocumentLoader().load(str(path), "duplicate-whitespace")
    pages[0].text = "SHARED  NATIVE\nPARAGRAPH.\n"
    result = processor(tessdata_directory=tessdata).process(str(path), pages)
    assert result[0].text == "SHARED  NATIVE\nPARAGRAPH.\n"


def test_native_pages_need_no_ocr_resources_and_keep_original_metadata(tmp_path: Path) -> None:
    path = make_pdf(tmp_path / "native.pdf", native="Native PDF text.")
    pages = PDFDocumentLoader().load(str(path), "existing-id")
    pages[0].document_name = "original_name.pdf"
    result = processor(tessdata_directory=tmp_path / "absent").process(str(path), pages)
    assert result == pages


def test_blank_pages_without_images_are_skipped_in_partly_native_document(tmp_path: Path) -> None:
    path = tmp_path / "partly-blank.pdf"
    with pymupdf.open() as document:
        document.new_page()
        document.new_page().insert_text((30, 40), "Native content.")
        document.save(path)
    pages = PDFDocumentLoader().load(str(path), "partly-native")
    assert processor(tessdata_directory=tmp_path / "absent").process(str(path), pages) == pages


def test_all_blank_pages_use_full_page_fallback(tmp_path: Path, tessdata: Path) -> None:
    path = make_pdf(tmp_path / "blank.pdf")
    assert processor(tessdata_directory=tessdata).process(str(path), [], document_id="blank") == []


def test_empty_pages_require_document_identity(tmp_path: Path) -> None:
    path = make_pdf(tmp_path / "scan.pdf", image="Image content.")
    with pytest.raises(ValueError, match="document_id"):
        processor().process(str(path), [])


def test_missing_trained_language_reports_actionable_error(tmp_path: Path) -> None:
    path = make_pdf(tmp_path / "scan.pdf", image="Image content.")
    directory = tmp_path / "tessdata"
    directory.mkdir()
    (directory / "eng.traineddata").write_bytes(b"not used because vie is missing")
    with pytest.raises(DocumentIndexingError, match=r"vie\.traineddata"):
        processor(tessdata_directory=directory).process(str(path), [], document_id="doc")


def test_corrupt_trained_data_raises_instead_of_claiming_empty_ocr(tmp_path: Path) -> None:
    path = make_pdf(tmp_path / "scan.pdf", image="Image content.")
    directory = tmp_path / "tessdata"
    directory.mkdir()
    (directory / "eng.traineddata").write_bytes(b"corrupt model")
    with pytest.raises(DocumentIndexingError, match="OCR failed.*page 1"):
        processor(languages="eng", tessdata_directory=directory).process(
            str(path), [], document_id="doc",
        )


def test_page_limit_fails_without_partial_processing(tmp_path: Path) -> None:
    path = tmp_path / "many.pdf"
    with pymupdf.open() as document:
        for _ in range(2):
            document.new_page()
        document.save(path)
    with pytest.raises(DocumentIndexingError, match="page limit"):
        processor(max_pages=1).process(str(path), [], document_id="doc")


def test_oversized_raster_is_rejected_before_loading_ocr_resources(tmp_path: Path) -> None:
    path = tmp_path / "oversized.pdf"
    with pymupdf.open() as document:
        document.new_page(width=14400, height=14400)
        document.save(path)
    with pytest.raises(DocumentIndexingError, match="pixel limit"):
        processor(tessdata_directory=tmp_path / "absent").process(str(path), [], document_id="doc")


def test_oversized_embedded_image_is_rejected_before_rasterization(tmp_path: Path) -> None:
    path = tmp_path / "oversized-image.pdf"
    with pymupdf.open() as document:
        page = document.new_page()
        pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 8, 8), False)
        pixmap.clear_with(255)
        xref = page.insert_image(pymupdf.Rect(20, 20, 100, 100), pixmap=pixmap)
        # Deliberately inconsistent metadata exercises the decoder guard without
        # allocating a giant image or rendering the malformed image in the test.
        document.xref_set_key(xref, "Width", "100000")
        document.xref_set_key(xref, "Height", "100000")
        document.save(path)
    with pytest.raises(DocumentIndexingError, match="image pixel limit"):
        processor(tessdata_directory=tmp_path / "absent").process(str(path), [], document_id="doc")


@pytest.mark.parametrize("options", [
    {"languages": ""}, {"languages": "../eng"}, {"languages": "eng++vie"},
    {"dpi": 0}, {"dpi": 601}, {"dpi": True}, {"max_pages": 0}, {"max_pages": True},
])
def test_invalid_ocr_settings_are_rejected(options: dict[str, object]) -> None:
    with pytest.raises(ValueError):
        processor(**options)


def test_page_metadata_must_belong_to_one_source_document(tmp_path: Path) -> None:
    path = make_pdf(tmp_path / "native.pdf", native="Native text.")
    page = DocumentPage(document_id="original", document_name=path.name, page_number=1, text="Text")
    with pytest.raises(ValueError, match="document_id"):
        processor().process(str(path), [page], document_id="different")
    with pytest.raises(ValueError, match="page number"):
        processor().process(str(path), [page.model_copy(update={"page_number": 2})])
    with pytest.raises(ValueError, match="duplicate"):
        processor().process(str(path), [page, page])


def test_missing_pdf_raises_document_load_error(tmp_path: Path) -> None:
    with pytest.raises(DocumentLoadError, match="does not exist"):
        processor().process(str(tmp_path / "missing.pdf"), [], document_id="doc")


def test_corrupt_pdf_raises_pdf_read_error(tmp_path: Path) -> None:
    path = tmp_path / "corrupt.pdf"
    path.write_bytes(b"not a PDF")
    with pytest.raises(PDFReadError, match="Unable to read PDF"):
        processor().process(str(path), [], document_id="doc")


def test_ocr_failure_closes_pdf_and_preserves_supplied_pages(
    tmp_path: Path, tessdata: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = make_pdf(tmp_path / "mixed.pdf", native="Native text.", image="Image evidence.")
    pages = PDFDocumentLoader().load(str(path), "doc")
    original_text = pages[0].text
    opened: list[pymupdf.Document] = []

    def fail_ocr(page: pymupdf.Page, **kwargs: object) -> pymupdf.TextPage:
        opened.append(page.parent)
        raise RuntimeError("OCR runtime unavailable")

    monkeypatch.setattr(pymupdf.Page, "get_textpage_ocr", fail_ocr)
    with pytest.raises(DocumentIndexingError, match="OCR failed.*page 1"):
        processor(tessdata_directory=tessdata).process(str(path), pages)
    assert pages[0].text == original_text
    assert opened and all(document.is_closed for document in opened)


@pytest.mark.integration
def test_indexing_optional_ocr_recovers_scan_before_cleaning_and_storage(
    tmp_path: Path, tessdata: Path, local_model: tuple[Path, int],
) -> None:
    path = make_pdf(tmp_path / "scan.pdf", image="Trí tuệ nhân tạo là gì?")
    settings = Settings(
        _env_file=None, embedding_model_name=str(local_model[0]),
        chroma_persist_directory=tmp_path / "chroma",
    )
    embeddings = SentenceTransformerEmbeddingProvider(settings)
    store = ChromaVectorStore(settings)
    service = DocumentIndexingService(
        PDFDocumentLoader(), TextCleaner(), DocumentChunker(), embeddings, store,
        ocr_processor=processor(tessdata_directory=tessdata),
    )
    result = service.index_pdf(str(path), "requested-document-id")
    assert result.document_id == "requested-document-id"
    assert result.page_count == 1 and result.chunk_count == 1
    hits = store.search(embeddings.embed_query("Trí"), 10, ["requested-document-id"])
    assert len(hits) == 1
    assert hits[0].document_id == "requested-document-id" and hits[0].page_number == 1
    assert "Trí" in hits[0].text and "gì?" in hits[0].text
