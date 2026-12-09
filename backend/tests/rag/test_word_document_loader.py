"""Direct Word extraction keeps original files and uses logical segment locators."""

from __future__ import annotations

import os
from pathlib import Path
import subprocess
import sys
from zipfile import ZIP_DEFLATED, ZipFile

import pytest

from app.core.config import Settings
from app.core.exceptions import DocumentLoadError, DomainError, ServiceUnavailableError
from app.rag.schemas import DocumentPage


def write_docx(path: Path, body: str, *, strict: bool = False) -> Path:
    """Write valid OOXML fixtures without depending on a Word rendering library."""
    namespace = (
        "http://purl.oclc.org/ooxml/wordprocessingml/main" if strict
        else "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    )
    with ZipFile(path, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", (
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Override PartName="/word/document.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            '</Types>'
        ))
        archive.writestr("_rels/.rels", (
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="word/document.xml"/></Relationships>'
        ))
        archive.writestr("word/document.xml", (
            f'<w:document xmlns:w="{namespace}"><w:body>{body}</w:body></w:document>'
        ))
    return path


def loader(settings: Settings | None = None):
    from app.rag.word_document_loader import WordDocumentLoader

    return WordDocumentLoader(settings=settings)


@pytest.mark.parametrize("strict", [False, True])
def test_docx_reads_paragraphs_and_table_rows_in_order_without_office_or_pdf(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, strict: bool,
) -> None:
    from app.services.document_converter import WordDocumentConverter

    def no_render(*args, **kwargs):
        raise AssertionError("DOCX extraction must not invoke LibreOffice or PDF conversion")

    monkeypatch.setattr(WordDocumentConverter, "resolve_binary", no_render)
    monkeypatch.setattr(WordDocumentConverter, "convert_to_pdf", no_render)
    source = write_docx(tmp_path / "Giáo trình.DOCX", '''
      <w:p><w:r><w:t>Trí tuệ nhân tạo – Nguyễn, 2026.</w:t></w:r></w:p>
      <w:p><w:r><w:t xml:space="preserve">   </w:t></w:r></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Protocol</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>TCP/IP 4.0</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>Địa chỉ</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>192.168.1.1</w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl>
      <w:p><w:r><w:t>English answer.</w:t><w:tab/><w:t>Tiếng Việt!</w:t>
        <w:br/><w:t>Dòng tiếp theo.</w:t></w:r></w:p>
    ''', strict=strict)
    original = source.read_bytes()
    pages = loader().load(str(source), "doc-word-001")
    assert all(isinstance(page, DocumentPage) for page in pages)
    assert [page.page_number for page in pages] == [1, 2, 3, 4]
    assert [page.text for page in pages] == [
        "Trí tuệ nhân tạo – Nguyễn, 2026.", "Protocol\tTCP/IP 4.0",
        "Địa chỉ\t192.168.1.1", "English answer.\tTiếng Việt!\nDòng tiếp theo.",
    ]
    assert {page.document_id for page in pages} == {"doc-word-001"}
    assert {page.document_name for page in pages} == {"Giáo trình.DOCX"}
    assert source.read_bytes() == original
    assert list(tmp_path.iterdir()) == [source]
    assert loader().load(str(source), "doc-word-001") == pages


def test_preserves_spaces_and_punctuation_but_excludes_deleted_text(tmp_path: Path) -> None:
    source = write_docx(tmp_path / "revisions.docx", '''
      <w:p><w:r><w:t xml:space="preserve">  Value: 12.5%; </w:t></w:r>
        <w:del><w:r><w:delText>Deleted answer</w:delText></w:r></w:del>
        <w:ins><w:r><w:t>Đáp án mới.</w:t></w:r></w:ins></w:p>
      <w:sdt><w:sdtPr/><w:sdtContent><w:p><w:r><w:t>Wrapped paragraph.</w:t>
      </w:r></w:p></w:sdtContent></w:sdt>
    ''')
    pages = loader().load(str(source), "word")
    assert [page.text for page in pages] == ["  Value: 12.5%; Đáp án mới.", "Wrapped paragraph."]


def test_does_not_treat_word_page_breaks_as_reliable_physical_page_numbers(tmp_path: Path) -> None:
    source = write_docx(tmp_path / "breaks.docx", '''
      <w:p><w:r><w:t>Before</w:t><w:br w:type="page"/><w:t>After</w:t></w:r></w:p>
      <w:p><w:r><w:t>Next paragraph</w:t></w:r></w:p>
    ''')
    pages = loader().load(str(source), "word")
    assert [page.page_number for page in pages] == [1, 2]
    assert pages[0].text == "Before\nAfter"


def test_empty_document_returns_no_segments(tmp_path: Path) -> None:
    source = write_docx(tmp_path / "empty.docx", '<w:p><w:r><w:t> </w:t></w:r></w:p>')
    assert loader().load(str(source), "word") == []


@pytest.mark.parametrize("limit", ["characters", "segments"])
def test_document_limits_fail_without_returning_truncated_content(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, limit: str,
) -> None:
    from app.rag import word_document_loader

    source = write_docx(tmp_path / "too-large.docx", (
        '<w:p><w:r><w:t>First paragraph.</w:t></w:r></w:p>'
        '<w:p><w:r><w:t>Second paragraph.</w:t></w:r></w:p>'
    ))
    if limit == "characters":
        monkeypatch.setattr(word_document_loader, "_MAX_TEXT_CHARACTERS", 20)
    else:
        monkeypatch.setattr(word_document_loader, "_MAX_SEGMENTS", 1)
    with pytest.raises(DocumentLoadError, match="exceeds the text limit"):
        loader().load(str(source), "word")


@pytest.mark.parametrize("kind", ["missing", "directory", "extension", "corrupt"])
def test_invalid_paths_and_content_raise_document_load_error(tmp_path: Path, kind: str) -> None:
    source = tmp_path / "source.docx"
    if kind == "directory":
        source.mkdir()
    elif kind == "extension":
        source = write_docx(tmp_path / "source.txt", '<w:p><w:r><w:t>Text</w:t></w:r></w:p>')
    elif kind == "corrupt":
        source.write_bytes(b"not an OOXML document")
    with pytest.raises(DocumentLoadError):
        loader().load(str(source), "word")


def test_legacy_doc_uses_text_export_and_never_pdf(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.document_converter import WordDocumentConverter

    source = tmp_path / "Mạng máy tính.doc"
    source.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"fixture")
    binary = tmp_path / "office-text-fixture"
    binary.write_text(
        f"#!{sys.executable}\n"
        "import pathlib, os, sys, urllib.parse\n"
        "args=sys.argv[1:]\n"
        "assert all('pdf' not in arg.lower() for arg in args)\n"
        "assert 'txt:Text (encoded):UTF8' in args\n"
        "assert os.environ.get('WORD_LOADER_TEST_SECRET') is None\n"
        "profile=pathlib.Path(urllib.parse.unquote(next(a for a in args if a.startswith('-env:UserInstallation=')).split('file://', 1)[1]))\n"
        "config=(profile/'user/registrymodifications.xcu').read_text()\n"
        "assert 'DisableMacrosExecution' in config and 'DisableActiveContent' in config\n"
        "target=pathlib.Path(args[args.index('--outdir')+1])/'input.txt'\n"
        "target.write_text('Trí tuệ nhân tạo.\\n\\nA network connects devices.\\n', encoding='utf-8')\n",
        encoding="utf-8",
    )
    binary.chmod(0o700)
    monkeypatch.setenv("WORD_LOADER_TEST_SECRET", "not-for-office")
    monkeypatch.setattr(
        WordDocumentConverter, "convert_to_pdf",
        lambda *args: pytest.fail("Legacy DOC must not be converted to PDF"),
    )
    configuration = Settings(_env_file=None, libreoffice_binary=str(binary))
    original = source.read_bytes()
    pages = loader(configuration).load(str(source), "legacy")
    assert [page.text for page in pages] == ["Trí tuệ nhân tạo.", "A network connects devices."]
    assert [page.page_number for page in pages] == [1, 2]
    assert {page.document_name for page in pages} == {"Mạng máy tính.doc"}
    assert source.read_bytes() == original
    assert not list(tmp_path.rglob("*.pdf"))


def test_legacy_doc_missing_runtime_is_actionable(tmp_path: Path) -> None:
    source = tmp_path / "legacy.doc"
    source.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"fixture")
    configuration = Settings(_env_file=None, libreoffice_binary=str(tmp_path / "missing"))
    with pytest.raises(ServiceUnavailableError, match="LibreOffice"):
        loader(configuration).load(str(source), "legacy")


def test_legacy_office_process_is_shared_and_rejects_concurrent_extraction(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    import tempfile

    from filelock import FileLock

    from app.services.document_converter import WordDocumentConverter

    source = tmp_path / "legacy.doc"
    source.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"fixture")
    binary = tmp_path / "office"
    binary.write_text(f"#!{sys.executable}\nraise AssertionError('must not spawn')\n")
    binary.chmod(0o700)
    user_id = str(os.getuid()) if hasattr(os, "getuid") else "user"
    lock_directory = Path(tempfile.gettempdir()) / f"smart-learning-rag-word-text-{user_id}"
    lock_directory.mkdir(mode=0o700, exist_ok=True)
    monkeypatch.setattr(
        subprocess, "Popen", lambda *args, **kwargs: pytest.fail("Office must not start twice"),
    )
    with FileLock(lock_directory / "extract.lock", timeout=0, mode=0o600):
        with pytest.raises(ServiceUnavailableError, match="Another legacy DOC"):
            WordDocumentConverter(soffice_path=str(binary)).extract_text(source)


@pytest.mark.parametrize("body", ["pass", "target.write_bytes(b'\\xff\\xfeoops')", "raise SystemExit(2)"])
def test_legacy_extraction_rejects_missing_invalid_or_failed_output(
    tmp_path: Path, body: str,
) -> None:
    from app.services.document_converter import WordDocumentConverter

    source = tmp_path / "legacy.doc"
    source.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"fixture")
    binary = tmp_path / "bad-office"
    binary.write_text(
        f"#!{sys.executable}\nimport pathlib, sys\n"
        "target=pathlib.Path(sys.argv[sys.argv.index('--outdir')+1])/'input.txt'\n"
        f"{body}\n",
    )
    binary.chmod(0o700)
    with pytest.raises(DomainError, match="Word"):
        WordDocumentConverter(soffice_path=str(binary)).extract_text(source)
    assert not list(tmp_path.rglob("*.pdf"))


def test_legacy_extraction_timeout_and_output_size_are_bounded(tmp_path: Path) -> None:
    from app.services.document_converter import WordDocumentConverter

    source = tmp_path / "legacy.doc"
    source.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"fixture")
    binary = tmp_path / "bounded-office"
    binary.write_text(f"#!{sys.executable}\nimport time\ntime.sleep(10)\n")
    binary.chmod(0o700)
    with pytest.raises(DomainError, match="timed out"):
        WordDocumentConverter(soffice_path=str(binary), timeout_seconds=0.05).extract_text(source)
    binary.write_text(
        f"#!{sys.executable}\nimport pathlib, sys\n"
        "(pathlib.Path(sys.argv[sys.argv.index('--outdir')+1])/'input.txt').write_text('x'*200)\n",
    )
    with pytest.raises(DomainError, match="size"):
        WordDocumentConverter(soffice_path=str(binary), max_output_size_bytes=100).extract_text(source)


@pytest.mark.parametrize("suffix", [".docx", ".doc"])
def test_real_word_files_preserve_unicode_table_and_original_without_pdf(
    suffix: str, tmp_path: Path,
) -> None:
    from app.services.document_converter import WordDocumentConverter

    converter = WordDocumentConverter(soffice_path=os.environ.get("LIBREOFFICE_BINARY", ""))
    source = write_docx(tmp_path / "bilingual.docx", '''
      <w:p><w:r><w:t>Trí tuệ nhân tạo. A computer network connects devices.</w:t></w:r></w:p>
      <w:tbl><w:tblPr><w:tblW w:w="5000" w:type="dxa"/></w:tblPr>
        <w:tblGrid><w:gridCol w:w="2500"/><w:gridCol w:w="2500"/></w:tblGrid>
        <w:tr><w:tc><w:p><w:r><w:t>Protocol</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>TCP/IP</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    ''')
    if suffix == ".doc":
        binary = converter.resolve_binary()
        if binary is None:
            pytest.skip("LibreOffice is not installed for the legacy DOC runtime test")
        subprocess.run(
            [str(binary), f"-env:UserInstallation={(tmp_path / 'fixture-profile').as_uri()}",
             "--headless", "--nologo", "--norestore", "--convert-to", "doc:MS Word 97",
             "--outdir", str(tmp_path), str(source)],
            check=True, timeout=30, stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        source = source.with_suffix(".doc")
    original = source.read_bytes()
    pages = loader().load(str(source), "bilingual-word")
    text = "\n".join(page.text for page in pages)
    assert "Trí tuệ nhân tạo" in text
    assert "A computer network connects devices" in text
    assert "Protocol" in text and "TCP/IP" in text
    assert source.read_bytes() == original
    assert not list(tmp_path.rglob("*.pdf"))
