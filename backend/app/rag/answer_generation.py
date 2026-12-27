"""Regenerate missing citations once while keeping source validation authoritative."""

import logging
from urllib.parse import quote

from app.core.exceptions import MissingSourceCitationsError
from app.rag.context_selection import resolve_answer_sources
from app.rag.language import (
    AnswerLanguage,
    insufficient_context_answer,
    is_insufficient_context_refusal,
    validate_answer_language,
)
from app.rag.llms.base import LLMProvider
from app.rag.schemas import RAGAnswer, RetrievedChunk
from app.rag.streaming import report_generation_stage

logger = logging.getLogger(__name__)


def generate_with_citations(
    provider: LLMProvider,
    system_prompt: str,
    user_prompt: str,
    context: list[RetrievedChunk],
    *,
    require_citations: bool,
    repair_attempts: int,
    allow_refusal: bool = False,
    max_sources: int | None = None,
    answer_language: AnswerLanguage = "vi",
) -> RAGAnswer:
    """Retry only absent links, never provider errors, forged links or source limits.

    Evidence and question remain byte-for-byte identical on the second request.
    No citations are appended to model output or inferred from retrieval order.
    """
    language = validate_answer_language(answer_language)
    refusal = insufficient_context_answer(language)
    if isinstance(repair_attempts, bool) or repair_attempts not in (0, 1):
        raise ValueError("repair_attempts must be 0 or 1")
    instructions = system_prompt
    for attempt in range(repair_attempts + 1):
        answer = provider.generate(instructions, user_prompt)
        report_generation_stage(provider, "validating", source_count=len(context))
        is_refusal = allow_refusal and is_insufficient_context_refusal(answer, language)
        if is_refusal:
            return RAGAnswer(answer=refusal, sources=[])
        try:
            sources = resolve_answer_sources(
                answer,
                context,
                require_citations=require_citations,
                max_sources=max_sources,
                answer_language=language,
            )
        except MissingSourceCitationsError:
            if attempt >= repair_attempts:
                raise
            logger.info("Regenerating answer with required citations: attempt=%d", attempt + 1)
            # Use an actual encoded identity to demonstrate syntax, not a label
            # invented by the model or a literal chunk_id placeholder.
            label = "Source" if language == "en" else "Nguồn"
            example = f"[{label}](source:{quote(context[0].chunk_id, safe='')})"
            if language == "en":
                instructions = (
                    system_prompt
                    + "\nCITATION REQUIREMENT: The previous answer omitted valid source links. "
                    "Regenerate the complete answer in English using the same CONTEXT and "
                    "question. Place Markdown links immediately after supported claims, "
                    "using actual chunk_id values from CONTEXT. Bare [1] labels, file names, "
                    "page numbers, images and code blocks do not replace source links. "
                    "Syntax example: "
                    + example
                    + ". Use this example only if that source actually supports the claim. "
                    "Do not invent sources or infer information outside CONTEXT. "
                    "If evidence is insufficient, follow the original refusal rule."
                )
            else:
                instructions = (
                    system_prompt
                    + "\nYÊU CẦU TRÍCH DẪN: Lần trả lời trước chưa có liên kết nguồn hợp lệ. "
                    "Hãy tạo lại toàn bộ câu trả lời dựa trên cùng CONTEXT và câu hỏi. "
                    "Gắn liên kết Markdown ngay sau mỗi ý được tài liệu hỗ trợ, bằng chunk_id "
                    "thực tế trong CONTEXT. Không dùng riêng [1], tên file, số trang, ảnh hoặc "
                    "khối mã để thay trích dẫn. Ví dụ cú pháp: "
                    + example
                    + ". Chỉ dùng ví dụ này nếu đoạn tương ứng thực sự hỗ trợ nội dung. "
                    "Không bịa nguồn và không suy diễn nội dung ngoài CONTEXT. "
                    "Nếu không đủ căn cứ, tuân thủ quy tắc từ chối của chỉ thị ban đầu."
                )
            continue
        return RAGAnswer(answer=answer, sources=sources)
    raise AssertionError("Unreachable citation generation state")
