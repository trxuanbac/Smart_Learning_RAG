"""Word structure sidecars describe original sources without inventing pages."""

from hashlib import sha256
import io
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pytest

from app.core.config import Settings
from app.rag.schemas import DocumentChunk, DocumentPage
from app.rag.word_document_loader import WordDocumentLoader
from tests.rag.test_word_document_loader import write_docx


def add_parts(path: Path, extra: dict[str, str]) -> None:
    with ZipFile(path) as archive:
        entries = {name: archive.read(name) for name in archive.namelist()}
    entries.update({name: text.encode("utf-8") for name, text in extra.items()})
    output = io.BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for name, content in entries.items():
            archive.writestr(name, content)
    path.write_bytes(output.getvalue())


def loader() -> WordDocumentLoader:
    return WordDocumentLoader(Settings(_env_file=None, ocr_enabled=False))


def test_additive_structure_result_retains_exact_pages_original_bytes_and_offsets(tmp_path: Path):
    source = write_docx(
        tmp_path / "Bài học.docx",
        """
      <w:p><w:r><w:t> </w:t></w:r></w:p>
      <w:p><w:r><w:t xml:space="preserve">  Trí tuệ nhân tạo. AI uses data. </w:t></w:r></w:p>
      <w:p><w:r><w:t>Next paragraph.</w:t><w:br w:type="page"/><w:t>Same logical segment.</w:t></w:r></w:p>
    """,
    )
    original = source.read_bytes()
    previous = loader().load(str(source), "word-1")
    pages, structure = loader().load_with_structure(str(source), "word-1")
    assert pages == previous
    assert structure.document_id == "word-1"
    assert structure.document_name == source.name
    assert structure.source_sha256 == sha256(original).hexdigest()
    assert structure.extraction_version == "word-structure-v1"
    assert structure.location_type == "SEGMENT"
    assert structure.structure_kind == "DOCX_XML"
    assert [item.segment_number for item in structure.segments] == [1, 2]
    assert [item.paragraph_index for item in structure.segments] == [1, 2]
    combined = "\n".join(page.text for page in pages)
    for page, metadata in zip(pages, structure.segments, strict=True):
        assert metadata.document_id == page.document_id
        assert metadata.page_number is None
        assert metadata.offset_unit == "EXTRACTED_TEXT_CHARACTER"
        assert combined[metadata.source_start : metadata.source_end] == page.text
        assert metadata.content_hash == sha256(page.text.encode()).hexdigest()
        assert metadata.anchor.startswith("word/document.xml#body/")
    assert len({item.anchor for item in structure.segments}) == 2
    assert source.read_bytes() == original
    assert list(tmp_path.iterdir()) == [source]
    assert set(DocumentPage.model_fields) == {"document_id", "document_name", "page_number", "text"}
    assert set(DocumentChunk.model_fields) == {
        *DocumentPage.model_fields,
        "chunk_id",
        "chunk_index",
    }


def test_heading_paths_use_explicit_outline_and_inherited_styles(tmp_path: Path):
    source = write_docx(
        tmp_path / "headings.docx",
        """
      <w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>Chương 1</w:t></w:r></w:p>
      <w:p><w:pPr><w:pStyle w:val="CourseSection"/></w:pPr><w:r><w:t>Network concepts</w:t></w:r></w:p>
      <w:sdt><w:sdtContent><w:p><w:r><w:t>TCP/IP: thuật ngữ gốc.</w:t></w:r></w:p></w:sdtContent></w:sdt>
      <w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>Chương 2</w:t></w:r></w:p>
      <w:p><w:r><w:t>New section.</w:t></w:r></w:p>
    """,
    )
    namespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    add_parts(
        source,
        {
            "word/styles.xml": f'''<w:styles xmlns:w="{namespace}">
       <w:style w:styleId="Heading2"><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>
       <w:style w:styleId="CourseSection"><w:basedOn w:val="Heading2"/></w:style>
    </w:styles>'''
        },
    )
    _, structure = loader().load_with_structure(str(source), "headings")
    assert structure.segments[2].heading_path == ["Chương 1", "Network concepts"]
    assert structure.segments[2].section_title == "Network concepts"
    assert structure.segments[4].heading_path == ["Chương 2"]
    assert structure.segments[4].section_title == "Chương 2"


def test_table_metadata_keeps_header_cells_grid_spans_values_and_row_order(tmp_path: Path):
    source = write_docx(
        tmp_path / "table.docx",
        """
      <w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>Servers</w:t></w:r></w:p>
      <w:tbl><w:tr><w:trPr><w:tblHeader/></w:trPr>
        <w:tc><w:p><w:r><w:t>Server</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Management IP</w:t></w:r></w:p></w:tc>
      </w:tr><w:tr>
        <w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>NL-DB-01</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>10.20.30.15</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>VLAN 30</w:t></w:r></w:p></w:tc>
      </w:tr><w:tr>
        <w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>
        <w:tc><w:p><w:r><w:t>10.20.30.16</w:t></w:r></w:p></w:tc>
      </w:tr></w:tbl>
    """,
    )
    pages, structure = loader().load_with_structure(str(source), "table")
    assert [page.text for page in pages] == [
        "Servers",
        "Server\tManagement IP",
        "NL-DB-01\t10.20.30.15\tVLAN 30",
        "\t10.20.30.16",
    ]
    header, row, continuation = structure.segments[1:]
    assert header.is_table_header is True
    assert header.table_index == row.table_index == 0
    assert [item.row_index for item in structure.segments[1:]] == [0, 1, 2]
    assert [cell.text for cell in row.cells] == ["NL-DB-01", "10.20.30.15", "VLAN 30"]
    assert [cell.column_index for cell in header.cells] == [0, 1]
    assert header.cells[1].column_span == 2
    assert row.cells[1].header_text == row.cells[2].header_text == "Management IP"
    assert row.cells[0].vertical_merge == "restart"
    assert continuation.cells[0].vertical_merge == "continue"
    assert row.heading_path == ["Servers"]
    assert row.paragraph_index is None


def test_lists_retain_numbering_metadata_without_rewriting_visible_text(tmp_path: Path):
    source = write_docx(
        tmp_path / "lists.docx",
        """
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr>
        <w:r><w:t>First concept.</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="8"/></w:numPr></w:pPr>
        <w:hyperlink><w:r><w:t>Khái niệm có liên kết.</w:t></w:r></w:hyperlink></w:p>
    """,
    )
    namespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    add_parts(
        source,
        {
            "word/numbering.xml": f'''<w:numbering xmlns:w="{namespace}">
      <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/>
        <w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>
        <w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum>
      <w:num w:numId="7"><w:abstractNumId w:val="1"/></w:num>
      <w:num w:numId="8"><w:abstractNumId w:val="1"/></w:num>
    </w:numbering>'''
        },
    )
    pages, structure = loader().load_with_structure(str(source), "lists")
    assert [page.text for page in pages] == ["First concept.", "Khái niệm có liên kết."]
    numbered, bullet = [item.list_metadata for item in structure.segments]
    assert (
        numbered.numbering_id,
        numbered.level,
        numbered.number_format,
        numbered.label_template,
    ) == (
        "7",
        0,
        "decimal",
        "%1.",
    )
    assert (bullet.numbering_id, bullet.level, bullet.number_format, bullet.label_template) == (
        "8",
        1,
        "bullet",
        "•",
    )


def test_ocr_native_and_image_segments_are_mapped_once_without_shift(tmp_path: Path, monkeypatch):
    from tests.rag.test_word_image_ocr import configured, fake_ocr, image_docx, image_reference

    calls = fake_ocr(monkeypatch, "Nội dung hình. Image content.")
    source = image_docx(
        tmp_path / "ocr.docx",
        (
            "<w:p><w:r><w:t>Native.</w:t></w:r></w:p>"
            f"<w:p>{image_reference()}</w:p>"
            "<w:p><w:r><w:t>Following.</w:t></w:r></w:p>"
        ),
    )
    pages, structure = WordDocumentLoader(configured(tmp_path)).load_with_structure(
        str(source), "ocr"
    )
    assert calls == [b"synthetic-image"]
    assert [item.segment_number for item in structure.segments] == [1, 2, 3]
    assert structure.segments[1].paragraph_index == 1
    assert structure.segments[2].paragraph_index == 2
    assert structure.segments[1].content_hash == sha256(pages[1].text.encode()).hexdigest()


def test_legacy_doc_sidecar_does_not_invent_headings_tables_or_physical_pages(
    tmp_path: Path, monkeypatch
):
    from app.services.document_converter import WordDocumentConverter

    source = tmp_path / "legacy.doc"
    source.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1synthetic")
    monkeypatch.setattr(
        WordDocumentConverter, "extract_text", lambda *_: "Chương 1\n\nEnglish text.\n"
    )
    pages, structure = loader().load_with_structure(str(source), "legacy")
    assert structure.structure_kind == "LEGACY_TEXT"
    assert [page.text for page in pages] == ["Chương 1", "English text."]
    assert structure.warnings
    for item in structure.segments:
        assert item.page_number is None
        assert item.paragraph_index is None
        assert item.table_index is None
        assert item.heading_path == []
        assert item.anchor.startswith("legacy-text#segment-")


def test_two_calls_return_independent_deterministic_sidecars(tmp_path: Path):
    first = write_docx(tmp_path / "one.docx", "<w:p><w:r><w:t>One.</w:t></w:r></w:p>")
    second = write_docx(tmp_path / "two.docx", "<w:p><w:r><w:t>Hai.</w:t></w:r></w:p>")
    reader = loader()
    _, original = reader.load_with_structure(str(first), "one")
    first_copy = original.model_dump(mode="json")
    _, other = reader.load_with_structure(str(second), "two")
    assert original.model_dump(mode="json") == first_copy
    assert original.source_sha256 != other.source_sha256
    assert reader.load_with_structure(str(first), "one")[1] == original


@pytest.mark.parametrize("strict", [False, True])
def test_strict_and_transitional_docx_share_structure_semantics(tmp_path: Path, strict: bool):
    source = write_docx(
        tmp_path / "namespace.docx",
        """
      <w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>English heading</w:t></w:r></w:p>
      <w:p><w:r><w:t>Tiếng Việt: TCP/IP.</w:t></w:r></w:p>
    """,
        strict=strict,
    )
    _, structure = loader().load_with_structure(str(source), "namespace")
    assert structure.segments[1].heading_path == ["English heading"]
    assert all(item.page_number is None for item in structure.segments)


def test_headers_and_footers_have_part_anchors_and_stay_outside_body_rag_text(tmp_path: Path):
    source = write_docx(
        tmp_path / "auxiliary.docx",
        """
      <w:p><w:r><w:t>Body evidence.</w:t></w:r></w:p>
      <w:sectPr><w:headerReference r:id="header"/><w:footerReference r:id="footer"/></w:sectPr>
      <w:sectPr><w:headerReference r:id="header"/></w:sectPr>
    """,
    )
    with ZipFile(source) as archive:
        document = archive.read("word/document.xml").decode()
    word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    add_parts(
        source,
        {
            "word/document.xml": document.replace(
                "<w:document ", f'<w:document xmlns:r="{rel}" ', 1
            ),
            "word/_rels/document.xml.rels": f'''<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
          <Relationship Id="header" Type="{rel}/header" Target="header1.xml"/>
          <Relationship Id="footer" Type="{rel}/footer" Target="footer1.xml"/>
        </Relationships>''',
            "word/header1.xml": f'<w:hdr xmlns:w="{word}"><w:p><w:r><w:t>Course title – Học phần</w:t></w:r></w:p></w:hdr>',
            "word/footer1.xml": f'<w:ftr xmlns:w="{word}"><w:p><w:r><w:t>Copyright 2026.</w:t></w:r></w:p></w:ftr>',
        },
    )
    pages, sidecar = loader().load_with_structure(str(source), "auxiliary")
    assert [page.text for page in pages] == ["Body evidence."]
    assert [(part.kind, part.text) for part in sidecar.auxiliary_parts] == [
        ("HEADER", "Course title – Học phần"),
        ("FOOTER", "Copyright 2026."),
    ]
    assert len(sidecar.auxiliary_parts[0].reference_anchors) == 2
    assert sidecar.auxiliary_parts[0].anchor == "word/header1.xml#root"
    assert (
        sidecar.auxiliary_parts[0].content_hash
        == sha256("Course title – Học phần".encode()).hexdigest()
    )


def test_optional_style_entities_are_still_rejected_by_existing_word_validation(tmp_path: Path):
    from app.core.exceptions import DocumentLoadError

    source = write_docx(
        tmp_path / "malformed-style.docx", "<w:p><w:r><w:t>Visible body.</w:t></w:r></w:p>"
    )
    add_parts(source, {"word/styles.xml": '<!DOCTYPE x [<!ENTITY e "hidden">]><x>&e;</x>'})
    with pytest.raises(DocumentLoadError):
        loader().load_with_structure(str(source), "malformed")


def test_nested_table_text_and_original_table_grid_are_both_available(tmp_path: Path):
    source = write_docx(
        tmp_path / "nested.docx",
        """
      <w:tbl><w:tr><w:tc>
        <w:p><w:r><w:t>Outer text.</w:t></w:r></w:p>
        <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Inner key</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Giá trị</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
        <w:p><w:r><w:t>Following.</w:t></w:r></w:p>
      </w:tc></w:tr></w:tbl>
    """,
    )
    pages, sidecar = loader().load_with_structure(str(source), "nested")
    assert [page.text for page in pages] == ["Outer text.\nInner key\tGiá trị\nFollowing."]
    assert len(sidecar.tables) == 2
    assert sidecar.tables[0].parent_table_index is None
    assert sidecar.tables[1].parent_table_index == 0
    assert [cell.text for cell in sidecar.tables[1].rows[0].cells] == ["Inner key", "Giá trị"]
    assert sidecar.segments[0].table_index == 0


def test_extreme_table_grid_geometry_keeps_text_and_reports_unavailable_structure(tmp_path: Path):
    source = write_docx(
        tmp_path / "extreme-grid.docx",
        """
      <w:tbl><w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc>
        <w:tcPr><w:gridSpan w:val="1025"/></w:tcPr>
        <w:p><w:r><w:t>Original value.</w:t></w:r></w:p>
      </w:tc></w:tr></w:tbl>
    """,
    )
    pages, sidecar = loader().load_with_structure(str(source), "extreme")
    assert [page.text for page in pages] == ["Original value."]
    assert sidecar.tables[0].grid_complete is False
    assert sidecar.tables[0].rows[0].cells == []
    assert any("grid" in warning.lower() for warning in sidecar.warnings)


@pytest.mark.parametrize("value", ["²", "999999999999999", "9", "-1"])
def test_invalid_outline_values_never_break_original_body_extraction(tmp_path: Path, value: str):
    source = write_docx(
        tmp_path / "outline.docx",
        f'''
      <w:p><w:pPr><w:outlineLvl w:val="{value}"/></w:pPr>
        <w:r><w:t>Original body text.</w:t></w:r></w:p>
    ''',
    )
    pages, sidecar = loader().load_with_structure(str(source), "outline")
    assert [page.text for page in pages] == ["Original body text."]
    assert sidecar.segments[0].heading_level is None


def test_changed_original_cannot_publish_metadata_for_different_bytes(tmp_path: Path, monkeypatch):
    from app.core.exceptions import DocumentLoadError
    from app.rag.word_image_ocr import WordImageOCRProcessor
    from tests.rag.test_word_image_ocr import configured, image_docx, image_reference

    source = image_docx(tmp_path / "changing.docx", f"<w:p>{image_reference()}</w:p>")

    def change_original(*_):
        with source.open("ab") as stream:
            stream.write(b"changed during OCR")
        return "Image content."

    monkeypatch.setattr(WordImageOCRProcessor, "_run_worker", change_original)
    with pytest.raises(DocumentLoadError, match="changed during extraction"):
        WordDocumentLoader(configured(tmp_path)).load_with_structure(str(source), "changing")
