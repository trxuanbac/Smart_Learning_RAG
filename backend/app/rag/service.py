"""Transport-independent RAG orchestration without users, roles or database access."""

import logging
from collections.abc import Iterator
from threading import Event
from app.core.config import Settings, get_settings
from app.core.exceptions import ApplicationError
from app.rag.context_selection import select_qa_context
from app.rag.answer_generation import generate_with_citations
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.language import AnswerLanguage, insufficient_context_answer, validate_answer_language
from app.rag.reranker import Reranker, create_reranker
from app.rag.retriever import Retriever
from app.rag.schemas import RAGAnswer
from app.rag.source_locations import source_location_instructions
from app.rag.summary_service import DocumentSummaryService, is_document_summary_question

logger = logging.getLogger(__name__)


class RAGService:
    """Retrieve context and generate grounded text using injected providers."""

    def __init__(
        self,
        retriever: Retriever,
        llm_provider: LLMProvider,
        prompt_builder: RAGPromptBuilder,
        *,
        settings: Settings | None = None,
        reranker: Reranker | None = None,
    ) -> None:
        self._retriever = retriever
        self._llm_provider = llm_provider
        self._prompt_builder = prompt_builder
        self._settings = settings or get_settings()
        self._reranker = reranker if reranker is not None else create_reranker(self._settings)

    def ask(
        self,
        question: str,
        top_k: int = 5,
        document_ids: list[str] | None = None,
        score_threshold: float | None = None,
        *,
        answer_language: AnswerLanguage = "vi",
    ) -> RAGAnswer:
        """Return sources directly from retrieval; skip generation for no context."""
        answer_language = validate_answer_language(answer_language)
        if not isinstance(question, str) or not question.strip():
            raise ValueError("question must contain non-whitespace text")
        if len(question) > self._settings.rag_max_question_characters:
            raise ValueError("question exceeds the configured character limit")
        if isinstance(top_k, bool) or not isinstance(top_k, int) or not 1 <= top_k <= 20:
            raise ValueError("top_k must be an integer between 1 and 20")
        if is_document_summary_question(question):
            return DocumentSummaryService(
                self._retriever, self._llm_provider, self._settings
            ).summarize(question, document_ids, answer_language=answer_language)
        chunks = self._retriever.retrieve(
            question,
            top_k=min(60, top_k * self._settings.rag_candidate_multiplier),
            document_ids=document_ids,
            score_threshold=score_threshold,
        )
        if document_ids is not None and any(
            chunk.document_id not in set(document_ids) for chunk in chunks
        ):
            raise ApplicationError("Retrieval returned a source outside the requested scope")
        if self._reranker is not None and len(chunks) > 1:
            chunks = self._reranker.rerank(question, chunks, top_n=len(chunks))
        chunks = select_qa_context(
            question,
            chunks,
            top_k,
            preserve_candidate_order=(
                self._settings.rag_hybrid_enabled or self._reranker is not None
            ),
        )
        if not chunks:
            return RAGAnswer(answer=insufficient_context_answer(answer_language), sources=[])
        # Bound evidence sent to the LLM and return only the evidence it saw.
        remaining = self._settings.rag_max_context_characters
        context = []
        for chunk in chunks:
            text = chunk.text[:remaining]
            if text.strip():
                context.append(chunk.model_copy(update={"text": text, "rank": len(context) + 1}))
            remaining -= len(text)
            if remaining <= 0:
                break
        if not context:
            return RAGAnswer(answer=insufficient_context_answer(answer_language), sources=[])
        from app.rag.streaming import report_generation_stage

        report_generation_stage(
            self._llm_provider, "generating", source_count=len(context)
        )
        result = generate_with_citations(
            self._llm_provider,
            self._prompt_builder.build_system_prompt(answer_language)
            + source_location_instructions(context, answer_language),
            self._prompt_builder.build_user_prompt(question, context),
            context,
            require_citations=self._settings.rag_require_citations,
            repair_attempts=self._settings.rag_citation_repair_attempts,
            allow_refusal=True,
            answer_language=answer_language,
        )
        logger.info(
            "RAG answer completed: context=%d sources=%d", len(context), len(result.sources)
        )
        return result

    @property
    def supports_streaming(self) -> bool:
        """Whether this provider can supply native tokens without simulating them."""
        from app.rag.llms.streaming import StreamingLLMProvider

        return isinstance(self._llm_provider, StreamingLLMProvider)

    def stream(
        self,
        question: str,
        top_k: int = 5,
        document_ids: list[str] | None = None,
        score_threshold: float | None = None,
        *,
        cancelled: Event | None = None,
        answer_language: AnswerLanguage = "vi",
        include_stages: bool = False,
    ) -> Iterator[object]:
        """Deliver native deltas followed by the same validated result as ask()."""
        from app.rag.streaming import stream_answer

        yield from stream_answer(
            self._llm_provider,
            lambda provider: RAGService(
                self._retriever,
                provider,
                self._prompt_builder,
                settings=self._settings,
                reranker=self._reranker,
            ).ask(question, top_k, document_ids, score_threshold, answer_language=answer_language),
            cancelled=cancelled,
            include_stages=include_stages,
        )
