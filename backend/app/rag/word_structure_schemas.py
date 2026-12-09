"""Versioned Word source metadata, separate from the shared RAG domain objects."""

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class WordListMetadata(BaseModel):
    """Numbering properties from Word XML; labels never replace source text."""

    model_config = ConfigDict(extra="forbid")

    numbering_id: str
    level: int = Field(ge=0, le=8)
    number_format: str | None = None
    label_template: str | None = None
    start: int | None = None


class WordTableCellMetadata(BaseModel):
    """One original table cell and its position on the Word column grid."""

    model_config = ConfigDict(extra="forbid")

    anchor: str
    column_index: int = Field(ge=0)
    column_span: int = Field(default=1, ge=1)
    text: str
    header_text: str | None = None
    vertical_merge: Literal["restart", "continue"] | None = None
    paragraph_indices: list[int] = Field(default_factory=list)


class WordSegmentMetadata(BaseModel):
    """A locator for an existing DocumentPage logical Word segment.

    Offsets address ``'\\n'.join(page.text for page in pages)`` in Python Unicode
    characters. They are neither DOCX byte offsets nor physical page positions.
    ``page_number`` remains null until a controlled renderer supplies real pages.
    """

    model_config = ConfigDict(extra="forbid")

    document_id: str
    segment_number: int = Field(ge=1)
    anchor: str
    part_name: str
    paragraph_index: int | None = Field(default=None, ge=0)
    heading_level: int | None = Field(default=None, ge=1, le=9)
    section_title: str | None = None
    heading_path: list[str] = Field(default_factory=list)
    table_index: int | None = Field(default=None, ge=0)
    row_index: int | None = Field(default=None, ge=0)
    is_table_header: bool = False
    cells: list[WordTableCellMetadata] = Field(default_factory=list)
    list_metadata: WordListMetadata | None = None
    source_start: int = Field(ge=0)
    source_end: int = Field(ge=0)
    offset_unit: Literal["EXTRACTED_TEXT_CHARACTER"] = "EXTRACTED_TEXT_CHARACTER"
    content_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    page_number: None = None

    @model_validator(mode="after")
    def validate_span(self) -> Self:
        """Reject reversed spans rather than publishing an unusable citation."""
        if self.source_end < self.source_start:
            raise ValueError("Word source_end must not precede source_start")
        return self


class WordTableRowMetadata(BaseModel):
    """An original row, including rows of nested tables inside one segment."""

    model_config = ConfigDict(extra="forbid")

    row_index: int = Field(ge=0)
    anchor: str
    is_header: bool = False
    cells: list[WordTableCellMetadata] = Field(default_factory=list)


class WordTableMetadata(BaseModel):
    """A table grid with explicit nesting and original XML source coordinates."""

    model_config = ConfigDict(extra="forbid")

    table_index: int = Field(ge=0)
    anchor: str
    parent_table_index: int | None = Field(default=None, ge=0)
    grid_complete: bool = True
    rows: list[WordTableRowMetadata] = Field(default_factory=list)


class WordAuxiliaryPart(BaseModel):
    """Native header/footer text, kept separate from indexed body segments."""

    model_config = ConfigDict(extra="forbid")

    part_name: str
    kind: Literal["HEADER", "FOOTER"]
    anchor: str
    text: str
    content_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    reference_anchors: list[str] = Field(default_factory=list)


class WordStructureSidecar(BaseModel):
    """Request-local metadata pinned to the unchanged uploaded Word bytes."""

    model_config = ConfigDict(extra="forbid")

    document_id: str
    document_name: str
    source_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    extraction_version: Literal["word-structure-v1"] = "word-structure-v1"
    location_type: Literal["SEGMENT"] = "SEGMENT"
    structure_kind: Literal["DOCX_XML", "LEGACY_TEXT"]
    segments: list[WordSegmentMetadata] = Field(default_factory=list)
    tables: list[WordTableMetadata] = Field(default_factory=list)
    auxiliary_parts: list[WordAuxiliaryPart] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
