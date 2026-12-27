"""Bounded, inert OOXML spreadsheets for the official eight-column dataset.

Only one worksheet is accepted. Formulas, macros, external relationships and
unsupported cell types are rejected rather than evaluated or silently ignored.
The reader returns raw text cells for the existing dataset validation workflow.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
import io
from pathlib import PurePosixPath
import re
from typing import Any
import xml.etree.ElementTree as ET
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo
from zlib import error as ZlibError

from app.core.exceptions import DomainError
from app.evaluation.dataset_loader import CSV_COLUMNS

MAX_XLSX_BYTES = 5 * 1024 * 1024
MAX_XML_BYTES = 12 * 1024 * 1024
MAX_QUESTIONS = 1000
MAX_CELL_CHARACTERS = 32767
_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
_REL = "http://schemas.openxmlformats.org/package/2006/relationships"
_DOC_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
_TYPES = "http://schemas.openxmlformats.org/package/2006/content-types"
_CELL = re.compile(r"([A-H])([1-9][0-9]{0,6})")
_ESCAPE = re.compile(r"_x([0-9a-fA-F]{4})_")


def _invalid(message: str) -> DomainError:
    return DomainError(f"XLSX không hợp lệ: {message}")


def _xml(content: bytes) -> ET.Element:
    try:
        text = content.decode("utf-8-sig")
        if "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper():
            raise _invalid("không cho phép DTD hoặc entity.")
        return ET.fromstring(text)
    except (UnicodeError, ET.ParseError, ValueError):
        raise _invalid("không đọc được cấu trúc XML.") from None


def _safe_name(name: str) -> bool:
    path = PurePosixPath(name)
    return bool(
        name
        and len(name) <= 255
        and not path.is_absolute()
        and "\\" not in name
        and ":" not in name
        and "\x00" not in name
        and ".." not in path.parts
        and "." not in name.split("/")
    )


def _package(content: bytes) -> dict[str, bytes]:
    if not content or len(content) > MAX_XLSX_BYTES:
        raise _invalid("tệp phải có nội dung và không vượt quá 5 MB.")
    try:
        with ZipFile(io.BytesIO(content)) as archive:
            infos = archive.infolist()
            if len(infos) > 128 or len({item.filename for item in infos}) != len(infos):
                raise _invalid("quá nhiều thành phần hoặc trùng đường dẫn trong tệp.")
            if sum(item.file_size for item in infos) > MAX_XML_BYTES:
                raise _invalid("nội dung giải nén vượt giới hạn 12 MB.")
            parts: dict[str, bytes] = {}
            for item in infos:
                if not _safe_name(item.filename) or item.orig_filename != item.filename:
                    raise _invalid("đường dẫn thành phần không an toàn.")
                if item.flag_bits & 1 or item.compress_type not in {ZIP_STORED, ZIP_DEFLATED}:
                    raise _invalid("không hỗ trợ tệp mã hóa hoặc kiểu nén này.")
                lower = item.filename.casefold()
                if "vbaproject" in lower or lower.startswith(
                    ("xl/externallinks/", "xl/embeddings/")
                ):
                    raise _invalid("không hỗ trợ macro, external link hoặc đối tượng nhúng.")
                if item.is_dir():
                    continue
                # ZipFile checks CRC; no archive member is extracted to disk.
                parts[item.filename] = archive.read(item)
    except (
        BadZipFile,
        OSError,
        RuntimeError,
        NotImplementedError,
        ValueError,
        EOFError,
        ZlibError,
    ):
        raise _invalid("chọn workbook XLSX không mã hóa.") from None
    required = {
        "[Content_Types].xml",
        "_rels/.rels",
        "xl/workbook.xml",
        "xl/_rels/workbook.xml.rels",
    }
    if not required.issubset(parts):
        raise _invalid("thiếu cấu trúc workbook tiêu chuẩn.")
    types = _xml(parts["[Content_Types].xml"])
    if types.tag != f"{{{_TYPES}}}Types" or any(
        "macroenabled" in element.get("ContentType", "").casefold() for element in types
    ):
        raise _invalid("không hỗ trợ workbook chứa macro.")
    for name, value in parts.items():
        if name.endswith(".rels"):
            _relationships(value)
    return parts


def _relationships(content: bytes) -> dict[str, tuple[str, str]]:
    root = _xml(content)
    if root.tag != f"{{{_REL}}}Relationships":
        raise _invalid("relationships không hợp lệ.")
    relationships: dict[str, tuple[str, str]] = {}
    for element in root:
        identifier = element.get("Id", "")
        target = element.get("Target", "")
        if (
            element.tag != f"{{{_REL}}}Relationship"
            or not identifier
            or identifier in relationships
            or element.get("TargetMode", "Internal") != "Internal"
            or not _safe_name(target.lstrip("/"))
            or "?" in target
            or "#" in target
        ):
            raise _invalid("không cho phép quan hệ ngoài tệp, trùng hoặc không an toàn.")
        relationships[identifier] = (element.get("Type", ""), target)
    return relationships


def _text(element: ET.Element) -> str:
    """Read visible plain/rich strings without concatenating phonetic annotations."""
    pieces: list[str] = []
    for child in element:
        if child.tag == f"{{{_MAIN}}}t":
            pieces.append(child.text or "")
        elif child.tag == f"{{{_MAIN}}}r":
            pieces.extend(item.text or "" for item in child.findall(f"{{{_MAIN}}}t"))
    return _decode_text("".join(pieces))


def _decode_text(value: str) -> str:
    """Decode OOXML escapes once; escaped underscores remain literal."""
    text = _ESCAPE.sub(lambda match: chr(int(match.group(1), 16)), value)
    try:
        text = text.encode("utf-16", "surrogatepass").decode("utf-16")
    except UnicodeError:
        raise _invalid("escape Unicode không hợp lệ.") from None
    if any(
        (ord(char) < 32 and char not in "\t\n\r") or ord(char) in {0xFFFE, 0xFFFF} for char in text
    ):
        raise _invalid("văn bản chứa ký tự điều khiển không được hỗ trợ.")
    return text


def _cell_value(cell: ET.Element, shared: list[str]) -> str:
    if cell.find(f"{{{_MAIN}}}f") is not None:
        raise _invalid("không nhập công thức; hãy dán giá trị hoặc văn bản thuần.")
    kind = cell.get("t", "n")
    value = cell.findtext(f"{{{_MAIN}}}v", "")
    if kind == "inlineStr":
        inline = cell.find(f"{{{_MAIN}}}is")
        result = _text(inline) if inline is not None else ""
    elif kind == "s":
        if len(value) > 5 or not value.isdecimal() or int(value) >= len(shared):
            raise _invalid("tham chiếu shared string không tồn tại.")
        result = shared[int(value)]
    elif kind == "str":
        result = _decode_text(value)
    elif kind == "n":
        result = ""
        if value:
            try:
                if len(value) > 64:
                    raise InvalidOperation
                number = Decimal(value)
                if not number.is_finite() or abs(number.as_tuple().exponent) > 30:
                    raise InvalidOperation
                result = format(number, "f")
                if "." in result:
                    result = result.rstrip("0").rstrip(".")
            except (InvalidOperation, ValueError):
                raise _invalid("giá trị số không được hỗ trợ.") from None
    else:
        raise _invalid("ô phải chứa văn bản hoặc số; không hỗ trợ lỗi/ngày/boolean.")
    if len(result.encode("utf-16-le")) // 2 > MAX_CELL_CHARACTERS:
        raise _invalid("một ô vượt quá 32.767 ký tự.")
    return result


def read_questions_xlsx(content: bytes, *, columns=CSV_COLUMNS) -> list[dict[str, str]]:
    """Read exactly one inert worksheet with the official eight column names."""
    parts = _package(content)
    roots = _relationships(parts["_rels/.rels"])
    if not any(
        kind == f"{_DOC_REL}/officeDocument" and target.lstrip("/") == "xl/workbook.xml"
        for kind, target in roots.values()
    ):
        raise _invalid("không tìm thấy workbook gốc.")
    workbook = _xml(parts["xl/workbook.xml"])
    if workbook.tag != f"{{{_MAIN}}}workbook":
        raise _invalid("namespace workbook không được hỗ trợ.")
    sheets = workbook.findall(f"{{{_MAIN}}}sheets/{{{_MAIN}}}sheet")
    if len(sheets) != 1:
        raise _invalid("chỉ hỗ trợ một worksheet, không bỏ qua sheet khác.")
    relationship = _relationships(parts["xl/_rels/workbook.xml.rels"]).get(
        sheets[0].get(f"{{{_DOC_REL}}}id", "")
    )
    if relationship is None or relationship[0] != f"{_DOC_REL}/worksheet":
        raise _invalid("worksheet không tồn tại.")
    target = relationship[1]
    sheet_path = target.lstrip("/") if target.startswith("/") else f"xl/{target}"
    if not sheet_path.startswith("xl/worksheets/") or sheet_path not in parts:
        raise _invalid("đường dẫn worksheet không được hỗ trợ.")
    shared: list[str] = []
    if "xl/sharedStrings.xml" in parts:
        strings = _xml(parts["xl/sharedStrings.xml"])
        if strings.tag != f"{{{_MAIN}}}sst":
            raise _invalid("shared strings không hợp lệ.")
        shared = [_text(item) for item in strings.findall(f"{{{_MAIN}}}si")]
        if len(shared) > (MAX_QUESTIONS + 1) * len(columns):
            raise _invalid("quá nhiều shared strings.")
    sheet = _xml(parts[sheet_path])
    if sheet.tag != f"{{{_MAIN}}}worksheet":
        raise _invalid("worksheet không hợp lệ.")
    header: list[str] | None = None
    records: list[dict[str, str]] = []
    previous_row = 0
    for row in sheet.findall(f"{{{_MAIN}}}sheetData/{{{_MAIN}}}row"):
        index = row.get("r", str(previous_row + 1))
        if (
            len(index) > 4
            or not index.isdecimal()
            or not previous_row < int(index) <= MAX_QUESTIONS + 1
        ):
            raise _invalid("số dòng trùng, sai thứ tự hoặc vượt giới hạn 1.000 câu hỏi.")
        row_number = int(index)
        previous_row = row_number
        values = [""] * len(columns)
        occupied: set[int] = set()
        for cell in row.findall(f"{{{_MAIN}}}c"):
            reference = _CELL.fullmatch(cell.get("r", ""))
            if reference is None or int(reference.group(2)) != row_number:
                raise _invalid("tham chiếu ô sai dòng hoặc vượt tám cột A–H.")
            column = ord(reference.group(1)) - ord("A")
            if column in occupied:
                raise _invalid("trùng ô trong worksheet.")
            occupied.add(column)
            values[column] = _cell_value(cell, shared)
        if header is None:
            if row_number != 1 or len(occupied) != len(columns):
                raise _invalid("dòng đầu phải chứa đủ tám tên cột.")
            if len(set(values)) != len(columns) or set(values) != set(columns):
                raise _invalid("phải dùng đúng tám cột chính thức, không trùng hoặc đổi tên.")
            header = values
        elif any(value != "" for value in values):
            records.append(dict(zip(header, values, strict=True)))
    if header is None:
        raise _invalid("thiếu dòng tiêu đề.")
    return records


def questions_xlsx_bytes(rows: list[dict[str, Any]], *, columns=CSV_COLUMNS) -> bytes:
    """Export deterministic, formula-free XLSX; all cells are explicit strings."""
    if len(rows) > MAX_QUESTIONS or any(set(row) != set(columns) for row in rows):
        raise _invalid("bộ dữ liệu phải có đúng tám cột và tối đa 1.000 câu hỏi.")
    worksheet = ET.Element(f"{{{_MAIN}}}worksheet")
    data = ET.SubElement(worksheet, f"{{{_MAIN}}}sheetData")
    matrix = [list(columns)] + [
        ["" if row[column] is None else str(row[column]) for column in columns] for row in rows
    ]
    for row_number, values in enumerate(matrix, 1):
        row = ET.SubElement(data, f"{{{_MAIN}}}row", {"r": str(row_number)})
        for column, value in enumerate(values):
            if (
                any(
                    (ord(char) < 32 and char not in "\t\n\r")
                    or 0xD800 <= ord(char) <= 0xDFFF
                    or ord(char) in {0xFFFE, 0xFFFF}
                    for char in value
                )
                or len(value.encode("utf-16-le")) // 2 > MAX_CELL_CHARACTERS
            ):
                raise _invalid("ô quá dài hoặc chứa ký tự XML không hợp lệ.")
            cell = ET.SubElement(
                row,
                f"{{{_MAIN}}}c",
                {
                    "r": f"{chr(65 + column)}{row_number}",
                    "t": "inlineStr",
                },
            )
            text = ET.SubElement(ET.SubElement(cell, f"{{{_MAIN}}}is"), f"{{{_MAIN}}}t")
            text.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
            text.text = _ESCAPE.sub(lambda match: "_x005F_" + match.group(0)[1:], value).replace(
                "\r",
                "_x000D_",
            )
    workbook = ET.Element(f"{{{_MAIN}}}workbook")
    sheets = ET.SubElement(workbook, f"{{{_MAIN}}}sheets")
    ET.SubElement(
        sheets,
        f"{{{_MAIN}}}sheet",
        {
            "name": "questions",
            "sheetId": "1",
            f"{{{_DOC_REL}}}id": "rId1",
        },
    )
    relationships = ET.Element(f"{{{_REL}}}Relationships")
    ET.SubElement(
        relationships,
        f"{{{_REL}}}Relationship",
        {
            "Id": "rId1",
            "Type": f"{_DOC_REL}/worksheet",
            "Target": "worksheets/sheet1.xml",
        },
    )
    root_rels = ET.Element(f"{{{_REL}}}Relationships")
    ET.SubElement(
        root_rels,
        f"{{{_REL}}}Relationship",
        {
            "Id": "rId1",
            "Type": f"{_DOC_REL}/officeDocument",
            "Target": "xl/workbook.xml",
        },
    )
    types = ET.Element(f"{{{_TYPES}}}Types")
    for extension, content_type in (
        ("rels", "application/vnd.openxmlformats-package.relationships+xml"),
        ("xml", "application/xml"),
    ):
        ET.SubElement(
            types, f"{{{_TYPES}}}Default", {"Extension": extension, "ContentType": content_type}
        )
    for path, content_type in (
        (
            "/xl/workbook.xml",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
        ),
        (
            "/xl/worksheets/sheet1.xml",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml",
        ),
    ):
        ET.SubElement(
            types, f"{{{_TYPES}}}Override", {"PartName": path, "ContentType": content_type}
        )
    elements = {
        "[Content_Types].xml": types,
        "_rels/.rels": root_rels,
        "xl/workbook.xml": workbook,
        "xl/_rels/workbook.xml.rels": relationships,
        "xl/worksheets/sheet1.xml": worksheet,
    }
    encoded = {
        name: ET.tostring(value, encoding="utf-8", xml_declaration=True)
        for name, value in elements.items()
    }
    if sum(map(len, encoded.values())) > MAX_XML_BYTES:
        raise _invalid("nội dung giải nén vượt giới hạn 12 MB.")
    output = io.BytesIO()
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
        for name, value in encoded.items():
            info = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = ZIP_DEFLATED
            archive.writestr(info, value)
    content = output.getvalue()
    if len(content) > MAX_XLSX_BYTES:
        raise _invalid("tệp xuất vượt quá 5 MB.")
    return content
