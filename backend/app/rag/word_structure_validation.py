"""Verify that a Word sidecar describes the exact frozen extraction snapshot."""

from hashlib import sha256
import re

from app.rag.schemas import DocumentPage
from app.rag.word_structure_schemas import WordStructureSidecar

_DOCX_ANCHOR = re.compile(
    r"word/document\.xml#body/(?:[A-Za-z][A-Za-z0-9]*\[[1-9][0-9]*\]/)*"
    r"(?:p|tr)\[[1-9][0-9]*\]"
)


def validate_word_structure(
    structure: WordStructureSidecar,
    pages: list[DocumentPage],
    document_id: str,
    *,
    source_sha256: str | None = None,
) -> None:
    """Reject identity, digest, position or text mismatches without re-extraction.

    A worker supplies its independently verified original digest. The indexer
    checks segment consistency before storage; its Word loader already verifies
    the source file during extraction. This helper never creates page numbers.
    """
    if (
        not isinstance(structure, WordStructureSidecar)
        or structure.document_id != document_id
        or re.fullmatch(r"[0-9a-f]{64}", structure.source_sha256) is None
        or (source_sha256 is not None and structure.source_sha256 != source_sha256)
        or len(structure.segments) != len(pages)
    ):
        raise ValueError("Word structure does not match its indexed document")
    offset = 0
    anchors: set[str] = set()
    for ordinal, (page, metadata) in enumerate(zip(pages, structure.segments, strict=True), 1):
        anchor_valid = (
            (
                metadata.part_name == "word/document.xml"
                and _DOCX_ANCHOR.fullmatch(metadata.anchor) is not None
            )
            if structure.structure_kind == "DOCX_XML"
            else (
                metadata.part_name == "legacy-text"
                and metadata.anchor == f"legacy-text#segment-{ordinal}"
            )
        )
        if (
            page.document_id != document_id
            or metadata.document_id != document_id
            or page.page_number != ordinal
            or metadata.segment_number != ordinal
            or metadata.content_hash != sha256(page.text.encode("utf-8")).hexdigest()
            or metadata.source_start != offset
            or metadata.source_end != offset + len(page.text)
            or metadata.page_number is not None
            or not anchor_valid
            or metadata.anchor in anchors
        ):
            raise ValueError("Word structure does not match its frozen source segments")
        anchors.add(metadata.anchor)
        offset += len(page.text) + 1
