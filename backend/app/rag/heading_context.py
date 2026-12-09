"""Heading-aware page and segment enrichment for academic PDF and Word documents."""

from __future__ import annotations

import re

from app.rag.schemas import DocumentPage
from app.rag.word_structure_schemas import WordSegmentMetadata, WordStructureSidecar

HEADING_PREFIX_OPEN = "[Đề mục: "
HEADING_PREFIX_CLOSE = "]"

_SENTENCE_ENDINGS = (".", ",", ";", "!", "?")

_LEVEL1_RE = re.compile(
    r"^(?:#{1,2}\s+)?"
    r"(?:CHƯƠNG|Chương|CHAPTER|Chapter|PHẦN|Phần|PART|Part|BÀI|Bài|MODULE|Module)"
    r"\s+(?:[IVXLCDM]+|\d+)\b.{0,90}$"
)

_MARKDOWN_L2_RE = re.compile(r"^#{2,4}\s+\S.{1,90}$")
_DECIMAL_SECTION_RE = re.compile(r"^(?:Mục\s+|Section\s+)?\d+\.\d+(?:\.\d+)*\.?\s+\S.{1,90}$")
_ROMAN_OR_NUM_SECTION_RE = re.compile(
    r"^(?:[IVXLCDM]{1,6}|\d{1,2})\.\s+[A-ZÀÁẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬĐÈÉẺẼẸÊẾỀỂỄỆÌÍỈĨỊ"
    r"ÒÓỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢÙÚỦŨỤƯỨỪỬỮỰỲÝỶỸỴ]\S.{2,80}$"
)


def extract_heading_prefix(text: str) -> str | None:
    """Return the heading breadcrumb attached by enrich_pages_with_headings, if any."""
    stripped = text.lstrip()
    if not stripped.startswith(HEADING_PREFIX_OPEN):
        return None
    end_idx = stripped.find(f"{HEADING_PREFIX_CLOSE}\n")
    if end_idx == -1:
        end_idx = stripped.find(HEADING_PREFIX_CLOSE)
    if end_idx == -1:
        return None
    value = stripped[len(HEADING_PREFIX_OPEN) : end_idx].strip()
    return value or None


def _clean_heading_line(line: str) -> str:
    cleaned = re.sub(r"^#{1,4}\s+", "", line.strip()).rstrip(":").strip()
    return re.sub(r"\s+", " ", cleaned)


def _truncate_heading(path_text: str, max_chars: int) -> str:
    if len(path_text) <= max_chars:
        return path_text
    clipped = path_text[: max(1, max_chars - 1)].rstrip()
    return f"{clipped}…"


def _classify_heading_line(line: str) -> int | None:
    """Return 1 for chapter/part headings, 2 for section headings, or None."""
    candidate = line.strip()
    if not candidate or len(candidate) > 105:
        return None
    if candidate.endswith(_SENTENCE_ENDINGS):
        return None
    if _LEVEL1_RE.match(candidate):
        return 1
    if (
        _MARKDOWN_L2_RE.match(candidate)
        or _DECIMAL_SECTION_RE.match(candidate)
        or _ROMAN_OR_NUM_SECTION_RE.match(candidate)
    ):
        return 2
    return None


def _format_prefixed_text(heading_parts: list[str], body_text: str, max_chars: int) -> str:
    if not heading_parts or body_text.lstrip().startswith(HEADING_PREFIX_OPEN):
        return body_text
    breadcrumb = _truncate_heading(" > ".join(heading_parts), max_chars)
    return f"{HEADING_PREFIX_OPEN}{breadcrumb}{HEADING_PREFIX_CLOSE}\n{body_text}"


def _enrich_from_word_structure(
    pages: list[DocumentPage],
    word_structure: WordStructureSidecar,
    max_chars: int,
) -> list[DocumentPage] | None:
    seg_by_number: dict[int, WordSegmentMetadata] = {
        seg.segment_number: seg for seg in word_structure.segments
    }
    has_any_xml_heading = any(
        bool(seg.heading_path) or bool(seg.section_title and seg.section_title.strip())
        for seg in word_structure.segments
    )
    if not has_any_xml_heading:
        return None

    active_path: list[str] = []
    enriched: list[DocumentPage] = []
    for page in pages:
        seg = seg_by_number.get(page.page_number)
        if seg is not None:
            seg_path = [item.strip() for item in seg.heading_path if item and item.strip()]
            if not seg_path and seg.section_title and seg.section_title.strip():
                seg_path = [seg.section_title.strip()]
            if seg_path:
                active_path = seg_path

            if seg.heading_level is not None:
                # Segment itself is a heading; attach only parent hierarchy if nested.
                parent_path = active_path[:-1] if len(active_path) > 1 else []
                new_text = _format_prefixed_text(parent_path, page.text, max_chars)
            else:
                new_text = _format_prefixed_text(active_path, page.text, max_chars)
        else:
            new_text = _format_prefixed_text(active_path, page.text, max_chars)
        enriched.append(page.model_copy(update={"text": new_text}))
    return enriched


def enrich_pages_with_headings(
    pages: list[DocumentPage],
    *,
    word_structure: WordStructureSidecar | None = None,
    chunk_size: int = 500,
) -> list[DocumentPage]:
    """Attach active chapter/section breadcrumbs to pages without mutating inputs.

    Small chunk sizes (<120 chars) skip enrichment so micro-chunk tests measure raw
    text windows rather than synthetic prefixes.
    """
    if not pages or chunk_size < 120:
        return [page.model_copy() for page in pages]

    max_chars = min(120, max(32, chunk_size // 4))
    if word_structure is not None and word_structure.segments:
        structured = _enrich_from_word_structure(pages, word_structure, max_chars)
        if structured is not None:
            return structured

    active_l1: str | None = None
    active_l2: str | None = None
    enriched: list[DocumentPage] = []

    for page in pages:
        lines = [ln.strip() for ln in page.text.splitlines() if ln.strip()]
        if not lines:
            enriched.append(page.model_copy())
            continue

        first_kind = _classify_heading_line(lines[0])
        if first_kind == 1:
            active_l1 = _clean_heading_line(lines[0])
            active_l2 = None
            new_text = page.text
        elif first_kind == 2:
            active_l2 = _clean_heading_line(lines[0])
            parent_parts = [active_l1] if active_l1 else []
            new_text = _format_prefixed_text(parent_parts, page.text, max_chars)
        else:
            inherited = [part for part in (active_l1, active_l2) if part]
            new_text = _format_prefixed_text(inherited, page.text, max_chars)

        for line in lines[1:]:
            kind = _classify_heading_line(line)
            if kind == 1:
                active_l1 = _clean_heading_line(line)
                active_l2 = None
            elif kind == 2:
                active_l2 = _clean_heading_line(line)

        enriched.append(page.model_copy(update={"text": new_text}))

    return enriched
