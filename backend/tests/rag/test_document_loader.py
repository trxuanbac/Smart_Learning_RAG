"""Exercise the loader and inspection CLI against real PDF files."""

import logging
import os
from pathlib import Path
import subprocess
import sys
from collections.abc import Callable

import pymupdf
import pytest

from app.core.exceptions import DocumentLoadError, PDFReadError
from app.rag.document_loader import PDFDocumentLoader
from app.rag.schemas import DocumentPage

BACKEND_DIR = Path(__file__).resolve().parents[2]


@pytest.fixture
def make_pdf(tmp_path: Path) -> Callable[[list[str | None], str], Path]:
    """Write PDFs with embedded Unicode text using PyMuPDF's HTML renderer."""
    def create(texts: list[str | None], name: str = "sample.pdf") -> Path:
        path = tmp_path / name
        with pymupdf.open() as document:
            for text in texts:
                page = document.new_page()
                if text is not None:
                    if text.strip():
                        page.insert_htmlbox(
                            pymupdf.Rect(40, 40, 550, 300),
                            f"<p>{text}</p>",
                        )
                    else:
                        page.insert_text((40, 60), text)
            document.save(path)
        return path
    return create


def test_preserves_vietnamese_page_boundaries_and_source_numbers(
    make_pdf: Callable[[list[str | None], str], Path],
) -> None:
    path = make_pdf(
        ["Trí tuệ nhân tạo – Nguyễn, dữ liệu học tập.", None, "Tiếng Việt có dấu."],
        "giao_trinh_ai.pdf",
    )
    pages = PDFDocumentLoader().load(str(path), "document-123")
    assert all(isinstance(page, DocumentPage) for page in pages)
    assert [page.page_number for page in pages] == [1, 3]
    assert [page.document_id for page in pages] == ["document-123", "document-123"]
    assert [page.document_name for page in pages] == ["giao_trinh_ai.pdf"] * 2
    assert pages[0].text == "Trí tuệ nhân tạo – Nguyễn, dữ liệu học tập.\n"
    assert pages[1].text == "Tiếng Việt có dấu.\n"


def test_keeps_extracted_whitespace_unchanged(tmp_path: Path) -> None:
    path = tmp_path / "spacing.pdf"
    with pymupdf.open() as document:
        page = document.new_page()
        page.insert_text((40, 60), "  First   line\nSecond line  ")
        document.save(path)
    with pymupdf.open(path) as document:
        raw_text = document[0].get_text("text")
    assert "   " in raw_text
    assert "\n" in raw_text
    assert PDFDocumentLoader().load(str(path), "doc")[0].text == raw_text


@pytest.mark.parametrize("text", [None, "   "])
def test_pdf_without_meaningful_text_returns_empty_list(
    make_pdf: Callable[[list[str | None], str], Path], text: str | None
) -> None:
    path = make_pdf([text], "empty.pdf")
    assert PDFDocumentLoader().load(str(path), "doc") == []


def test_accepts_uppercase_pdf_extension(
    make_pdf: Callable[[list[str | None], str], Path],
) -> None:
    path = make_pdf(["Content"], "sample.PDF")
    assert len(PDFDocumentLoader().load(str(path), "doc")) == 1


def test_skips_image_only_page(tmp_path: Path) -> None:
    path = tmp_path / "scan.pdf"
    with pymupdf.open() as document:
        page = document.new_page()
        pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 8, 8), False)
        pixmap.clear_with(128)
        page.insert_image(pymupdf.Rect(40, 40, 200, 200), pixmap=pixmap)
        document.save(path)
    assert PDFDocumentLoader().load(str(path), "doc") == []


def test_read_failure_raises_instead_of_returning_partial_pages_and_closes_pdf(
    make_pdf: Callable[[list[str | None], str], Path], monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = make_pdf(["First page", "Second page"], "read_error.pdf")
    original_get_text = pymupdf.Page.get_text
    opened_documents: list[pymupdf.Document] = []

    def fail_on_second_page(page: pymupdf.Page, option: str) -> str:
        opened_documents.append(page.parent)
        if page.number == 1:
            raise RuntimeError("Page text cannot be decoded")
        return original_get_text(page, option)

    monkeypatch.setattr(pymupdf.Page, "get_text", fail_on_second_page)
    with pytest.raises(PDFReadError, match="Unable to read PDF") as error:
        PDFDocumentLoader().load(str(path), "doc")
    assert isinstance(error.value.__cause__, RuntimeError)
    assert len(opened_documents) == 2
    assert all(document.is_closed for document in opened_documents)


def test_reports_missing_file(tmp_path: Path) -> None:
    with pytest.raises(DocumentLoadError, match="does not exist"):
        PDFDocumentLoader().load(str(tmp_path / "missing.pdf"), "doc")


def test_rejects_directory(tmp_path: Path) -> None:
    directory = tmp_path / "folder.pdf"
    directory.mkdir()
    with pytest.raises(DocumentLoadError, match="regular file"):
        PDFDocumentLoader().load(str(directory), "doc")


def test_rejects_non_pdf_extension(
    make_pdf: Callable[[list[str | None], str], Path],
) -> None:
    path = make_pdf(["Content"], "sample.txt")
    with pytest.raises(DocumentLoadError, match="Only PDF"):
        PDFDocumentLoader().load(str(path), "doc")


@pytest.mark.parametrize("content", [b"", b"not a PDF", b"%PDF-1.7\nbroken content"])
def test_reports_corrupt_pdf(tmp_path: Path, content: bytes) -> None:
    path = tmp_path / "corrupt.pdf"
    path.write_bytes(content)
    with pytest.raises(PDFReadError, match="Unable to read PDF"):
        PDFDocumentLoader().load(str(path), "doc")


def test_rejects_non_pdf_content_with_pdf_extension(tmp_path: Path) -> None:
    path = tmp_path / "image.pdf"
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 4, 4), False)
    pixmap.clear_with(255)
    path.write_bytes(pixmap.tobytes("png"))
    with pytest.raises(PDFReadError):
        PDFDocumentLoader().load(str(path), "doc")


def test_reports_password_protected_pdf(tmp_path: Path) -> None:
    path = tmp_path / "encrypted.pdf"
    with pymupdf.open() as document:
        document.new_page().insert_text((40, 60), "Protected text")
        document.save(
            path, encryption=pymupdf.PDF_ENCRYPT_AES_256,
            owner_pw="owner", user_pw="reader",
        )
    with pytest.raises(PDFReadError, match="password"):
        PDFDocumentLoader().load(str(path), "doc")


def test_logs_total_and_retained_page_counts(
    make_pdf: Callable[[list[str | None], str], Path],
    caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = make_pdf(["Content", None], "counts.pdf")
    monkeypatch.setattr(logging.getLogger("app"), "propagate", True)
    with caplog.at_level(logging.INFO, logger="app.rag.document_loader"):
        PDFDocumentLoader().load(str(path), "doc")
    assert "total_pages=2" in caplog.text
    assert "pages_with_text=1" in caplog.text
    assert "Content" not in caplog.text


def run_cli(path: Path, cwd: Path) -> subprocess.CompletedProcess[str]:
    """Invoke the documented script directly without relying on PYTHONPATH."""
    environment = os.environ.copy()
    environment.pop("PYTHONPATH", None)
    return subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts/inspect_pdf.py"), str(path)],
        cwd=cwd, env=environment, text=True, capture_output=True, check=False,
    )


def test_cli_shows_counts_and_previews_with_original_page_numbers(
    make_pdf: Callable[[list[str | None], str], Path], tmp_path: Path,
) -> None:
    path = make_pdf(["Tiếng Việt có dấu.", None, "Trang thứ ba."], "giao_trinh_ai.pdf")
    result = run_cli(path, tmp_path)
    assert result.returncode == 0, result.stderr
    assert "Document: giao_trinh_ai.pdf" in result.stdout
    assert "Total PDF pages: 3" in result.stdout
    assert "Pages containing text: 2" in result.stdout
    assert "Preview page 1:" in result.stdout
    assert "Preview page 3:" in result.stdout
    assert "Preview page 2:" not in result.stdout
    assert "Tiếng Việt có dấu." in result.stdout


def test_cli_reports_blank_pdf(
    make_pdf: Callable[[list[str | None], str], Path], tmp_path: Path,
) -> None:
    result = run_cli(make_pdf([None], "blank.pdf"), tmp_path)
    assert result.returncode == 0, result.stderr
    assert "Total PDF pages: 1" in result.stdout
    assert "Pages containing text: 0" in result.stdout
    assert "Preview page" not in result.stdout


def test_cli_reports_error_without_traceback(tmp_path: Path) -> None:
    result = run_cli(tmp_path / "missing.pdf", tmp_path)
    assert result.returncode == 1
    assert "Error:" in result.stderr
    assert "does not exist" in result.stderr
    assert "Traceback" not in result.stderr
