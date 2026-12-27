"""Choose useful generation evidence without altering raw retrieval scores."""

import re
import unicodedata
from math import isfinite
from urllib.parse import unquote

from markdown_it import MarkdownIt

from app.core.exceptions import LLMError, MissingSourceCitationsError, VectorStoreError
from app.rag.language import (
    AnswerLanguage,
    is_insufficient_context_refusal,
)
from app.rag.schemas import RetrievedChunk

_STOP_WORDS = frozenset(
    "là gì của và các những một được trong có cho về như thế nào hãy trình bày "
    "giải thích tài liệu nội dung chính the a an of in is are what how please".split()
)


def _citation_ids(answer: str) -> set[str]:
    """Read actual CommonMark links, matching the frontend's Markdown behavior.

    Reference links, titles and autolinks are supported; images and code do not
    count as citations. Decode destination identities once on both sides.
    """
    identifiers: set[str] = set()
    for block in MarkdownIt("commonmark").parse(answer):
        for token in block.children or []:
            if token.type != "link_open":
                continue
            href = token.attrGet("href") or ""
            if not href.casefold().startswith("source:"):
                continue
            encoded = href[len("source:") :]
            if re.search(r"%(?![0-9a-fA-F]{2})", encoded):
                raise LLMError("Language provider returned an invalid source destination")
            try:
                identifiers.add(unquote(encoded, errors="strict"))
            except UnicodeDecodeError:
                raise LLMError("Language provider returned an invalid source destination") from None
    return identifiers


def _content_text(text: str) -> str:
    """Ignore page-number footers for quality comparisons, not for stored text."""
    lines = [
        line.strip()
        for line in unicodedata.normalize("NFC", text).splitlines()
        if not re.fullmatch(r"\s*(?:slide\s*số\s*:\s*)?\d+\s*", line, re.IGNORECASE)
    ]
    return " ".join(" ".join(lines).split()).casefold()


def is_boilerplate_text(text: str) -> bool:
    """Recognize only empty/numeric content and explicit closing slides.

    Short academic statements, formulae and headings remain in the index and
    may still be used as evidence; this function never edits source text.
    """
    content = _content_text(text).strip(" .!?,;:–-•")
    return not content or content in {
        "thank you",
        "thank you for your attention",
        "thank you for attention",
        "cảm ơn",
        "xin cảm ơn",
        "xin chân thành cảm ơn",
        "trân trọng cảm ơn",
        "cảm ơn các bạn đã lắng nghe",
        "cảm ơn đã lắng nghe",
        "cảm ơn các bạn đã theo dõi",
    }


_FRONT_MATTER_HEADINGS = (
    "mục lục",
    "table of contents",
    "contents",
    "lời nói đầu",
    "lời mở đầu",
    "preface",
    "mục tiêu học tập",
    "mục tiêu bài học",
    "mục tiêu chương",
    "learning objectives",
    "giới thiệu chương",
    "nội dung chương",
    "nội dung chính",
    "tài liệu tham khảo",
    "references",
)
_CONTACT = re.compile(
    r"[\w.+-]+@[\w-]+\.[\w.]+|\b0\d{9,10}\b|^\s*(giảng viên|gv|lecturer|điện thoại|email)\s*:",
    re.IGNORECASE | re.MULTILINE,
)
_TOC_LINE = re.compile(r"(\.{4,}|…{2,})\s*\d+\s*$", re.MULTILINE)


def is_front_matter(text: str) -> bool:
    """Cover, contact, contents, objectives and reference pages.

    They describe the document rather than teach its subject, so study
    questions are not drawn from them. Retrieval for answers still uses them."""
    first = next((line for line in text.splitlines() if line.strip()), "")
    heading = first.strip().strip(" .:•-–").casefold()
    if any(heading.startswith(name) for name in _FRONT_MATTER_HEADINGS):
        return True
    if len(text) < 500 and _CONTACT.search(text):
        return True
    return len(_TOC_LINE.findall(text)) >= 3


def _ordered_terms(text: str) -> list[str]:
    return [
        term
        for term in re.findall(r"\w+", _content_text(text))
        if len(term) > 1 and term not in _STOP_WORDS
    ]


def _terms(text: str) -> set[str]:
    return set(_ordered_terms(text))


def _bigrams(text: str) -> set[tuple[str, str]]:
    ordered = _ordered_terms(text)
    return set(zip(ordered, ordered[1:]))


def _technical_tokens(raw_text: str) -> set[str]:
    """Capture acronyms, protocols, commands, and numeric identifiers."""
    normalized = unicodedata.normalize("NFC", raw_text)
    tokens: set[str] = set()
    for token in re.findall(r"[A-Za-z0-9][A-Za-z0-9._/+#-]*", normalized):
        if len(token) >= 2 and (
            any(ch.isdigit() for ch in token)
            or sum(1 for ch in token if ch.isupper()) >= 2
            or any(ch in token for ch in ("/", "+", "#", "-"))
        ):
            tokens.add(token.casefold())
    return tokens


def _heading_only(text: str) -> bool:
    content = _content_text(text)
    if any(mark in content for mark in ("=", "→", ";", ".", "?", "!")):
        return False
    if re.match(r"^(?:phần|chương)\s+\d+\b", content) and len(content.split()) <= 16:
        return True
    return len(content.split()) <= 8 and ":" not in content


def select_qa_context(
    question: str,
    candidates: list[RetrievedChunk],
    top_k: int,
    *,
    preserve_candidate_order: bool = False,
) -> list[RetrievedChunk]:
    """Prefer substantive distinct pages; retain each original cosine score."""
    if any(not isfinite(chunk.score) for chunk in candidates):
        raise VectorStoreError("Retrieval returned a non-finite source score")
    query_terms = _terms(question)
    query_bigrams = _bigrams(question)
    query_tech = _technical_tokens(question)
    asks_closing = bool(
        re.search(r"cảm ơn|thank you|trang cuối|slide cuối|kết thúc", question, re.IGNORECASE)
    )

    def relevance(chunk: RetrievedChunk) -> float:
        overlap = len(query_terms & _terms(chunk.text)) / max(1, len(query_terms))
        bigram_overlap = (
            len(query_bigrams & _bigrams(chunk.text)) / len(query_bigrams)
            if query_bigrams
            else 0.0
        )
        tech_overlap = (
            len(query_tech & _technical_tokens(chunk.text)) / len(query_tech)
            if query_tech
            else 0.0
        )
        penalty = 0.28 if _heading_only(chunk.text) else 0.0
        return chunk.score + 0.15 * overlap + 0.08 * bigram_overlap + 0.05 * tech_overlap - penalty

    available = [
        chunk for chunk in candidates if asks_closing or not is_boilerplate_text(chunk.text)
    ]
    if not preserve_candidate_order:
        available.sort(
            key=lambda item: (
                -relevance(item),
                -item.score,
                item.document_id,
                item.page_number,
                item.chunk_id,
            )
        )
    # Exact duplicates can span pages, while near duplicates only compete
    # within a single page. Keep the first (highest-ranked) representative.
    seen: set[str] = set()
    page_terms: dict[tuple[str, int], list[set[str]]] = {}
    first_per_page: list[RetrievedChunk] = []
    unique: list[RetrievedChunk] = []
    for candidate in available:
        content = _content_text(candidate.text)
        if content in seen:
            continue
        key = candidate.document_id, candidate.page_number
        previous = page_terms.setdefault(key, [])
        terms = _terms(content)
        if len(terms) >= 8 and any(
            len(other) >= 8 and len(terms & other) / len(terms | other) >= 0.85
            for other in previous
        ):
            continue
        seen.add(content)
        unique.append(candidate)
        if not previous:
            first_per_page.append(candidate)
        previous.append(terms)

    selected: list[RetrievedChunk] = []
    distinct_docs = {chunk.document_id for chunk in first_per_page}
    if not preserve_candidate_order and top_k >= 3 and len(distinct_docs) >= 2:
        # Ensure multi-document queries represent every competitive document
        # before filling remaining slots by overall relevance rank.
        best_rel = relevance(first_per_page[0])
        represented: set[str] = set()
        max_doc_seeds = min(top_k, 4)
        for chunk in first_per_page:
            if chunk.document_id in represented:
                continue
            if represented and relevance(chunk) < best_rel - 0.18:
                continue
            selected.append(chunk)
            represented.add(chunk.document_id)
            if len(selected) >= max_doc_seeds:
                break
        picked_ids = {chunk.chunk_id for chunk in selected}
        for chunk in first_per_page:
            if len(selected) >= top_k:
                break
            if chunk.chunk_id not in picked_ids:
                selected.append(chunk)
                picked_ids.add(chunk.chunk_id)
    else:
        selected = first_per_page[:top_k]

    if len(selected) < top_k:
        selected_ids = {chunk.chunk_id for chunk in selected}
        selected.extend(chunk for chunk in unique if chunk.chunk_id not in selected_ids)
    return [item.model_copy(update={"rank": rank}) for rank, item in enumerate(selected[:top_k], 1)]


def resolve_answer_sources(
    answer: str,
    context: list[RetrievedChunk],
    *,
    require_citations: bool = False,
    max_sources: int | None = None,
    answer_language: AnswerLanguage = "vi",
) -> list[RetrievedChunk]:
    """Resolve generated links solely against real supplied source identities."""
    if not require_citations and is_insufficient_context_refusal(answer, answer_language):
        return []
    known = {chunk.chunk_id: chunk for chunk in context}
    cited = _citation_ids(answer)
    if cited - known.keys():
        raise LLMError("Language provider referenced a source outside the supplied context")
    if require_citations and not cited:
        raise MissingSourceCitationsError("Language provider omitted required source citations")
    if max_sources is not None and len(cited) > max_sources:
        raise LLMError("Language provider exceeded the source citation limit")
    if not cited:
        return context
    evidence = sorted(
        (known[key] for key in cited),
        key=lambda item: (-item.score, item.document_id, item.page_number, item.chunk_id),
    )
    return [chunk.model_copy(update={"rank": rank}) for rank, chunk in enumerate(evidence, 1)]
