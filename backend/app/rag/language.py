"""Trusted answer-language selection shared by generation and source validation."""

import re
from typing import Literal, cast
import unicodedata

AnswerLanguage = Literal["vi", "en"]

VI_INSUFFICIENT_CONTEXT_ANSWER = (
    "Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này."
)
EN_INSUFFICIENT_CONTEXT_ANSWER = (
    "There is not enough information in the documents to answer this question."
)

_POLITE_REFUSAL_PREFIX = re.compile(
    r"^(?:xin lỗi[,:\s]+|rất tiếc[,:\s]+|sorry[,:\s]+|unfortunately[,:\s]+)",
    re.IGNORECASE,
)


def validate_answer_language(value: str) -> AnswerLanguage:
    """Accept exact supported codes, never prompt text or inferred instructions."""
    if not isinstance(value, str) or value not in ("vi", "en"):
        raise ValueError("answer_language must be 'vi' or 'en'")
    return cast(AnswerLanguage, value)


def insufficient_context_answer(answer_language: AnswerLanguage = "vi") -> str:
    """Return the exact selected refusal while preserving the historical default."""
    language = validate_answer_language(answer_language)
    if language == "en":
        return EN_INSUFFICIENT_CONTEXT_ANSWER
    return VI_INSUFFICIENT_CONTEXT_ANSWER


def is_insufficient_context_refusal(
    answer: str, answer_language: AnswerLanguage = "vi"
) -> bool:
    """Recognize the canonical refusal even if the LLM omits a period or wraps quotes."""
    if not isinstance(answer, str) or "source:" in answer.casefold():
        return False
    canonical = insufficient_context_answer(answer_language)
    if answer.strip() == canonical:
        return True
    cleaned = unicodedata.normalize("NFC", answer).strip()
    cleaned = cleaned.strip("\"'“”‘’*_` ")
    cleaned = _POLITE_REFUSAL_PREFIX.sub("", cleaned).strip()
    cleaned = " ".join(cleaned.split()).rstrip(".! ")
    target = unicodedata.normalize("NFC", canonical).rstrip(".! ")
    return cleaned.casefold() == target.casefold()

