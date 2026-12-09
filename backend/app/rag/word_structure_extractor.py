"""Describe the same Word extraction pass with versioned, truthful source anchors."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from hashlib import sha256
from pathlib import PurePosixPath
import re
import xml.etree.ElementTree as ET
from zipfile import BadZipFile, ZipFile

from app.core.exceptions import DomainError
from app.rag.schemas import DocumentPage
from app.rag.word_structure_schemas import (
    WordAuxiliaryPart,
    WordListMetadata,
    WordSegmentMetadata,
    WordStructureSidecar,
    WordTableCellMetadata,
    WordTableMetadata,
    WordTableRowMetadata,
)
from app.services.document_converter import WordDocumentConverter

_NAMESPACES = (
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "http://purl.oclc.org/ooxml/wordprocessingml/main",
)
_REL_NAMESPACES = (
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "http://purl.oclc.org/ooxml/officeDocument/relationships",
)
_WRAPPERS = {"sdt", "sdtContent", "customXml", "ins"}
_MAIN_PART = "word/document.xml"


def _tag(element: ET.Element) -> str:
    for namespace in _NAMESPACES:
        prefix = f"{{{namespace}}}"
        if element.tag.startswith(prefix):
            return element.tag[len(prefix) :]
    return ""


def _child(element: ET.Element | None, name: str) -> ET.Element | None:
    return (
        next((item for item in element if _tag(item) == name), None)
        if element is not None
        else None
    )


def _attribute(element: ET.Element | None, name: str = "val") -> str:
    if element is not None:
        for namespace in _NAMESPACES:
            value = element.get(f"{{{namespace}}}{name}")
            if value is not None:
                return value
    return ""


def _integer(value: str, minimum: int = 0, maximum: int = 1_000_000) -> int | None:
    if not value or len(value) > 8 or not value.isascii() or not value.lstrip("-").isdigit():
        return None
    number = int(value)
    return number if minimum <= number <= maximum else None


def _rows(table: ET.Element) -> Iterator[ET.Element]:
    for element in table:
        if _tag(element) == "tr":
            yield element
        elif _tag(element) in _WRAPPERS:
            yield from _rows(element)


def _paths(root: ET.Element) -> dict[ET.Element, str]:
    """Use original XML sibling positions, including blank/deleted elements."""
    result = {root: "body"}
    pending = [root]
    while pending:
        parent = pending.pop()
        counts: dict[str, int] = {}
        for element in parent:
            name = element.tag.rsplit("}", 1)[-1]
            counts[name] = counts.get(name, 0) + 1
            result[element] = f"{result[parent]}/{name}[{counts[name]}]"
            pending.append(element)
    return result


class WordStructureExtractor:
    """Build metadata from captured native/OCR text without extracting it again.

    Each instance belongs to one loader call. Body text remains exclusively in
    the established DocumentPage objects; metadata never supplies guessed pages.
    """

    def __init__(self, document_id: str, document_name: str, source_sha256: str) -> None:
        self.document_id = document_id
        self.document_name = document_name
        self.source_sha256 = source_sha256

    def _sidecar(self, kind: str, **values: object) -> WordStructureSidecar:
        return WordStructureSidecar(
            document_id=self.document_id,
            document_name=self.document_name,
            source_sha256=self.source_sha256,
            structure_kind=kind,
            **values,
        )

    def extract_legacy(self, pages: list[DocumentPage]) -> WordStructureSidecar:
        """Describe UTF-8 DOC text without claiming recovered XML structure."""
        segments: list[WordSegmentMetadata] = []
        offset = 0
        for page in pages:
            segments.append(
                WordSegmentMetadata(
                    document_id=self.document_id,
                    segment_number=page.page_number,
                    anchor=f"legacy-text#segment-{page.page_number}",
                    part_name="legacy-text",
                    source_start=offset,
                    source_end=offset + len(page.text),
                    content_hash=sha256(page.text.encode("utf-8")).hexdigest(),
                )
            )
            offset += len(page.text) + 1
        return self._sidecar(
            "LEGACY_TEXT",
            segments=segments,
            warnings=[
                "Legacy DOC text does not expose verified headings, table grids or physical pages.",
            ],
        )

    @staticmethod
    def _optional_xml(archive: ZipFile, name: str, warnings: list[str]) -> ET.Element | None:
        if name not in archive.namelist():
            return None
        try:
            return WordDocumentConverter._read_xml(archive, name)
        except (DomainError, OSError, ValueError, KeyError, ET.ParseError, BadZipFile):
            warnings.append(f"Unsupported or invalid auxiliary XML part: {name}.")
            return None

    @staticmethod
    def _properties(paragraph: ET.Element, styles: dict[str, ET.Element]) -> list[ET.Element]:
        direct = _child(paragraph, "pPr")
        result = [direct] if direct is not None else []
        identity = _attribute(_child(direct, "pStyle"))
        visited: set[str] = set()
        # Word has nine outline/list levels; the larger inheritance bound also
        # accommodates several custom styles while stopping cyclic definitions.
        for _ in range(32):
            if identity in visited or identity not in styles:
                break
            visited.add(identity)
            style = styles[identity]
            properties = _child(style, "pPr")
            if properties is not None:
                result.append(properties)
            identity = _attribute(_child(style, "basedOn"))
        return result

    @staticmethod
    def _heading_level(paragraph: ET.Element, properties: list[ET.Element]) -> int | None:
        for item in properties:
            outline = _child(item, "outlineLvl")
            if outline is not None:
                level = _integer(_attribute(outline), maximum=8)
                return level + 1 if level is not None else None
        # The built-in style ID is meaningful even when an otherwise valid,
        # minimal DOCX omits the optional styles part.
        identity = _attribute(_child(_child(paragraph, "pPr"), "pStyle"))
        match = re.fullmatch(r"Heading\s*([1-9])", identity, re.IGNORECASE)
        return int(match.group(1)) if match else None

    @staticmethod
    def _list_metadata(
        properties: list[ET.Element], numbering: ET.Element | None
    ) -> WordListMetadata | None:
        number_properties = [_child(item, "numPr") for item in properties]
        identity = next(
            (
                _attribute(_child(item, "numId"))
                for item in number_properties
                if _child(item, "numId") is not None
            ),
            "",
        )
        if not identity or identity == "0":
            return None
        raw_level = next(
            (
                _attribute(_child(item, "ilvl"))
                for item in number_properties
                if _child(item, "ilvl") is not None
            ),
            "0",
        )
        level = _integer(raw_level, maximum=8)
        if level is None:
            return None
        result = WordListMetadata(numbering_id=identity, level=level)
        if numbering is None:
            return result
        number = next(
            (
                item
                for item in numbering
                if _tag(item) == "num" and _attribute(item, "numId") == identity
            ),
            None,
        )
        abstract_id = _attribute(_child(number, "abstractNumId"))
        abstract = next(
            (
                item
                for item in numbering
                if _tag(item) == "abstractNum" and _attribute(item, "abstractNumId") == abstract_id
            ),
            None,
        )
        definition = (
            next(
                (
                    item
                    for item in abstract
                    if _tag(item) == "lvl" and _attribute(item, "ilvl") == str(level)
                ),
                None,
            )
            if abstract is not None
            else None
        )
        override = (
            next(
                (
                    item
                    for item in number
                    if _tag(item) == "lvlOverride" and _attribute(item, "ilvl") == str(level)
                ),
                None,
            )
            if number is not None
            else None
        )
        override_level = _child(override, "lvl")
        if override_level is not None:
            definition = override_level
        if definition is not None:
            result.number_format = _attribute(_child(definition, "numFmt")) or None
            result.label_template = _attribute(_child(definition, "lvlText")) or None
            result.start = _integer(_attribute(_child(definition, "start")), minimum=-1_000_000)
        start_override = _child(override, "startOverride")
        if start_override is not None:
            result.start = _integer(_attribute(start_override), minimum=-1_000_000)
        return result

    @staticmethod
    def _is_header(row: ET.Element) -> bool:
        value = _child(_child(row, "trPr"), "tblHeader")
        return value is not None and _attribute(value).lower() not in {"0", "false", "off"}

    @staticmethod
    def _cells(
        row: ET.Element,
        captured: dict[ET.Element, str],
        paths: dict[ET.Element, str],
        paragraphs: dict[ET.Element, int],
    ) -> list[WordTableCellMetadata]:
        raw_start = _attribute(_child(_child(row, "trPr"), "gridBefore"))
        column = _integer(raw_start, maximum=4096) if raw_start else 0
        if column is None:
            raise ValueError("Unsupported Word table grid")
        cells: list[WordTableCellMetadata] = []
        for cell in row:
            if _tag(cell) != "tc":
                continue
            properties = _child(cell, "tcPr")
            raw_span = _attribute(_child(properties, "gridSpan"))
            span = _integer(raw_span, minimum=1, maximum=1024) if raw_span else 1
            if span is None or column + span > 4096:
                raise ValueError("Unsupported Word table grid")
            merge = _child(properties, "vMerge")
            vertical = (
                None
                if merge is None
                else ("restart" if _attribute(merge) == "restart" else "continue")
            )
            cells.append(
                WordTableCellMetadata(
                    anchor=f"{_MAIN_PART}#{paths[cell]}",
                    column_index=column,
                    column_span=span,
                    text=captured.get(cell, ""),
                    vertical_merge=vertical,
                    paragraph_indices=[
                        paragraphs[item] for item in cell.iter() if item in paragraphs
                    ],
                )
            )
            column += span
        return cells

    def extract_docx(
        self,
        *,
        archive: ZipFile,
        body: ET.Element,
        pages: list[DocumentPage],
        source_elements: list[ET.Element],
        captured: dict[ET.Element, str],
        auxiliary_reader: Callable[[ET.Element], str],
    ) -> WordStructureSidecar:
        """Describe exact captured segments, table grids, headings and list styles."""
        if len(pages) != len(source_elements):
            raise ValueError("Word source elements do not match extracted segments")
        warnings: list[str] = []
        paths = _paths(body)
        paragraphs = {
            element: index
            for index, element in enumerate(
                (item for item in body.iter() if _tag(item) == "p"),
            )
        }
        styles_xml = self._optional_xml(archive, "word/styles.xml", warnings)
        styles = (
            {_attribute(item, "styleId"): item for item in styles_xml if _tag(item) == "style"}
            if styles_xml is not None
            else {}
        )
        numbering = self._optional_xml(archive, "word/numbering.xml", warnings)
        parents = {child: parent for parent in body.iter() for child in parent}
        table_indices = {
            table: index
            for index, table in enumerate(
                (item for item in body.iter() if _tag(item) == "tbl"),
            )
        }
        tables: list[WordTableMetadata] = []
        row_information: dict[ET.Element, tuple[int, int, bool, list[WordTableCellMetadata]]] = {}
        for table, table_index in table_indices.items():
            rows = [row for row in _rows(table) if row in captured]
            if not rows:
                continue
            parent = parents.get(table)
            while parent is not None and parent not in table_indices:
                parent = parents.get(parent)
            table_metadata = WordTableMetadata(
                table_index=table_index,
                anchor=f"{_MAIN_PART}#{paths[table]}",
                parent_table_index=table_indices[parent] if parent is not None else None,
            )
            try:
                if sum(1 for row in rows for cell in row if _tag(cell) == "tc") > 20_000:
                    raise ValueError("Unsupported Word table grid")
                cells = {row: self._cells(row, captured, paths, paragraphs) for row in rows}
            except ValueError:
                table_metadata.grid_complete = False
                warnings.append(
                    f"Table {table_index} grid exceeds metadata bounds; body text is unchanged."
                )
                cells = {row: [] for row in rows}
            headers: dict[int, list[str]] = {}
            for row in rows:
                if self._is_header(row):
                    for cell in cells[row]:
                        for column in range(
                            cell.column_index, cell.column_index + cell.column_span
                        ):
                            if cell.text and cell.text not in headers.setdefault(column, []):
                                headers[column].append(cell.text)
            for row_index, row in enumerate(rows):
                for cell in cells[row]:
                    labels: list[str] = []
                    for column in range(cell.column_index, cell.column_index + cell.column_span):
                        labels.extend(
                            label for label in headers.get(column, []) if label not in labels
                        )
                    cell.header_text = " / ".join(labels) or None
                row_information[row] = (table_index, row_index, self._is_header(row), cells[row])
                table_metadata.rows.append(
                    WordTableRowMetadata(
                        row_index=row_index,
                        anchor=f"{_MAIN_PART}#{paths[row]}",
                        is_header=self._is_header(row),
                        cells=cells[row],
                    )
                )
            tables.append(table_metadata)
        heading_stack: list[tuple[int, str]] = []
        segments: list[WordSegmentMetadata] = []
        offset = 0
        for page, element in zip(pages, source_elements, strict=True):
            if captured.get(element) != page.text:
                raise ValueError("Word source text differs from its captured structure")
            metadata = WordSegmentMetadata(
                document_id=self.document_id,
                segment_number=page.page_number,
                anchor=f"{_MAIN_PART}#{paths[element]}",
                part_name=_MAIN_PART,
                source_start=offset,
                source_end=offset + len(page.text),
                content_hash=sha256(page.text.encode("utf-8")).hexdigest(),
            )
            if _tag(element) == "p":
                properties = self._properties(element, styles)
                level = self._heading_level(element, properties)
                metadata.paragraph_index = paragraphs[element]
                metadata.heading_level = level
                metadata.list_metadata = self._list_metadata(properties, numbering)
                if level is not None:
                    heading_stack = [item for item in heading_stack if item[0] < level]
                    heading_stack.append((level, page.text.strip()))
            elif element in row_information:
                (
                    metadata.table_index,
                    metadata.row_index,
                    metadata.is_table_header,
                    metadata.cells,
                ) = row_information[element]
            metadata.heading_path = [title for _, title in heading_stack]
            metadata.section_title = metadata.heading_path[-1] if metadata.heading_path else None
            segments.append(metadata)
            offset += len(page.text) + 1
        auxiliary = self._auxiliary_parts(archive, body, paths, auxiliary_reader, warnings)
        return self._sidecar(
            "DOCX_XML",
            segments=segments,
            tables=tables,
            auxiliary_parts=auxiliary,
            warnings=warnings,
        )

    def _auxiliary_parts(
        self,
        archive: ZipFile,
        body: ET.Element,
        paths: dict[ET.Element, str],
        reader: Callable[[ET.Element], str],
        warnings: list[str],
    ) -> list[WordAuxiliaryPart]:
        """Read referenced native headers/footers without adding them to RAG text."""
        relations = self._optional_xml(archive, "word/_rels/document.xml.rels", warnings)
        if relations is None:
            return []
        links = {item.get("Id", ""): item for item in relations}
        parts: dict[str, WordAuxiliaryPart] = {}
        total_characters = 0
        for element in body.iter():
            tag = _tag(element)
            if tag not in {"headerReference", "footerReference"}:
                continue
            identifier = next(
                (
                    element.get(f"{{{namespace}}}id")
                    for namespace in _REL_NAMESPACES
                    if element.get(f"{{{namespace}}}id") is not None
                ),
                "",
            )
            relationship = links.get(identifier)
            kind = "HEADER" if tag == "headerReference" else "FOOTER"
            target = relationship.get("Target", "") if relationship is not None else ""
            part = target.lstrip("/") if target.startswith("/") else f"word/{target}"
            if (
                relationship is None
                or relationship.get("TargetMode", "Internal") != "Internal"
                or not relationship.get("Type", "").endswith("/" + kind.lower())
                or not part.startswith("word/")
                or ".." in PurePosixPath(part).parts
                or "\\" in part
                or ":" in part
                or not part.endswith(".xml")
            ):
                warnings.append(
                    "Unsupported header/footer relationship; no external content was read."
                )
                continue
            reference = f"{_MAIN_PART}#{paths[element]}"
            if part in parts:
                parts[part].reference_anchors.append(reference)
                continue
            if len(parts) >= 32:
                warnings.append("Header/footer metadata exceeds the 32-part limit.")
                break
            root = self._optional_xml(archive, part, warnings)
            if root is None or _tag(root) not in {"hdr", "ftr"}:
                warnings.append("Referenced header/footer XML was unavailable.")
                continue
            text = reader(root)
            total_characters += len(text)
            if total_characters > 2_000_000:
                warnings.append("Header/footer metadata exceeds the 2,000,000-character limit.")
                break
            parts[part] = WordAuxiliaryPart(
                part_name=part,
                kind=kind,
                anchor=f"{part}#root",
                text=text,
                content_hash=sha256(text.encode("utf-8")).hexdigest(),
                reference_anchors=[reference],
            )
        return list(parts.values())
