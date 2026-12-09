"""Word adapter behavior at the external-process boundary; no user documents."""

from __future__ import annotations

import os
from pathlib import Path
import subprocess
import sys
import zipfile

import pymupdf
import pytest

from app.core.exceptions import DomainError, ServiceUnavailableError


def write_docx(path: Path, *, extra: dict[str, bytes] | None = None) -> Path:
    """Create a minimal Word package with actual Unicode text."""
    parts = {
        "[Content_Types].xml": b'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        "word/document.xml": '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Trí tuệ nhân tạo. A computer network connects devices.</w:t></w:r></w:p></w:body></w:document>'.encode(),
        "_rels/.rels": b'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    }
    parts.update(extra or {})
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in parts.items():
            archive.writestr(name, content)
    return path


@pytest.fixture
def docx(tmp_path: Path) -> Path:
    return write_docx(tmp_path / "Tài liệu.docx")


@pytest.fixture
def fake_office(tmp_path: Path) -> Path:
    """A real bounded subprocess simulating only the office process boundary."""
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((72, 72), "Computer networks connect devices.")
        pdf.new_page().insert_text((72, 72), "Page two has source evidence.")
        pdf_bytes = pdf.tobytes()
    binary = tmp_path / "office fixture"
    binary.write_text(
        f"#!{sys.executable}\n"
        "import os, pathlib, sys, urllib.parse\n"
        "args=sys.argv[1:]\n"
        "profile=pathlib.Path(urllib.parse.unquote(next(a for a in args if a.startswith('-env:UserInstallation=')).split('file://',1)[1]))\n"
        "config=(profile/'user'/'registrymodifications.xcu').read_text()\n"
        "assert 'DisableMacrosExecution' in config and 'DisableActiveContent' in config\n"
        "assert 'BlockUntrustedRefererLinks' in config\n"
        "assert os.environ.get('CONVERTER_TEST_SECRET') is None\n"
        "assert '--headless' in args and 'pdf:writer_pdf_Export' in args\n"
        "target=pathlib.Path(args[args.index('--outdir')+1])/'input.pdf'\n"
        f"target.write_bytes({pdf_bytes!r})\n",
        encoding="utf-8",
    )
    binary.chmod(0o700)
    return binary


def test_converts_to_valid_pdf_without_changing_original_or_inheriting_secrets(
    docx: Path, fake_office: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services.document_converter import WordDocumentConverter

    original = docx.read_bytes()
    monkeypatch.setenv("CONVERTER_TEST_SECRET", "not-for-child")
    target = tmp_path / "document.pdf"
    result = WordDocumentConverter(soffice_path=str(fake_office)).convert_to_pdf(docx, target)
    assert result == target
    assert docx.read_bytes() == original
    with pymupdf.open(result) as pdf:
        assert len(pdf) == 2
        assert "networks" in pdf[0].get_text()
        assert "Page two" in pdf[1].get_text()


def test_missing_runtime_is_actionable_and_creates_no_output(docx: Path, tmp_path: Path) -> None:
    from app.services.document_converter import WordDocumentConverter

    target = tmp_path / "document.pdf"
    with pytest.raises(ServiceUnavailableError, match="LibreOffice"):
        WordDocumentConverter(soffice_path=str(tmp_path / "missing-office")).convert_to_pdf(docx, target)
    assert not target.exists()


@pytest.mark.parametrize("name,content", [
    ("fake.docx", b"%PDF-not-word"),
    ("fake.doc", b"plain text"),
    ("not-word.xlsx", b"PK\x03\x04"),
    ("empty.docx", b""),
])
def test_rejects_invalid_inputs_before_spawning_office(name: str, content: bytes, tmp_path: Path) -> None:
    from app.services.document_converter import validate_word_file

    source = tmp_path / name
    source.write_bytes(content)
    with pytest.raises(DomainError):
        validate_word_file(source)


@pytest.mark.parametrize("part,content", [
    ("word/vbaProject.bin", b"macro"),
    ("word/embeddings/oleObject1.bin", b"active-object"),
    ("../outside.xml", b"escape"),
    ("word/styles.xml", b'<!DOCTYPE styles [<!ENTITY x "hidden entity">]><styles>&x;</styles>'),
    ("word/_rels/document.xml.rels", b'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="image" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="http://127.0.0.1/private" TargetMode="External"/></Relationships>'),
    ("word/_rels/document.xml.rels", b'<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><Relationships>&x;</Relationships>'),
    ("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-16"?><!DOCTYPE Relationships [<!ENTITY x "hidden entity">]><Relationships>&x;</Relationships>'.encode("utf-16")),
])
def test_rejects_active_or_external_loading_docx_parts(part: str, content: bytes, tmp_path: Path) -> None:
    from app.services.document_converter import validate_word_file

    source = write_docx(tmp_path / "unsafe.docx", extra={part: content})
    with pytest.raises(DomainError):
        validate_word_file(source)


def test_allows_plain_nonloading_hyperlinks(docx: Path, fake_office: Path, tmp_path: Path) -> None:
    from app.services.document_converter import WordDocumentConverter

    write_docx(docx, extra={"word/_rels/document.xml.rels": b'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="link" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/" TargetMode="External"/></Relationships>'})
    assert WordDocumentConverter(soffice_path=str(fake_office)).convert_to_pdf(docx, tmp_path / "result.pdf").is_file()


@pytest.mark.parametrize("body", ["raise SystemExit(2)", "pass", "target.write_bytes(b'not-a-pdf')"])
def test_process_or_unusable_output_failure_is_sanitized_and_atomic(
    body: str, docx: Path, tmp_path: Path
) -> None:
    from app.services.document_converter import WordDocumentConverter

    binary = tmp_path / "bad-office"
    binary.write_text(f"#!{sys.executable}\nimport pathlib, sys\ntarget=pathlib.Path(sys.argv[sys.argv.index('--outdir')+1])/'input.pdf'\n{body}\n")
    binary.chmod(0o700)
    target = tmp_path / "result.pdf"
    with pytest.raises(DomainError, match="Word"):
        WordDocumentConverter(soffice_path=str(binary)).convert_to_pdf(docx, target)
    assert not target.exists()


def test_timeout_kills_process_and_keeps_destination_absent(docx: Path, tmp_path: Path) -> None:
    from app.services.document_converter import WordDocumentConverter

    binary = tmp_path / "slow-office"
    binary.write_text(f"#!{sys.executable}\nimport time\ntime.sleep(10)\n")
    binary.chmod(0o700)
    target = tmp_path / "result.pdf"
    with pytest.raises(DomainError, match="timed out"):
        WordDocumentConverter(soffice_path=str(binary), timeout_seconds=0.05).convert_to_pdf(docx, target)
    assert not target.exists()


def test_output_size_is_bounded(docx: Path, fake_office: Path, tmp_path: Path) -> None:
    from app.services.document_converter import WordDocumentConverter

    with pytest.raises(DomainError, match="size"):
        WordDocumentConverter(soffice_path=str(fake_office), max_output_size_bytes=100).convert_to_pdf(docx, tmp_path / "result.pdf")
    assert not (tmp_path / "result.pdf").exists()


def test_never_overwrites_existing_destination(docx: Path, fake_office: Path, tmp_path: Path) -> None:
    from app.services.document_converter import WordDocumentConverter

    target = tmp_path / "result.pdf"
    target.write_bytes(b"prior content")
    with pytest.raises(DomainError):
        WordDocumentConverter(soffice_path=str(fake_office)).convert_to_pdf(docx, target)
    assert target.read_bytes() == b"prior content"


def test_validation_preflight_does_not_require_installed_office(docx: Path, tmp_path: Path) -> None:
    from app.services.document_converter import validate_word_file

    assert validate_word_file(docx) is None
    invalid = tmp_path / "fake.docx"
    invalid.write_bytes(b"not word")
    with pytest.raises(DomainError):
        validate_word_file(invalid)


@pytest.mark.parametrize("suffix", [".docx", ".doc"])
def test_real_libreoffice_preserves_vietnamese_english_and_table(
    suffix: str, tmp_path: Path
) -> None:
    """Optional runtime contract; never substitutes a text-to-PDF approximation."""
    from app.services.document_converter import WordDocumentConverter

    converter = WordDocumentConverter(soffice_path=os.environ.get("LIBREOFFICE_BINARY", ""))
    if converter.resolve_binary() is None:
        pytest.skip("LibreOffice is not installed in this test environment")
    document = '''<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      <w:p><w:r><w:t>Trí tuệ nhân tạo. A computer network connects devices.</w:t></w:r></w:p>
      <w:p><w:r><w:br w:type="page"/><w:t>Second source page.</w:t></w:r></w:p>
      <w:tbl><w:tblPr><w:tblW w:w="5000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="2500"/><w:gridCol w:w="2500"/></w:tblGrid><w:tr>
        <w:tc><w:p><w:r><w:t>Protocol</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>TCP/IP</w:t></w:r></w:p></w:tc>
      </w:tr></w:tbl><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>
    </w:body></w:document>'''
    source = write_docx(tmp_path / "bilingual.docx", extra={"word/document.xml": document.encode()})
    if suffix == ".doc":
        subprocess.run(
            [str(converter.resolve_binary()), f"-env:UserInstallation={(tmp_path / 'legacy-profile').as_uri()}",
             "--headless", "--nologo", "--norestore", "--convert-to", "doc:MS Word 97",
             "--outdir", str(tmp_path), str(source)],
            check=True, timeout=30, stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        source = source.with_suffix(".doc")
        assert source.read_bytes().startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
    result = converter.convert_to_pdf(source, tmp_path / "bilingual.pdf")
    with pymupdf.open(result) as pdf:
        assert len(pdf) == 2
        assert "Second source page" in pdf[1].get_text()
        text = " ".join(page.get_text() for page in pdf)
    assert "Trí tuệ nhân tạo" in text
    assert "A computer network connects devices" in text
    assert "Protocol" in text and "TCP/IP" in text
