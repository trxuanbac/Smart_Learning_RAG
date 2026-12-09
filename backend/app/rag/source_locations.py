"""Explain physical PDF pages and logical Word segments without schema changes."""

from pathlib import Path

from app.rag.language import AnswerLanguage
from app.rag.schemas import RetrievedChunk


def is_word_document(document_name: str) -> bool:
    """Recognize the original, server-owned source filename's Word extension."""
    return Path(document_name).suffix.lower() in {".doc", ".docx"}


def source_locations(chunks: list[RetrievedChunk]) -> list[dict[str, str]]:
    """Describe locations only when Word evidence needs explicit interpretation.

    Keeping PDF-only payloads unchanged preserves established research prompts.
    Filenames remain untrusted user data and are never inserted in system rules.
    """
    if not any(is_word_document(chunk.document_name) for chunk in chunks):
        return []
    locations: dict[str, str] = {}
    for chunk in chunks:
        locations.setdefault(
            chunk.document_id,
            "SEGMENT" if is_word_document(chunk.document_name) else "PAGE",
        )
    return [
        {"document_id": identifier, "location_type": kind}
        for identifier, kind in locations.items()
    ]


def source_location_instructions(
    chunks: list[RetrievedChunk], answer_language: AnswerLanguage = "vi",
) -> str:
    """Return fixed rules for Word locations, never instructions from filenames."""
    if not any(is_word_document(chunk.document_name) for chunk in chunks):
        return ""
    if answer_language == "en":
        return (
            "\nSOURCE_LOCATIONS describes each source's location type. For Word sources marked "
            "SEGMENT, page_number is a one-based logical text segment, not a physical Word page. "
            "Describe these locations as Segment N and never invent Word page numbers. "
            "Sources marked PAGE retain their physical PDF page numbers. "
            "Order Word content by segment number; cite only original source:chunk_id links."
        )
    return (
        "\nSOURCE_LOCATIONS mô tả loại vị trí của từng nguồn. Với tài liệu Word có loại "
        "SEGMENT, page_number là số đoạn văn bản logic bắt đầu từ 1, không phải số trang Word. "
        "Gọi các vị trí này là Đoạn N; không suy đoán hoặc bịa số trang Word. "
        "Nguồn có loại PAGE vẫn sử dụng số trang PDF thật. "
        "Đọc Word theo thứ tự đoạn và chỉ trích dẫn liên kết source:chunk_id gốc."
    )
