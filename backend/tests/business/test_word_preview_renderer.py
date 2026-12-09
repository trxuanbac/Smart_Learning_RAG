"""Exercise actual office pagination without PDF intermediates or source changes."""

from __future__ import annotations

import base64
import hashlib
import io
import json
from pathlib import Path
import struct
from zipfile import ZIP_DEFLATED, ZipFile

import pytest

from app.core.config import Settings
from app.core.exceptions import DomainError, ServiceUnavailableError
from app.services.document_converter import WordDocumentConverter
from app.services.word_preview_renderer import WordPreviewRenderer


def _long_docx(path: Path) -> None:
    fixture = Path(__file__).resolve().parents[3] / "frontend/src/test/fixtures/word-preview-docx.json"
    with ZipFile(io.BytesIO(base64.b64decode(json.loads(fixture.read_text())["base64"]))) as archive:
        parts = {name: archive.read(name) for name in archive.namelist()}
    paragraphs = "".join(
        f"<w:p><w:r><w:t>Paragraph {number:03d}. Computer networks connect devices. "
        "Trí tuệ nhân tạo hỗ trợ học tập. An automatically paginated learning document."
        "</w:t></w:r></w:p>"
        for number in range(1, 101)
    )
    parts["word/document.xml"] = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f'<w:body>{paragraphs}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
        '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/>'
        '</w:sectPr></w:body></w:document>'
    ).encode()
    with ZipFile(path, "w", ZIP_DEFLATED) as archive:
        for name, content in parts.items():
            archive.writestr(name, content)


def test_native_renderer_paginates_automatic_overflow_into_distinct_images(tmp_path: Path) -> None:
    if WordDocumentConverter().resolve_binary() is None:
        pytest.skip("LibreOffice is required for the real native-renderer integration")
    source = tmp_path / "original.docx"
    _long_docx(source)
    before = hashlib.sha256(source.read_bytes()).digest()
    output = tmp_path / "pages"
    output.mkdir()
    renderer = WordPreviewRenderer(Settings(app_env="test", word_preview_dpi=96))
    pages = renderer.render(source, output)
    assert len(pages) >= 3  # No explicit page break exists in this source.
    assert [page.page_number for page in pages] == list(range(1, len(pages) + 1))
    hashes: set[bytes] = set()
    for page in pages:
        image = (output / f"page-{page.page_number:04d}.png").read_bytes()
        assert image.startswith(b"\x89PNG\r\n\x1a\n")
        assert struct.unpack(">II", image[16:24]) == (page.pixel_width, page.pixel_height)
        assert page.width == pytest.approx(11906 / 15, abs=1)
        assert page.height == pytest.approx(16838 / 15, abs=1)
        hashes.add(hashlib.sha256(image).digest())
    assert len(hashes) == len(pages), "Each exported image must represent its selected page"
    assert hashlib.sha256(source.read_bytes()).digest() == before
    assert sorted(item.suffix for item in output.iterdir()) == [".png"] * len(pages)
    assert not list(tmp_path.rglob("*.pdf"))


def test_native_renderer_rejects_non_word_input_without_overwriting_output(tmp_path: Path) -> None:
    source = tmp_path / "original.txt"
    source.write_text("Not Word")
    output = tmp_path / "pages"
    output.mkdir()
    with pytest.raises(DomainError):
        WordPreviewRenderer(Settings(app_env="test")).render(source, output)
    assert not list(output.iterdir())


def test_native_renderer_rejects_a_nonempty_destination(tmp_path: Path) -> None:
    source = tmp_path / "original.docx"
    _long_docx(source)
    output = tmp_path / "pages"
    output.mkdir()
    existing = output / "keep.txt"
    existing.write_text("Do not overwrite")
    with pytest.raises(DomainError):
        WordPreviewRenderer(Settings(app_env="test")).render(source, output)
    assert existing.read_text() == "Do not overwrite"


def test_native_renderer_reports_missing_office_runtime(tmp_path: Path) -> None:
    source = tmp_path / "original.docx"
    _long_docx(source)
    output = tmp_path / "pages"
    output.mkdir()
    with pytest.raises(ServiceUnavailableError):
        WordPreviewRenderer(Settings(app_env="test", libreoffice_binary=str(tmp_path / "missing"))).render(source, output)
    assert not list(output.iterdir())
