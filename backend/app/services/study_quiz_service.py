"""Authorized study-quiz generation backed by real conversation documents."""

import logging
import math
import random
import re
from collections.abc import Collection, Sequence
from uuid import UUID, uuid4

from app.core.config import Settings, get_settings
from app.core.enums import ConversationScope, DocumentProcessingStatus, DocumentVisibility
from app.core.exceptions import (
    ApplicationError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UsageLimitError,
)
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.user import User
from app.rag.context_selection import (
    is_boilerplate_text,
    is_front_matter,
    select_qa_context,
)
from app.rag.embeddings.base import EmbeddingProvider
from app.rag.quiz_generator import LEVELS, generate_grounded_quiz
from app.rag.schemas import RetrievedChunk
from app.rag.service import RAGService
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.schemas.conversation import MessageSourceResponse
from app.rag.language import AnswerLanguage
from app.schemas.learning import StudySetDraftRequest, StudySetDraftResponse
from app.schemas.quiz import QuizGenerateRequest, QuizGenerateResponse, QuizItemResponse
from app.services.conversation_service import ConversationService
from app.services.usage_service import UsageService


# Questions one model call is asked for; long drafts take several rounds.
DRAFT_ROUND_SIZE = 10
# Cosine similarity of two question embeddings: from SAME_QUESTION on they ask
# the same thing; from SIMILAR_QUESTION on, only if they name the same terms.
SAME_QUESTION = 0.95
SIMILAR_QUESTION = 0.85
logger = logging.getLogger(__name__)


class StudyQuizService:
    """Build active-learning quizzes and flashcards strictly from scoped documents."""

    def __init__(
        self,
        conversations: ConversationService,
        chunks: DocumentChunkRepository,
        rag_service: RAGService,
        settings: Settings | None = None,
    ) -> None:
        self.conversations = conversations
        self.chunks = chunks
        self.rag = rag_service
        self.settings = settings or get_settings()
        self.usage = UsageService(self.settings)
        self._rng = random.Random()

    def _authorized_documents(self, conversation: Conversation, user: User) -> list[Document]:
        document = self.conversations.validate_scope(
            conversation.scope, conversation.document_id, conversation.subject_id, user
        )
        if conversation.scope == ConversationScope.SUBJECT:
            docs = self.conversations.subject_documents(conversation, user)
            if not docs:
                raise ConflictError("Chưa có tài liệu Sẵn sàng trong phạm vi đã chọn để tạo ôn tập.")
            return docs
        if document is None or document.processing_status != DocumentProcessingStatus.READY:
            raise ConflictError("Document is not READY for questions")
        return [document]

    def _pick_passages(
        self,
        pool: list[RetrievedChunk],
        target: int,
        used_chunk_ids: Collection[str],
    ) -> list[RetrievedChunk]:
        """Up to ``target`` passages in pool order, unused ones first.

        When more unused passages exist than needed, one is drawn at random from
        each equal slice of them, so the whole scope stays covered while each
        round reads different passages. Too few unused ones are topped up with
        random passages that earlier questions already cite."""
        if len(pool) <= target:
            return list(pool)
        fresh = [index for index, c in enumerate(pool) if c.chunk_id not in used_chunk_ids]
        if len(fresh) >= target:
            keep = []
            for slot in range(target):
                start = int(slot * len(fresh) / target)
                end = max(start + 1, int((slot + 1) * len(fresh) / target))
                keep.append(fresh[self._rng.randrange(start, end)])
        else:
            others = [index for index, c in enumerate(pool) if c.chunk_id in used_chunk_ids]
            keep = fresh + self._rng.sample(others, target - len(fresh))
        return [pool[index] for index in sorted(keep)]

    def _sample_scope_chunks(
        self,
        documents: list[Document],
        target_chunks: int,
        pages: tuple[int | None, int | None] = (None, None),
        used_chunk_ids: Collection[str] = (),
    ) -> list[RetrievedChunk]:
        all_candidates: list[RetrievedChunk] = []
        for doc in documents:
            stored = self.chunks.list_for_document(doc.id)
            for item in stored:
                if is_boilerplate_text(item.text) or not _in_pages(item.page_number, pages):
                    continue
                all_candidates.append(
                    RetrievedChunk(
                        chunk_id=item.chunk_id,
                        document_id=str(doc.id),
                        document_name=doc.file_name,
                        page_number=item.page_number,
                        chunk_index=item.chunk_index,
                        text=item.text,
                        score=1.0,
                        rank=1,
                    )
                )
        teaching = [c for c in all_candidates if not is_front_matter(c.text)]
        if teaching:
            all_candidates = teaching
        substantive = [c for c in all_candidates if len(c.text.strip()) >= 60]
        pool = substantive if len(substantive) >= min(3, len(all_candidates)) else all_candidates
        if not pool:
            return []
        picked = self._pick_passages(pool, target_chunks, used_chunk_ids)
        return [
            chunk.model_copy(update={"rank": rank})
            for rank, chunk in enumerate(picked, start=1)
        ]

    def generate(
        self, conversation_id: UUID, data: QuizGenerateRequest, user: User
    ) -> QuizGenerateResponse:
        conversation = self.conversations.repository.get(conversation_id)
        if conversation is None:
            raise NotFoundError("Conversation not found")
        if conversation.user_id != user.id:
            raise ForbiddenError("Only the conversation owner can generate study quizzes")

        documents = self._authorized_documents(conversation, user)
        topic = (data.topic or "").strip() or None
        items = self._generate_items(
            documents,
            user,
            question_count=data.question_count,
            answer_language=data.answer_language,
            topic=topic,
        )
        return QuizGenerateResponse(
            conversation_id=conversation.id,
            answer_language=data.answer_language,
            topic=topic,
            items=items,
        )

    def rewrite(self, subject_id, item, user: User) -> QuizItemResponse:
        docs = self.conversations.documents.list_accessible(
            user, subject_id=subject_id, processing_status=DocumentProcessingStatus.READY,
            limit=None, blocked_subject_ids=self.conversations.blocked_subject_ids(user),
        )
        doc = next((d for d in docs if d.id == item.source.document_id
                    and d.visibility != DocumentVisibility.PRIVATE), None)
        if not doc:
            raise ConflictError("Tài liệu nguồn chưa sẵn sàng.")
        page = item.source.page_number
        results = self._generate_items(
            [doc], user, question_count=1, answer_language="vi", topic=None,
            pages=(page, page), level=item.level or "mixed", rewrite=item.question,
        )
        if not results or results[0].question.strip().casefold() == item.question.strip().casefold():
            raise ConflictError("AI chưa tạo được cách diễn đạt khác. Hãy thử lại.")
        return results[0]

    def draft_for_subject(self, data: StudySetDraftRequest, user: User) -> StudySetDraftResponse:
        """Candidate study-set items from a subject's shared READY documents.

        The caller checks that ``user`` may manage the subject's study sets."""
        documents = [
            item
            for item in self.conversations.documents.list_accessible(
                user,
                subject_id=data.subject_id,
                processing_status=DocumentProcessingStatus.READY,
                limit=None,
                blocked_subject_ids=self.conversations.blocked_subject_ids(user),
            )
            if item.visibility in (DocumentVisibility.SUBJECT, DocumentVisibility.PUBLIC)
        ]
        if data.document_ids:
            wanted = set(data.document_ids)
            documents = [doc for doc in documents if doc.id in wanted]
            if len(documents) != len(wanted):
                raise ConflictError(
                    "Tài liệu đã chọn không thuộc môn, chưa Sẵn sàng hoặc là tài liệu riêng tư."
                )
        if not documents:
            raise ConflictError("Chưa có tài liệu Sẵn sàng trong môn học này để tạo ôn tập.")
        topic = (data.topic or "").strip() or None
        items = self._draft_rounds(documents, user, data, topic)
        return StudySetDraftResponse(
            subject_id=data.subject_id,
            answer_language=data.answer_language,
            topic=topic,
            items=items,
        )

    def _draft_rounds(
        self,
        documents: list[Document],
        user: User,
        data: StudySetDraftRequest,
        topic: str | None,
    ) -> list[QuizItemResponse]:
        """Ask the model in rounds of at most ``DRAFT_ROUND_SIZE`` questions.

        Each round reads passages the earlier rounds and the existing set did not
        cite, and is told which questions already exist, so repeated drafts keep
        bringing new questions. A round that fails after the first one ends the
        draft with what was made so far."""
        avoid = list(data.avoid_questions)
        seen = {_normalize_question(q) for q in avoid}
        similar = _SimilarQuestions(self._embedder())
        similar.add(avoid)
        used = set(data.used_chunk_ids)
        items: list[QuizItemResponse] = []
        failures = 0
        # One spare round makes up for a short or failed one.
        rounds = math.ceil(data.question_count / DRAFT_ROUND_SIZE) + 1
        for _ in range(rounds):
            wanted = data.question_count - len(items)
            if wanted <= 0:
                break
            try:
                batch = self._generate_items(
                    documents,
                    user,
                    question_count=min(DRAFT_ROUND_SIZE, max(3, wanted)),
                    answer_language=data.answer_language,
                    topic=topic,
                    pages=(data.page_from, data.page_to),
                    avoid_questions=avoid,
                    used_chunk_ids=used,
                    level=data.level,
                )
            except UsageLimitError:
                if items:
                    break
                raise
            except ApplicationError:
                # A busy or malformed model reply: keep what earlier rounds made
                # and let the spare round try again, but never fail twice.
                failures += 1
                if failures > 1 or not items:
                    if items:
                        break
                    raise
                continue
            fresh = 0
            for item in batch:
                key = _normalize_question(item.question)
                if key in seen or len(items) >= data.question_count:
                    continue
                if similar.repeats(item.question):
                    continue
                seen.add(key)
                similar.add([item.question])
                avoid.append(item.question)
                if item.source.chunk_id:
                    used.add(item.source.chunk_id)
                items.append(item)
                fresh += 1
            if fresh == 0:
                break
        if not items:
            raise ConflictError(
                "Không sinh được câu mới: phạm vi tài liệu này đã được hỏi hết. "
                "Hãy chọn thêm tài liệu, đổi chủ đề hoặc khoảng trang."
            )
        return [
            item.model_copy(update={"id": f"quiz-{index}"})
            for index, item in enumerate(items, start=1)
        ]

    def _embedder(self) -> EmbeddingProvider | None:
        retriever = getattr(self.rag, "_retriever", None)
        return getattr(retriever, "_embedding_provider", None)

    def _generate_items(
        self,
        documents: list[Document],
        user: User,
        *,
        question_count: int,
        answer_language: AnswerLanguage,
        topic: str | None,
        pages: tuple[int | None, int | None] = (None, None),
        avoid_questions: Sequence[str] = (),
        used_chunk_ids: Collection[str] = (),
        level: str = "mixed",
        rewrite: str | None = None,
    ) -> list[QuizItemResponse]:
        docs_by_id = {str(doc.id): doc for doc in documents}
        target_chunks = min(14, max(8, question_count * 2))

        with self.usage.chat_slot(user.id):
            self.usage.reserve_chat(user.id, summary=False)
            context: list[RetrievedChunk] = []
            if topic:
                retrieved = self.rag._retriever.retrieve(
                    topic,
                    top_k=min(40, target_chunks * 3),
                    document_ids=list(docs_by_id.keys()),
                    score_threshold=0.15,
                )
                retrieved = [chunk for chunk in retrieved if _in_pages(chunk.page_number, pages)]
                retrieved = [c for c in retrieved if not is_front_matter(c.text)] or retrieved
                retrieved = self._pick_passages(retrieved, target_chunks, used_chunk_ids)
                context = select_qa_context(topic, retrieved, target_chunks)
            if len(context) < 2:
                sampled = self._sample_scope_chunks(
                    documents, target_chunks, pages, used_chunk_ids
                )
                existing_ids = {c.chunk_id for c in context}
                context.extend(c for c in sampled if c.chunk_id not in existing_ids)
                context = context[:target_chunks]

            if not context:
                raise ConflictError(
                    "Tài liệu trong phạm vi chưa có văn bản đã lập chỉ mục để tạo trắc nghiệm."
                )

            remaining = min(18000, self.settings.rag_max_context_characters)
            bounded_context: list[RetrievedChunk] = []
            for chunk in context:
                text = chunk.text[:remaining]
                if text.strip():
                    bounded_context.append(
                        chunk.model_copy(
                            update={"text": text, "rank": len(bounded_context) + 1}
                        )
                    )
                remaining -= len(text)
                if remaining <= 0:
                    break

            generated = generate_grounded_quiz(
                self.rag._llm_provider,
                bounded_context,
                question_count=question_count,
                answer_language=answer_language,
                topic=topic,
                avoid_questions=avoid_questions,
                level=level,
                **({"rewrite": rewrite} if rewrite else {}),
            )

        items: list[QuizItemResponse] = []
        for idx, entry in enumerate(generated, start=1):
            doc = docs_by_id.get(entry.source.document_id)
            if doc is None:
                continue
            sql_chunk = self.chunks.get_by_chunk_id(entry.source.chunk_id)
            source_response = MessageSourceResponse(
                id=uuid4(),
                document_id=doc.id,
                document_chunk_id=sql_chunk.id if sql_chunk is not None else None,
                document_name=doc.file_name,
                chunk_id=entry.source.chunk_id,
                page_number=entry.source.page_number,
                score=entry.source.score,
                rank=idx,
                text=sql_chunk.text if sql_chunk is not None else entry.source.text,
            )
            items.append(
                QuizItemResponse(
                    id=f"quiz-{idx}",
                    question=entry.question,
                    options=entry.options,
                    correct_index=entry.correct_index,
                    explanation=entry.explanation,
                    source=source_response,
                    # A chosen level is what the lecturer asked for; the
                    # model's own label is kept only for mixed rounds.
                    level=level if level in LEVELS else entry.level,
                )
            )
        return items


def _in_pages(page_number: int, pages: tuple[int | None, int | None]) -> bool:
    low, high = pages
    return (low is None or page_number >= low) and (high is None or page_number <= high)


class _SimilarQuestions:
    """Questions already asked, as unit vectors, to catch reworded repeats.

    Embeddings alone place "what does a LAN cover?" and "what does a WAN
    cover?" very close, so a pair counts as the same question only when it is
    nearly identical in meaning (``SAME_QUESTION``), or close (``SIMILAR_QUESTION``)
    and naming the same technical terms (acronyms and numbers). Without an
    embedding model, or if it fails, only identical wording is caught."""

    def __init__(self, embedder: EmbeddingProvider | None) -> None:
        self.embedder = embedder
        self.known: list[tuple[list[float], frozenset[str]]] = []

    def _embed(self, texts: list[str]) -> list[list[float]]:
        if self.embedder is None or not texts:
            return []
        try:
            raw = self.embedder.embed_documents(texts)
        except Exception:  # noqa: BLE001 - a missing model must not block drafting
            logger.warning("Question embedding failed; only exact repeats are removed")
            self.embedder = None
            return []
        unit = []
        for vector in raw:
            norm = math.sqrt(sum(value * value for value in vector)) or 1.0
            unit.append([value / norm for value in vector])
        return unit

    def add(self, questions: Sequence[str]) -> None:
        texts = [q for q in questions if q.strip()]
        for text, vector in zip(texts, self._embed(texts)):
            self.known.append((vector, _terms(text)))

    def repeats(self, question: str) -> bool:
        if not self.known:
            return False
        vector = self._embed([question])
        if not vector:
            return False
        terms = _terms(question)
        for other, other_terms in self.known:
            cosine = sum(a * b for a, b in zip(vector[0], other))
            if cosine >= SAME_QUESTION or (cosine >= SIMILAR_QUESTION and terms == other_terms):
                return True
        return False


_TERM = re.compile(r"\b(?:[A-Z][A-Z0-9-]*[A-Z0-9]|\d+(?:[.,]\d+)?)\b")


def _terms(text: str) -> frozenset[str]:
    """Acronyms and numbers: what tells "LAN" from "WAN" apart."""
    return frozenset(match.upper() for match in _TERM.findall(text))


def _normalize_question(text: str) -> str:
    return " ".join(text.split()).casefold().rstrip(" ?.")
