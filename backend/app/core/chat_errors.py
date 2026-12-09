"""Allowlisted generation messages shared by HTTP and streaming transports."""

from app.core.exceptions import LLMError

GENERATION_ERROR_MESSAGE = "Không hoàn tất được câu trả lời. Vui lòng thử lại."
_INVALID_CITATIONS = "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại."
_PUBLIC_LLM_MESSAGES: dict[str, str] = {
    "Bản tóm tắt vượt giới hạn ký tự cho phép; không thể trả kết quả bị cắt.": (
        "Bản tóm tắt vượt giới hạn ký tự cho phép. Hãy chọn ít trang hoặc tài liệu hơn."
    ),
    "Language provider omitted required source citations": (
        "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại."
    ),
    "Language provider referenced a source outside the supplied context": _INVALID_CITATIONS,
    "Language provider returned an invalid source destination": _INVALID_CITATIONS,
    "Language provider exceeded the source citation limit": _INVALID_CITATIONS,
    "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi.": (
        "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi. Vui lòng thử lại."
    ),
    "Language generation failed; please try again later": (
        "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau."
    ),
}


def public_llm_error_message(error: LLMError) -> str:
    """Expose only exact application-owned messages, never provider exception text."""
    return _PUBLIC_LLM_MESSAGES.get(str(error), GENERATION_ERROR_MESSAGE)
