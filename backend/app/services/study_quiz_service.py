"""Authorized study-quiz generation backed by real conversation documents."""

from uuid import UUID, uuid4

from app.core.config import Settings, get_settings
from app.core.enums import ConversationScope, DocumentProcessingStatus, DocumentVisibility
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.user import User
from app.rag.context_selection import is_boilerplate_text, select_qa_context
from app.rag.quiz_generator import generate_grounded_quiz
from app.rag.schemas import RetrievedChunk
from app.rag.service import RAGService
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.schemas.conversation import MessageSourceResponse
from app.schemas.quiz import QuizGenerateRequest, QuizGenerateResponse, QuizItemResponse
from app.services.conversation_service import ConversationService
from app.services.usage_service import UsageService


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

    def _authorized_documents(self, conversation: Conversation, user: User) -> list[Document]:
        document = self.conversations.validate_scope(
            conversation.scope, conversation.document_id, conversation.subject_id, user
        )
        if conversation.scope == ConversationScope.SUBJECT:
            docs = [
                item
                for item in self.conversations.documents.list_accessible(
                    user,
                    subject_id=conversation.subject_id,
                    processing_status=DocumentProcessingStatus.READY,
                    limit=None,
                    blocked_subject_ids=self.conversations.blocked_subject_ids(user),
                )
                if item.visibility in (DocumentVisibility.SUBJECT, DocumentVisibility.PUBLIC)
            ]
            if not docs:
                raise ConflictError("Chưa có tài liệu Sẵn sàng trong môn học này để tạo ôn tập.")
            return docs
        if document is None or document.processing_status != DocumentProcessingStatus.READY:
            raise ConflictError("Document is not READY for questions")
        return [document]

    def _sample_scope_chunks(
        self, documents: list[Document], target_chunks: int
    ) -> list[RetrievedChunk]:
        all_candidates: list[RetrievedChunk] = []
        for doc in documents:
            stored = self.chunks.list_for_document(doc.id)
            for item in stored:
                if is_boilerplate_text(item.text):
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
        substantive = [c for c in all_candidates if len(c.text.strip()) >= 60]
        pool = substantive if len(substantive) >= min(3, len(all_candidates)) else all_candidates
        if not pool:
            return []
        if len(pool) <= target_chunks:
            picked = pool
        else:
            picked = [
                pool[int(index * len(pool) / target_chunks)]
                for index in range(target_chunks)
            ]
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
        docs_by_id = {str(doc.id): doc for doc in documents}
        target_chunks = min(14, max(8, data.question_count * 2))

        with self.usage.chat_slot(user.id):
            self.usage.reserve_chat(user.id, summary=False)
            topic = (data.topic or "").strip() or None
            context: list[RetrievedChunk] = []
            if topic:
                retrieved = self.rag._retriever.retrieve(
                    topic,
                    top_k=min(30, target_chunks * 2),
                    document_ids=list(docs_by_id.keys()),
                    score_threshold=0.15,
                )
                context = select_qa_context(topic, retrieved, target_chunks)
            if len(context) < 2:
                sampled = self._sample_scope_chunks(documents, target_chunks)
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
                question_count=data.question_count,
                answer_language=data.answer_language,
                topic=topic,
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
                )
            )
        return QuizGenerateResponse(
            conversation_id=conversation.id,
            answer_language=data.answer_language,
            topic=topic,
            items=items,
        )
