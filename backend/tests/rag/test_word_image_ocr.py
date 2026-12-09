"""Bounded image OCR reads original DOCX order without creating a PDF."""

from __future__ import annotations

from pathlib import Path
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile

import pymupdf
import pytest

from app.core.config import Settings
from app.core.exceptions import DocumentLoadError
from app.rag.word_document_loader import WordDocumentLoader

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
BACKEND = Path(__file__).resolve().parents[2]


def image_reference(identity: str = "image1") -> str:
    return f'<w:r><w:drawing><a:blip r:embed="{identity}"/></w:drawing></w:r>'


def image_docx(
    path: Path, body: str, *, image: bytes = b"synthetic-image",
    target: str = "media/image.png", relationship_type: str = f"{R}/image",
    relationships: bool = True, extra_relationship: str = "",
) -> Path:
    """Write a minimal ZIP fixture; all content is synthetic and temporary."""
    with ZipFile(path, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", (
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Override PartName="/word/document.xml" ContentType="application/vnd.'
            'openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
        ))
        archive.writestr("word/document.xml", (
            f'<w:document xmlns:w="{W}" xmlns:a="{A}" xmlns:r="{R}" '
            'xmlns:v="urn:schemas-microsoft-com:vml" '
            'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
            f'<w:body>{body}</w:body></w:document>'
        ))
        if relationships:
            archive.writestr("word/_rels/document.xml.rels", (
                f'<Relationships xmlns="{REL}"><Relationship Id="image1" '
                f'Type="{relationship_type}" Target="{target}"/>'
                f'{extra_relationship}</Relationships>'
            ))
        archive.writestr("word/media/image.png", image)
    return path


def synthetic_png(text: str = "Tiếng Việt có dấu.") -> bytes:
    """Use a synthetic drawing only to prepare a raster test image."""
    with pymupdf.open() as document:
        page = document.new_page(width=600, height=180)
        page.insert_htmlbox(
            pymupdf.Rect(20, 20, 580, 160), f"<p>{text}</p>",
            css="* {font-family: sans-serif; font-size: 24pt;}",
        )
        return page.get_pixmap(dpi=200).tobytes("png")


def configured(tmp_path: Path, *, enabled: bool = True, max_images: int = 200) -> Settings:
    return Settings(
        _env_file=None, ocr_enabled=enabled, ocr_tessdata_directory=tmp_path,
        ocr_max_pages=max_images,
    )


@pytest.fixture
def local_tessdata() -> Path:
    directory = BACKEND / "data/ocr"
    if not all((directory / f"{language}.traineddata").is_file() for language in ("vie", "eng")):
        pytest.skip("Real image OCR needs the existing local vie+eng resources")
    return directory


def fake_ocr(monkeypatch: pytest.MonkeyPatch, text: str = "OCR evidence.") -> list[bytes]:
    from app.rag.word_image_ocr import WordImageOCRProcessor

    calls: list[bytes] = []

    def read(self, image: bytes) -> str:
        calls.append(image)
        return text

    monkeypatch.setattr(WordImageOCRProcessor, "_run_worker", read)
    return calls


def test_image_text_keeps_paragraph_table_and_run_order_and_original_bytes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = fake_ocr(monkeypatch, "Tiếng Việt trong ảnh.")
    source = image_docx(tmp_path / "Giáo trình.docx", (
        '<w:p><w:r><w:t xml:space="preserve">  Native 12.5%! </w:t></w:r>'
        f'{image_reference()}<w:r><w:t>After.</w:t></w:r></w:p>'
        '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc>'
        f'<w:tc><w:p>{image_reference()}</w:p></w:tc></w:tr></w:tbl>'
        '<w:p><w:r><w:t>Last.</w:t></w:r></w:p>'
    ))
    original = source.read_bytes()
    loader = WordDocumentLoader(configured(tmp_path))
    pages = loader.load(str(source), "original-docx")
    assert [page.page_number for page in pages] == [1, 2, 3]
    assert [page.text for page in pages] == [
        "  Native 12.5%! \nTiếng Việt trong ảnh.\nAfter.",
        "Cell\t\nTiếng Việt trong ảnh.\n", "Last.",
    ]
    assert {(page.document_id, page.document_name) for page in pages} == {
        ("original-docx", "Giáo trình.docx"),
    }
    assert calls == [b"synthetic-image"]
    assert loader.load(str(source), "original-docx") == pages
    assert source.read_bytes() == original
    assert list(tmp_path.iterdir()) == [source]


def test_disabled_ocr_keeps_native_text_and_does_not_require_resources(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture,
) -> None:
    calls = fake_ocr(monkeypatch)
    source = image_docx(tmp_path / "disabled.docx", (
        f'<w:p><w:r><w:t>Native punctuation: 17%.</w:t></w:r>{image_reference()}</w:p>'
        f'<w:p>{image_reference()}</w:p>'
    ))
    result = WordDocumentLoader(configured(tmp_path, enabled=False)).load(str(source), "docx")
    assert [page.text for page in result] == ["Native punctuation: 17%."]
    assert calls == []
    assert "OCR disabled" in caplog.text


def test_deleted_images_are_excluded_and_alternate_fallback_is_not_duplicated(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = fake_ocr(monkeypatch)
    source = image_docx(tmp_path / "choices.docx", (
        f'<w:p><w:del>{image_reference()}</w:del><w:r><w:t>Visible.</w:t></w:r></w:p>'
        '<w:p><mc:AlternateContent><mc:Choice Requires="a">'
        f'{image_reference()}</mc:Choice><mc:Fallback><w:r><w:pict>'
        '<v:imagedata r:id="image1"/></w:pict></w:r></mc:Fallback></mc:AlternateContent></w:p>'
    ))
    pages = WordDocumentLoader(configured(tmp_path)).load(str(source), "docx")
    assert [page.text for page in pages] == ["Visible.", "\nOCR evidence.\n"]
    assert len(calls) == 1


@pytest.mark.parametrize("reference", [
    image_reference(), '<w:r><w:pict><v:imagedata r:id="image1"/></w:pict></w:r>',
])
def test_image_only_docx_has_a_logical_segment(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, reference: str,
) -> None:
    fake_ocr(monkeypatch)
    source = image_docx(tmp_path / "scan.docx", f"<w:p>{reference}</w:p>")
    pages = WordDocumentLoader(configured(tmp_path)).load(str(source), "image-only")
    assert len(pages) == 1 and pages[0].page_number == 1
    assert pages[0].text.strip() == "OCR evidence."


@pytest.mark.parametrize("options", [
    {"target": "../outside.png"}, {"target": "/word/media/image.png"},
    {"target": "media/%69mage.png"}, {"target": "https://example.com/image.png"},
    {"target": "media/missing.png"}, {"target": "media/image.svg"},
    {"relationships": False}, {"relationship_type": f"{R}/hyperlink"},
    {"extra_relationship": f'<Relationship Id="image1" Type="{R}/image" Target="media/image.png"/>'},
])
def test_invalid_image_references_fail_explicitly_without_using_network(
    tmp_path: Path, options: dict[str, object],
) -> None:
    source = image_docx(tmp_path / "bad.docx", f"<w:p>{image_reference()}</w:p>", **options)
    with pytest.raises(DocumentLoadError, match="Word image"):
        WordDocumentLoader(configured(tmp_path)).load(str(source), "bad-image")


def test_image_limit_fails_instead_of_returning_partial_document(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ocr(monkeypatch)
    source = image_docx(tmp_path / "many.docx", f"<w:p>{image_reference() * 2}</w:p>")
    with pytest.raises(DocumentLoadError, match="image limit"):
        WordDocumentLoader(configured(tmp_path, max_images=1)).load(str(source), "docx")


def test_missing_language_resources_are_actionable(tmp_path: Path) -> None:
    source = image_docx(tmp_path / "resources.docx", f"<w:p>{image_reference()}</w:p>")
    with pytest.raises(DocumentLoadError, match="OCR resource unavailable"):
        WordDocumentLoader(configured(tmp_path)).load(str(source), "docx")


def test_real_image_ocr_is_local_unicode_and_deterministic(
    tmp_path: Path, local_tessdata: Path,
) -> None:
    source = image_docx(
        tmp_path / "English-Việt.docx", f"<w:p>{image_reference()}</w:p>",
        image=synthetic_png("Tiếng Việt có dấu.<br>Computer networks connect devices."),
    )
    original = source.read_bytes()
    configuration = Settings(_env_file=None, ocr_enabled=True, ocr_tessdata_directory=local_tessdata)
    loader = WordDocumentLoader(configuration)
    pages = loader.load(str(source), "synthetic-only")
    assert len(pages) == 1
    assert "Tiếng Việt" in pages[0].text and "có dấu" in pages[0].text
    assert "Computer networks connect devices." in pages[0].text
    assert loader.load(str(source), "synthetic-only") == pages
    assert source.read_bytes() == original and not list(tmp_path.rglob("*.pdf"))


def test_direct_ocr_device_never_uses_pdf_or_document_rendering(
    monkeypatch: pytest.MonkeyPatch, local_tessdata: Path,
) -> None:
    from app.rag.word_image_ocr_worker import extract_image_text

    image = synthetic_png("Computer networks connect devices.")

    def no_pdf(*args, **kwargs):
        pytest.fail("Embedded image OCR must not open, render or produce a PDF")

    monkeypatch.setattr(pymupdf, "open", no_pdf)
    monkeypatch.setattr(pymupdf.Pixmap, "pdfocr_tobytes", no_pdf)
    monkeypatch.setattr(pymupdf.Pixmap, "pdfocr_save", no_pdf)
    text = extract_image_text(image, languages="vie+eng", tessdata=local_tessdata, dpi=200)
    assert "Computer networks connect devices." in text


def test_worker_timeout_is_safe_and_does_not_fall_back_to_native_only(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, local_tessdata: Path,
) -> None:
    from app.rag.word_image_ocr import WordImageOCRProcessor

    def timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired("synthetic-ocr", timeout=0.1)

    monkeypatch.setattr(subprocess, "run", timeout)
    processor = WordImageOCRProcessor(
        languages="vie+eng", tessdata_directory=local_tessdata, dpi=200,
        max_images=2, timeout_seconds=0.1,
    )
    with pytest.raises(DocumentLoadError, match="timed out"):
        processor._run_worker(b"image")


def test_worker_rejects_pixel_bombs_before_ocr(
    monkeypatch: pytest.MonkeyPatch, local_tessdata: Path,
) -> None:
    from app.rag import word_image_ocr_worker

    image = synthetic_png()
    monkeypatch.setattr(word_image_ocr_worker, "MAX_IMAGE_PIXELS", 10)
    monkeypatch.setattr(
        pymupdf.mupdf, "fz_new_ocr_device", lambda *args: pytest.fail("pixel guard must run first"),
    )
    with pytest.raises(ValueError, match="pixel limit"):
        word_image_ocr_worker.extract_image_text(
            image, languages="vie+eng", tessdata=local_tessdata, dpi=200,
        )


@pytest.mark.parametrize("output,returncode", [
    (b"", 1), (b"\xff", 0), (b"Native decoder warning", 0), (b'{"text":7}', 0),
])
def test_failed_or_invalid_child_output_is_never_indexed(
    monkeypatch: pytest.MonkeyPatch, local_tessdata: Path, output: bytes, returncode: int,
) -> None:
    from app.rag.word_image_ocr import WordImageOCRProcessor

    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-secret-not-for-image-ocr")
    monkeypatch.setenv("JWT_SECRET_KEY", "synthetic-auth-secret")

    def child(command, **options):
        assert command[1] == "-I"
        assert "GEMINI_API_KEY" not in options["env"]
        assert "JWT_SECRET_KEY" not in options["env"]
        assert options["stderr"] == subprocess.DEVNULL
        return subprocess.CompletedProcess(command, returncode, stdout=output)

    monkeypatch.setattr(subprocess, "run", child)
    processor = WordImageOCRProcessor(
        languages="vie+eng", tessdata_directory=local_tessdata, dpi=200,
        max_images=1, timeout_seconds=2,
    )
    with pytest.raises(DocumentLoadError, match="Word image OCR"):
        processor._run_worker(b"synthetic-image")


def test_corrupt_raster_fails_instead_of_becoming_a_blank_page(
    tmp_path: Path, local_tessdata: Path,
) -> None:
    source = image_docx(tmp_path / "corrupt-image.docx", f"<w:p>{image_reference()}</w:p>")
    configuration = Settings(_env_file=None, ocr_enabled=True, ocr_tessdata_directory=local_tessdata)
    with pytest.raises(DocumentLoadError, match="Word image OCR failed"):
        WordDocumentLoader(configuration).load(str(source), "corrupt-raster")


def test_excessive_image_bytes_are_rejected_before_worker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.rag import word_image_ocr

    monkeypatch.setattr(word_image_ocr, "MAX_IMAGE_BYTES", 10)
    calls = fake_ocr(monkeypatch)
    source = image_docx(tmp_path / "large-image.docx", f"<w:p>{image_reference()}</w:p>")
    with pytest.raises(DocumentLoadError, match="Word image byte limit"):
        WordDocumentLoader(configured(tmp_path)).load(str(source), "large-raster")
    assert calls == []


def test_repeated_ocr_text_has_an_aggregate_limit_before_building_all_segments(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.rag import word_image_ocr

    monkeypatch.setattr(word_image_ocr, "MAX_TEXT_CHARACTERS", 10)
    fake_ocr(monkeypatch, "1234567")
    source = image_docx(tmp_path / "repeated.docx", f"<w:p>{image_reference() * 2}</w:p>")
    with pytest.raises(DocumentLoadError, match="aggregate text limit"):
        WordDocumentLoader(configured(tmp_path)).load(str(source), "repeated-text")


def test_cached_images_also_obey_the_document_deadline(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.rag.word_image_ocr import WordImageOCRProcessor

    def expire_after_first_image(self, image: bytes) -> str:
        self._deadline = 0
        return "First image evidence."

    monkeypatch.setattr(WordImageOCRProcessor, "_run_worker", expire_after_first_image)
    source = image_docx(tmp_path / "deadline.docx", f"<w:p>{image_reference() * 2}</w:p>")
    with pytest.raises(DocumentLoadError, match="timed out"):
        WordDocumentLoader(configured(tmp_path)).load(str(source), "deadline")
