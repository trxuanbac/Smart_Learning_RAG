"""PDF upload and metadata routes delegate all policy and processing to services."""

from collections.abc import Callable
from datetime import date
from typing import Literal, TypeVar
from uuid import UUID
from fastapi import APIRouter, Depends, File, Form, HTTPException, Path as PathParameter, Query, Request, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from app.api.dependencies import get_configuration, get_current_user, get_db, require_admin
from app.api.rag_dependencies import (
    get_embedding_provider,
    get_vector_store,
    build_indexing_service,
)
from app.core.config import Settings
from app.core.enums import DocumentProcessingStatus, DocumentVisibility, UserRole
from app.core.exceptions import ForbiddenError
from app.models.document import Document
from app.models.user import User
from app.services.audit_log import AuditLog
from app.rag.indexing_service import DocumentIndexingService
from app.rag.vectorstores.base import VectorStore
from app.repositories.document_repository import DocumentRepository
from app.repositories.document_chunk_repository import DocumentChunkRepository
from app.repositories.subject_repository import SubjectRepository
from app.schemas.document import (
    DocumentMetadataUpdate, DocumentResponse, DocumentContentResponse,
    DocumentStatusCountsResponse, DocumentUploadResponse, PrivateDocumentOwnerResponse,
)
from app.services.document_service import DocumentService
from app.services.document_processing import LazyVectorStore
from app.services.word_preview import WordPreviewService
from app.schemas.word_preview import WordPreviewResponse

router = APIRouter(prefix="/documents", tags=["Documents"])
ProviderType = TypeVar("ProviderType")


def get_word_preview_service(settings: Settings = Depends(get_configuration)) -> WordPreviewService:
    """Construct a lightweight cache adapter; office starts only for a cache miss."""
    return WordPreviewService(settings)


def get_document_service(
    request: Request,
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_configuration),
) -> DocumentService:
    # Resolve provider overrides only when a vector operation actually needs
    # them. Queued uploads and metadata access never construct RAG providers.
    def resolve(provider: Callable[..., ProviderType]) -> ProviderType:
        override = request.app.dependency_overrides.get(provider)
        return override() if override is not None else provider(settings)

    store = LazyVectorStore(lambda: resolve(get_vector_store))

    def indexing_factory(
        writer: VectorStore,
        *,
        progress_callback: Callable[[str], None] | None = None,
    ) -> DocumentIndexingService:
        return build_indexing_service(
            resolve(get_embedding_provider),
            writer,
            settings=settings,
            progress_callback=progress_callback,
        )

    worker = getattr(request.app.state, "document_processing_worker", None)
    return DocumentService(
        DocumentRepository(session),
        DocumentChunkRepository(session),
        SubjectRepository(session),
        settings,
        store,
        indexing_factory,
        notify_processing=worker.notify if worker is not None else None,
    )


@router.post("", response_model=DocumentUploadResponse, status_code=201,
             responses={200: {"model": DocumentUploadResponse, "description": "An identical owned original already exists in this sharing scope"}})
def upload_document(
    response: Response,
    file: UploadFile = File(...),
    visibility: DocumentVisibility = Form(...),
    subject_id: UUID | None = Form(None),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: DocumentService = Depends(get_document_service),
) -> DocumentUploadResponse:
    document = service.upload(
        file.file, file.filename or "", file.content_type, visibility, subject_id, user
    )
    if service.last_upload_reused:
        response.status_code = 200
    elif document.visibility != DocumentVisibility.PRIVATE:
        # Private uploads are personal study material, not an administrative change.
        AuditLog(session).record(
            user, "document.upload", "document", document.id,
            f"Tải lên “{document.file_name}” ({document.visibility.value})",
            {"subject_id": str(document.subject_id) if document.subject_id else None},
        )
    return DocumentUploadResponse(
        **service.metadata_response(document, user).model_dump(),
        reused=service.last_upload_reused,
    )


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    response: Response,
    subject_id: UUID | None = None,
    visibility: DocumentVisibility | None = None,
    processing_status: DocumentProcessingStatus | None = None,
    uploader_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    q: str | None = Query(None, max_length=255),
    shared_only: bool = False,
    file_type: Literal["PDF", "DOC", "DOCX"] | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    user: User = Depends(get_current_user),
    service: DocumentService = Depends(get_document_service),
) -> list[DocumentResponse]:
    if shared_only and visibility == DocumentVisibility.PRIVATE:
        raise HTTPException(status_code=422, detail="shared_only is incompatible with PRIVATE visibility")
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from must not be after date_to")
    # Vietnam midnight on date.min precedes Python/PostgreSQL's supported
    # positive UTC year. Reject it as input rather than raising during count.
    if date_from == date.min or date_to == date.min:
        raise HTTPException(status_code=422, detail="Date filters must be on or after 0001-01-02")
    filters = {
        "subject_id": subject_id, "visibility": visibility, "processing_status": processing_status,
        "uploader_id": uploader_id, "q": q, "shared_only": shared_only,
        "file_type": file_type, "date_from": date_from, "date_to": date_to,
    }
    response.headers["X-Total-Count"] = str(
        service.count(user, **filters)
    )
    return service.metadata_responses(
        service.list(user, offset=offset, limit=limit, **filters), user,
    )


@router.get("/status-counts", response_model=DocumentStatusCountsResponse)
def document_status_counts(
    mine: bool = False,
    user: User = Depends(get_current_user),
    service: DocumentService = Depends(get_document_service),
) -> DocumentStatusCountsResponse:
    """Count by processing stage for the library header.

    ``mine`` counts the caller's own uploads and is open to every role. Without
    it the admin overview counts shared documents only; private libraries are
    never summed there.
    """
    if mine:
        scope: dict[str, object] = {"uploader_id": user.id}
    else:
        if user.role != UserRole.ADMIN:
            raise ForbiddenError("Insufficient permissions")
        scope = {"shared_only": True}
    counts = {
        status: service.count(user, processing_status=status, **scope)
        for status in DocumentProcessingStatus
    }
    return DocumentStatusCountsResponse(
        total=sum(counts.values()),
        uploaded=counts[DocumentProcessingStatus.UPLOADED],
        processing=counts[DocumentProcessingStatus.PROCESSING],
        ready=counts[DocumentProcessingStatus.READY],
        failed=counts[DocumentProcessingStatus.FAILED],
    )


@router.get("/private-owners", response_model=list[PrivateDocumentOwnerResponse])
def list_private_document_owners(
    response: Response,
    q: str | None = Query(None, max_length=255),
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=500),
    user: User = Depends(require_admin),
    service: DocumentService = Depends(get_document_service),
) -> list[PrivateDocumentOwnerResponse]:
    response.headers["X-Total-Count"] = str(service.count_private_owners(user, q))
    return service.private_owners(user, q=q, offset=offset, limit=limit)


@router.get("/private-owners/{uploader_id}", response_model=PrivateDocumentOwnerResponse)
def get_private_document_owner(
    uploader_id: UUID,
    user: User = Depends(require_admin),
    service: DocumentService = Depends(get_document_service),
) -> PrivateDocumentOwnerResponse:
    return service.private_owner(uploader_id, user)


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(
    document_id: UUID,
    user: User = Depends(get_current_user),
    service: DocumentService = Depends(get_document_service),
) -> DocumentResponse:
    return service.metadata_response(service.get(document_id, user), user)


@router.patch("/{document_id}", response_model=DocumentResponse)
def update_document_metadata(
    document_id: UUID,
    data: DocumentMetadataUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: DocumentService = Depends(get_document_service),
) -> DocumentResponse:
    existing = session.get(Document, document_id)
    previous = (existing.visibility, existing.subject_id) if existing is not None else None
    document = service.update_metadata(
        document_id, data.visibility, data.subject_id, user
    )
    changed = previous is not None and previous != (document.visibility, document.subject_id)
    if changed and (
        previous[0] != DocumentVisibility.PRIVATE
        or document.visibility != DocumentVisibility.PRIVATE
    ):
        AuditLog(session).record(
            user,
            "document.update",
            "document",
            document.id,
            f"Cập nhật phạm vi/môn học “{document.file_name}” ({document.visibility.value})",
            {
                "visibility": document.visibility.value,
                "subject_id": str(document.subject_id) if document.subject_id else None,
            },
        )
    return service.metadata_response(document, user)


@router.get("/{document_id}/file")
def get_document_file(
    document_id: UUID,
    user: User = Depends(get_current_user),
    service: DocumentService = Depends(get_document_service),
) -> FileResponse:
    path, name = service.file_path(document_id, user)
    return FileResponse(
        path,
        media_type=service.get(document_id, user).mime_type,
        filename=name,
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/{document_id}/content", response_model=DocumentContentResponse)
def get_document_content(
    document_id: UUID,
    response: Response,
    user: User = Depends(get_current_user),
    service: DocumentService = Depends(get_document_service),
) -> DocumentContentResponse:
    """Return authorized Word segments without generating a PDF or HTML."""
    content = service.content(document_id, user)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return content


@router.get("/{document_id}/preview", response_model=WordPreviewResponse)
def get_word_preview(
    document_id: UUID,
    response: Response,
    user: User = Depends(get_current_user),
    documents: DocumentService = Depends(get_document_service),
    preview: WordPreviewService = Depends(get_word_preview_service),
) -> WordPreviewResponse:
    """Render local-office pages after checking access and the unchanged original."""
    path, name = documents.file_path(document_id, user)
    result = preview.manifest(document_id, name, path)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return result


@router.get("/{document_id}/preview/pages/{page_number}")
def get_word_preview_page(
    document_id: UUID,
    page_number: int = PathParameter(..., ge=1, le=1000),
    preview_id: str = Query(..., min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$"),
    user: User = Depends(get_current_user),
    documents: DocumentService = Depends(get_document_service),
    preview: WordPreviewService = Depends(get_word_preview_service),
) -> Response:
    """Serve only a verified PNG page; cache hits repeat original-file authorization."""
    path, name = documents.file_path(document_id, user)
    data = preview.page_bytes(document_id, name, path, page_number, preview_id)
    return Response(
        content=data, media_type="image/png",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.post("/{document_id}/retry", response_model=DocumentResponse)
def retry_document(
    document_id: UUID,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: DocumentService = Depends(get_document_service),
) -> DocumentResponse:
    document = service.retry(document_id, user)
    if document.visibility != DocumentVisibility.PRIVATE:
        AuditLog(session).record(
            user, "document.retry", "document", document.id,
            f"Xử lý lại “{document.file_name}”",
        )
    return service.metadata_response(document, user)


@router.delete("/{document_id}", status_code=204)
def delete_document(
    document_id: UUID,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: DocumentService = Depends(get_document_service),
) -> Response:
    existing = session.get(Document, document_id)
    snapshot = (
        (existing.file_name, existing.visibility, existing.subject_id) if existing else None
    )
    service.delete(document_id, user)
    if snapshot and snapshot[1] != DocumentVisibility.PRIVATE:
        AuditLog(session).record(
            user, "document.delete", "document", document_id,
            f"Xóa “{snapshot[0]}”",
            {"subject_id": str(snapshot[2]) if snapshot[2] else None},
        )
    return Response(status_code=204)
