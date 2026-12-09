"""ADMIN-only research HTTP boundary; evaluation remains in application services."""

from threading import RLock
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.dependencies import get_db, require_admin
from app.core.exceptions import DomainError
from app.evaluation.dataset_spreadsheets import questions_xlsx_bytes, read_questions_xlsx
from app.models.user import User
from app.schemas.research import (
    ResearchDatasetCreate,
    ResearchQuestionsUpdate,
    ResearchRunCreate,
    ResearchScoreUpdate,
)
from app.services.research_datasets import MAX_CSV_BYTES, csv_bytes
from app.services.research_service import ResearchService

router = APIRouter(prefix="/research", tags=["Research"], dependencies=[Depends(require_admin)])
_service_lock = RLock()


def get_research_service(request: Request) -> ResearchService:
    """One filesystem coordinator/executor per application process."""
    with _service_lock:
        service = getattr(request.app.state, "research_service", None)
        if service is None:
            service = ResearchService(request.app.state.settings)
            request.app.state.research_service = service
        return service


@router.get("/documents")
def documents(
    session: Session = Depends(get_db),
    user: User = Depends(require_admin),
    service: ResearchService = Depends(get_research_service),
) -> list[dict[str, Any]]:
    return service.datasets.documents(session, user)


@router.get("/configs")
def configs(service: ResearchService = Depends(get_research_service)) -> list[dict[str, Any]]:
    return service.configs()


@router.get("/datasets")
def datasets(service: ResearchService = Depends(get_research_service)) -> list[dict[str, Any]]:
    return service.repository.list_datasets()


@router.post("/datasets", status_code=201)
def create_dataset(
    command: ResearchDatasetCreate,
    session: Session = Depends(get_db),
    service: ResearchService = Depends(get_research_service),
) -> dict[str, Any]:
    return service.datasets.create(
        session, command.name, [str(value) for value in command.document_ids]
    )


@router.get("/datasets/{identifier}")
def dataset(
    identifier: UUID, service: ResearchService = Depends(get_research_service)
) -> dict[str, Any]:
    return service.repository.get_dataset(str(identifier))


@router.put("/datasets/{identifier}/questions")
def update_questions(
    identifier: UUID,
    command: ResearchQuestionsUpdate,
    session: Session = Depends(get_db),
    service: ResearchService = Depends(get_research_service),
) -> dict[str, Any]:
    return service.datasets.update(
        session, str(identifier), command.questions, command.expected_revision
    )


@router.post("/datasets/{identifier}/questions/import")
def import_questions(
    identifier: UUID,
    file: UploadFile = File(...),
    expected_revision: int = Form(..., ge=0),
    session: Session = Depends(get_db),
    service: ResearchService = Depends(get_research_service),
) -> dict[str, Any]:
    filename = (file.filename or "").lower()
    if not filename.endswith((".csv", ".xlsx")):
        raise DomainError("Chọn file CSV UTF-8 hoặc XLSX để nhập bộ câu hỏi.")
    content = file.file.read(MAX_CSV_BYTES + 1)
    if filename.endswith(".xlsx"):
        content = csv_bytes(read_questions_xlsx(content))
    return service.datasets.import_csv(
        session, str(identifier), content, expected_revision
    )


@router.post("/datasets/{identifier}/validate")
def validate_dataset(
    identifier: UUID,
    session: Session = Depends(get_db),
    service: ResearchService = Depends(get_research_service),
) -> dict[str, Any]:
    return service.datasets.validate(session, str(identifier))


@router.get("/datasets/{identifier}/questions.csv")
def export_questions(
    identifier: UUID, service: ResearchService = Depends(get_research_service)
) -> Response:
    dataset = service.repository.get_dataset(str(identifier))
    return Response(
        csv_bytes(dataset["questions"]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="questions.csv"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/datasets/{identifier}/questions.xlsx")
def export_questions_xlsx(
    identifier: UUID, service: ResearchService = Depends(get_research_service)
) -> Response:
    """Export official dataset cells as inert strings in a single worksheet."""
    dataset = service.repository.get_dataset(str(identifier))
    return Response(
        questions_xlsx_bytes(dataset["questions"]),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="questions.xlsx"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/runs")
def runs(
    dataset_id: UUID | None = None, service: ResearchService = Depends(get_research_service)
) -> list[dict[str, Any]]:
    return service.runs(str(dataset_id) if dataset_id else None)


@router.post("/runs", status_code=202)
def start_run(
    command: ResearchRunCreate,
    session: Session = Depends(get_db),
    service: ResearchService = Depends(get_research_service),
) -> dict[str, Any]:
    return service.start_run(session, command)


@router.get("/runs/{identifier}")
def run(
    identifier: UUID, service: ResearchService = Depends(get_research_service)
) -> dict[str, Any]:
    return service.get_run(str(identifier))


@router.get("/runs/{identifier}/results")
def results(
    identifier: UUID, service: ResearchService = Depends(get_research_service)
) -> dict[str, Any]:
    return service.results(str(identifier))


@router.put("/runs/{identifier}/scores/{question_id:path}")
def score(
    identifier: UUID,
    question_id: str,
    command: ResearchScoreUpdate,
    service: ResearchService = Depends(get_research_service),
) -> dict[str, Any]:
    return service.save_score(str(identifier), question_id, command)


@router.get("/runs/{identifier}/artifacts/{name:path}")
def artifact(
    identifier: UUID, name: str, service: ResearchService = Depends(get_research_service)
) -> FileResponse:
    path = service.artifact(str(identifier), name)
    return FileResponse(
        path,
        filename=path.name,
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/runs/{identifier}/documents/{document_id}/file")
def frozen_document(
    identifier: UUID, document_id: UUID, service: ResearchService = Depends(get_research_service)
) -> FileResponse:
    path, name = service.document_file(str(identifier), str(document_id))
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=name,
        content_disposition_type="inline",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
