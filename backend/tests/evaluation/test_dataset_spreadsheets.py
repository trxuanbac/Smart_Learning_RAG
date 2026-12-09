"""Synthetic OOXML fixtures verify actual spreadsheet parsing and safe exports."""

import io
import warnings
import xml.etree.ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import pytest

from app.core.exceptions import DomainError
from app.evaluation import dataset_spreadsheets as spreadsheets
from app.evaluation.dataset_loader import CSV_COLUMNS

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
DOC_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def question(**updates):
    return {
        "question_id": "Q001",
        "question": "Trí tuệ nhân tạo là gì?",
        "reference_answer": "AI hỗ trợ học tập. A system learns from data.",
        "expected_document_id": "source-1",
        "expected_document_name": "Bài học.pdf",
        "expected_page_number": "2",
        "question_type": "DEFINITION",
        "notes": "",
        **updates,
    }


def parts(content=None):
    content = content or spreadsheets.questions_xlsx_bytes([question()])
    with ZipFile(io.BytesIO(content)) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def package(entries):
    output = io.BytesIO()
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
        for name, content in entries.items():
            archive.writestr(name, content)
    return output.getvalue()


def sheet_with_cells(entries, update):
    sheet = ET.fromstring(entries["xl/worksheets/sheet1.xml"])
    update(sheet)
    entries["xl/worksheets/sheet1.xml"] = ET.tostring(sheet)
    return package(entries)


def test_roundtrip_retains_eight_columns_unicode_multiline_whitespace_and_literal_formula_text():
    row = question(
        notes="  Dòng 1\r\nDòng 2\t✓ 🧠 _x000A_ _x005F_  ",
        reference_answer='=SUM(A1:A2) + "tham chiếu" & <source>',
    )
    content = spreadsheets.questions_xlsx_bytes([row])
    assert spreadsheets.read_questions_xlsx(content) == [row]
    assert spreadsheets.questions_xlsx_bytes([row]) == content
    sheet = ET.fromstring(parts(content)["xl/worksheets/sheet1.xml"])
    assert not sheet.findall(f".//{{{MAIN}}}f")
    assert all(cell.get("t") == "inlineStr" for cell in sheet.findall(f".//{{{MAIN}}}c"))
    header = sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[0]
    assert [cell.findtext(f"{{{MAIN}}}is/{{{MAIN}}}t") for cell in header] == list(CSV_COLUMNS)


def test_header_only_workbook_is_an_empty_template_not_invented_questions():
    assert spreadsheets.read_questions_xlsx(spreadsheets.questions_xlsx_bytes([])) == []


def test_all_official_question_types_and_nullable_out_of_scope_sources_roundtrip():
    rows = [
        question(question_id=f"Q{index}", question_type=kind)
        for index, kind in enumerate(
            ["FACTUAL", "DEFINITION", "COMPARISON", "SYNTHESIS", "OUT_OF_SCOPE"],
            1,
        )
    ]
    for field in ("expected_document_id", "expected_document_name", "expected_page_number"):
        rows[-1][field] = None
    parsed = spreadsheets.read_questions_xlsx(spreadsheets.questions_xlsx_bytes(rows))
    expected = [
        {key: value if value is not None else "" for key, value in row.items()} for row in rows
    ]
    assert parsed == expected


def test_shared_rich_strings_numeric_page_and_sparse_empty_cells_are_supported():
    entries = parts()
    entries["xl/sharedStrings.xml"] = f'''<sst xmlns="{MAIN}"><si><r><t>Trí tuệ </t></r>
        <r><t>nhân tạo?</t></r><rPh><t>ignored phonetics</t></rPh></si></sst>'''.encode()

    def update(sheet):
        row = sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[1]
        cell = row[1]
        cell.clear()
        cell.attrib.update({"r": "B2", "t": "s"})
        ET.SubElement(cell, f"{{{MAIN}}}v").text = "0"
        page = row[5]
        page.clear()
        page.attrib["r"] = "F2"
        ET.SubElement(page, f"{{{MAIN}}}v").text = "2.00"
        row.remove(row[7])

    rows = spreadsheets.read_questions_xlsx(sheet_with_cells(entries, update))
    assert rows == [question(question="Trí tuệ nhân tạo?")]


def test_reordered_official_headers_keep_the_right_values():
    entries = parts()

    def update(sheet):
        for row in sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row"):
            first = row[0].find(f"{{{MAIN}}}is/{{{MAIN}}}t")
            second = row[1].find(f"{{{MAIN}}}is/{{{MAIN}}}t")
            first.text, second.text = second.text, first.text

    assert spreadsheets.read_questions_xlsx(sheet_with_cells(entries, update)) == [question()]


@pytest.mark.parametrize(
    "header", ["expected_answer", "question_text", "question_id", "", "unexpected"]
)
def test_unknown_missing_or_duplicate_headers_are_rejected(header):
    def update(sheet):
        sheet.find(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[2].find(
            f"{{{MAIN}}}is/{{{MAIN}}}t"
        ).text = header

    with pytest.raises(DomainError, match="tám cột"):
        spreadsheets.read_questions_xlsx(sheet_with_cells(parts(), update))


@pytest.mark.parametrize("value", ["=1+1", 'HYPERLINK("https://outside.invalid","x")'])
def test_formulas_are_rejected_even_when_cached_values_exist(value):
    def update(sheet):
        cell = sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[1][2]
        cell.clear()
        cell.set("r", "C2")
        ET.SubElement(cell, f"{{{MAIN}}}f").text = value
        ET.SubElement(cell, f"{{{MAIN}}}v").text = "2"

    with pytest.raises(DomainError, match="công thức"):
        spreadsheets.read_questions_xlsx(sheet_with_cells(parts(), update))


@pytest.mark.parametrize("reference", ["I2", "A3", "A0", "../../A2", "a2", "XFD1048576"])
def test_outside_or_mismatched_cell_coordinates_are_rejected(reference):
    def update(sheet):
        sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[1][0].set("r", reference)

    with pytest.raises(DomainError, match="tham chiếu ô"):
        spreadsheets.read_questions_xlsx(sheet_with_cells(parts(), update))


def test_duplicate_cell_and_duplicate_row_are_rejected():
    def duplicate_cell(sheet):
        row = sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[1]
        row.append(ET.fromstring(ET.tostring(row[0])))

    with pytest.raises(DomainError, match="trùng ô"):
        spreadsheets.read_questions_xlsx(sheet_with_cells(parts(), duplicate_cell))

    def duplicate_row(sheet):
        data = sheet.find(f"{{{MAIN}}}sheetData")
        data.append(ET.fromstring(ET.tostring(data[1])))

    with pytest.raises(DomainError, match="số dòng"):
        spreadsheets.read_questions_xlsx(sheet_with_cells(parts(), duplicate_row))


@pytest.mark.parametrize("target", ["https://outside.invalid/x", "../private.xml", "C:\\secret"])
def test_external_or_traversing_relationships_are_rejected(target):
    entries = parts()
    relations = ET.fromstring(entries["xl/_rels/workbook.xml.rels"])
    ET.SubElement(
        relations,
        f"{{{REL}}}Relationship",
        {
            "Id": "bad",
            "Type": f"{DOC_REL}/hyperlink",
            "Target": target,
            "TargetMode": "External" if target.startswith("https") else "Internal",
        },
    )
    entries["xl/_rels/workbook.xml.rels"] = ET.tostring(relations)
    with pytest.raises(DomainError, match="quan hệ ngoài tệp"):
        spreadsheets.read_questions_xlsx(package(entries))


@pytest.mark.parametrize("name", ["../outside.xml", "/tmp/outside.xml", "xl\\outside.xml"])
def test_unsafe_archive_paths_are_rejected_without_extraction(name):
    entries = parts()
    entries[name] = b"not extracted"
    with pytest.raises(DomainError, match="đường dẫn"):
        spreadsheets.read_questions_xlsx(package(entries))


def test_archive_duplicate_entries_and_expansion_limit_are_rejected():
    output = io.BytesIO()
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            archive.writestr("same", "one")
            archive.writestr("same", "two")
    with pytest.raises(DomainError, match="trùng đường dẫn"):
        spreadsheets.read_questions_xlsx(output.getvalue())
    entries = parts()
    entries["large.xml"] = b" " * (spreadsheets.MAX_XML_BYTES + 1)
    with pytest.raises(DomainError, match="giải nén"):
        spreadsheets.read_questions_xlsx(package(entries))


def test_multiple_worksheets_macro_packages_and_xml_entities_are_rejected():
    entries = parts()
    workbook = ET.fromstring(entries["xl/workbook.xml"])
    sheets = workbook.find(f"{{{MAIN}}}sheets")
    sheets.append(ET.fromstring(ET.tostring(sheets[0])))
    entries["xl/workbook.xml"] = ET.tostring(workbook)
    with pytest.raises(DomainError, match="một worksheet"):
        spreadsheets.read_questions_xlsx(package(entries))
    entries = parts()
    entries["xl/vbaProject.bin"] = b"inert synthetic bytes"
    with pytest.raises(DomainError, match="macro"):
        spreadsheets.read_questions_xlsx(package(entries))
    entries = parts()
    entries["xl/workbook.xml"] = b'<!DOCTYPE x [<!ENTITY e "content">]><x>&e;</x>'
    with pytest.raises(DomainError, match="DTD"):
        spreadsheets.read_questions_xlsx(package(entries))


@pytest.mark.parametrize(
    "kind,value", [("s", "99999"), ("n", "NaN"), ("n", "1e1000000"), ("e", "#REF!")]
)
def test_invalid_shared_values_nonfinite_or_extreme_numbers_and_error_cells_are_rejected(
    kind, value
):
    def update(sheet):
        cell = sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[1][5]
        cell.clear()
        cell.attrib.update({"r": "F2", "t": kind})
        ET.SubElement(cell, f"{{{MAIN}}}v").text = value

    with pytest.raises(DomainError):
        spreadsheets.read_questions_xlsx(sheet_with_cells(parts(), update))


def test_input_export_and_row_limits_never_truncate_content():
    with pytest.raises(DomainError, match="5 MB"):
        spreadsheets.read_questions_xlsx(b"x" * (spreadsheets.MAX_XLSX_BYTES + 1))
    with pytest.raises(DomainError, match="1.000"):
        spreadsheets.questions_xlsx_bytes([question()] * 1001)
    with pytest.raises(DomainError, match="ô quá dài"):
        spreadsheets.questions_xlsx_bytes([question(notes="x" * 32768)])
    with pytest.raises(DomainError, match="ký tự XML"):
        spreadsheets.questions_xlsx_bytes([question(notes="unsafe\x00")])
    with pytest.raises(DomainError, match="tám cột"):
        spreadsheets.questions_xlsx_bytes([{**question(), "expected_answer": "wrong alias"}])

    def update(sheet):
        row = sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[1]
        row.set("r", "1002")

    with pytest.raises(DomainError, match="1.000"):
        spreadsheets.read_questions_xlsx(sheet_with_cells(parts(), update))


@pytest.mark.parametrize("content", [b"", b"not a zip", b"PK\x03\x04invalid"])
def test_invalid_files_fail_with_safe_domain_errors(content):
    with pytest.raises(DomainError, match="XLSX"):
        spreadsheets.read_questions_xlsx(content)


@pytest.mark.parametrize("attribute", ["shared_index", "row_number"])
def test_extremely_long_numeric_coordinates_fail_as_domain_errors(attribute):
    entries = parts()
    entries["xl/sharedStrings.xml"] = f'<sst xmlns="{MAIN}"><si><t>text</t></si></sst>'.encode()

    def update(sheet):
        row = sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[1]
        if attribute == "row_number":
            row.set("r", "9" * 5000)
        else:
            cell = row[0]
            cell.clear()
            cell.attrib.update({"r": "A2", "t": "s"})
            ET.SubElement(cell, f"{{{MAIN}}}v").text = "9" * 5000

    with pytest.raises(DomainError):
        spreadsheets.read_questions_xlsx(sheet_with_cells(entries, update))


def test_excel_utf16_cell_limit_is_enforced_for_non_bmp_characters():
    with pytest.raises(DomainError, match="ô quá dài"):
        spreadsheets.questions_xlsx_bytes([question(notes="🧠" * 16384)])


def test_utf16_dtd_and_unpaired_ooxml_surrogates_are_rejected():
    entries = parts()
    entries["xl/workbook.xml"] = '<!DOCTYPE x [<!ENTITY e "content">]><x>&e;</x>'.encode("utf-16")
    with pytest.raises(DomainError):
        spreadsheets.read_questions_xlsx(package(entries))

    def update(sheet):
        row = sheet.findall(f"{{{MAIN}}}sheetData/{{{MAIN}}}row")[1]
        row[2].find(f"{{{MAIN}}}is/{{{MAIN}}}t").text = "_xD800_"

    with pytest.raises(DomainError, match="Unicode"):
        spreadsheets.read_questions_xlsx(sheet_with_cells(parts(), update))
