"""Role features: study sets, practice progress, the citation notebook, pinned
questions, lecturer class insights, admin subject usage and the audit log."""

from urllib.parse import quote
from uuid import UUID
from fastapi import APIRouter, Depends, Query, Response, UploadFile
from sqlalchemy.orm import Session
from app.api.dependencies import get_configuration, get_current_user, get_db, require_admin
from app.api.v1.conversations import get_study_quiz_service
from app.core.config import Settings
from app.core.exceptions import ForbiddenError
from app.models.audit_event import AuditEvent
from app.models.pinned_question import PinnedQuestion
from app.models.saved_citation import SavedCitation
from app.models.user import User
from app.models.class_group import ClassGroup
from app.schemas.learning import (
    AuditEventResponse,
    ClassGroupCreate,
    ClassGroupMemberResponse,
    ClassGroupMembersUpdate,
    ClassGroupResponse,
    StudySetAnalysis,
    PinnedQuestionResponse,
    PinnedQuestionsUpdate,
    SavedCitationCreate,
    SavedCitationResponse,
    SavedCitationUpdate,
    StudyAttemptCreate,
    StudyAttemptResponse,
    StudyItem,
    StudyProgressResponse,
    StudySetAssignment,
    StudySetCreate,
    StudySetDraftRequest,
    StudySetDraftResponse,
    StudySetResponse,
    StudySetUpdate,
    SubjectInsightsResponse,
    SubjectUsageRow,
    TeachingSubjectSummary,
)
from app.services.audit_log import AuditLog
from app.services.class_group_service import ClassGroupService
from app.services.study_set_export import build_docx
from app.services.insights_service import InsightsService
from app.services.notebook_service import NotebookService
from app.services.pinned_question_service import PinnedQuestionService
from app.services.study_quiz_service import StudyQuizService
from app.services.study_library import StudyLibrary, analysis_xlsx, template
from app.services.study_set_service import StudySetService, _aware
from app.services.subject_membership_service import SubjectMembershipService


def _memberships(settings: Settings = Depends(get_configuration)) -> SubjectMembershipService:
    return SubjectMembershipService(settings)


def _study_sets(
    session: Session = Depends(get_db), memberships: SubjectMembershipService = Depends(_memberships)
) -> StudySetService:
    return StudySetService(session, memberships)


def _class_groups(
    session: Session = Depends(get_db), study_sets: StudySetService = Depends(_study_sets)
) -> ClassGroupService:
    return ClassGroupService(session, study_sets)


def _insights(
    session: Session = Depends(get_db), memberships: SubjectMembershipService = Depends(_memberships)
) -> InsightsService:
    return InsightsService(session, memberships)


def _pinned(
    session: Session = Depends(get_db), memberships: SubjectMembershipService = Depends(_memberships)
) -> PinnedQuestionService:
    return PinnedQuestionService(session, memberships)


# ---------- study sets ----------
study_sets = APIRouter(prefix="/study-sets", tags=["Study sets"])


@study_sets.get("", response_model=list[StudySetResponse])
def list_study_sets(
    subject_id: UUID | None = None,
    user: User = Depends(get_current_user),
    service: StudySetService = Depends(_study_sets),
) -> list[StudySetResponse]:
    rows = service.list(user, subject_id)
    takers = service.taker_counts(rows, user)
    own = service.own_results(rows, user)
    return [service.response(item, user, takers=takers, own=own) for item in rows]


@study_sets.post("/draft", response_model=StudySetDraftResponse)
def draft_study_set(
    data: StudySetDraftRequest,
    response: Response,
    user: User = Depends(get_current_user),
    service: StudySetService = Depends(_study_sets),
    quizzes: StudyQuizService = Depends(get_study_quiz_service),
) -> StudySetDraftResponse:
    """Generate candidate items from the subject's shared documents; nothing is saved."""
    service.subject(data.subject_id)
    if not service.can_manage(data.subject_id, user):
        raise ForbiddenError("Chỉ giảng viên phụ trách môn hoặc quản trị viên mới soạn được bộ ôn tập.")
    response.headers["Cache-Control"] = "no-store"
    return quizzes.draft_for_subject(data, user)


def library_access(service: StudySetService = Depends(_study_sets),
                   user: User = Depends(get_current_user)) -> StudyLibrary:
    return StudyLibrary(service, user)


@study_sets.get("/bank/{subject_id}")
def bank_entries(subject_id: UUID, lib: StudyLibrary = Depends(library_access)):
    return [{"id": row.id, "item": row.items[0]} for row in lib.bank(subject_id)]


@study_sets.post("/bank/{subject_id}", status_code=201)
def save_bank(subject_id: UUID, items: list[StudyItem], lib: StudyLibrary = Depends(library_access)):
    return [row.id for row in lib.save_questions(subject_id, items)]


@study_sets.put("/bank/items/{identifier}")
def edit_bank(identifier: UUID, item: StudyItem, lib: StudyLibrary = Depends(library_access)):
    row = lib.bank_entry(identifier)
    row.items = lib.service._check_items([item], row.subject_id)
    row.title = item.question[:200]
    lib.db.commit()
    return {"id": row.id, "item": row.items[0]}


@study_sets.delete("/bank/items/{identifier}", status_code=204)
def trash_question(identifier: UUID, lib: StudyLibrary = Depends(library_access)):
    lib.remove_question(identifier)
    return Response(status_code=204)


@study_sets.get("/trash")
def study_trash(lib: StudyLibrary = Depends(library_access)):
    return [{"id": row.id, "title": row.title, "kind": row.kind,
             "deleted_at": _aware(row.deleted_at), "subject_id": row.subject_id}
            for row in lib.trash()]


@study_sets.post("/trash/{identifier}/restore")
def restore_deleted(identifier: UUID, lib: StudyLibrary = Depends(library_access)):
    return {"id": lib.restore(identifier).id}


@study_sets.get("/{study_set_id}/versions", response_model=list[StudySetResponse])
def study_versions(study_set_id: UUID, lib: StudyLibrary = Depends(library_access)):
    return [lib.service.response(row, lib.user, with_items=True)
            for row in lib.versions(study_set_id)]


@study_sets.post("/{study_set_id}/versions/{revision}/restore", status_code=201)
def recover_version(study_set_id: UUID, revision: UUID, lib: StudyLibrary = Depends(library_access)):
    return {"id": lib.recover(study_set_id, revision).id}


@study_sets.get("/excel/template")
def excel_template(user: User = Depends(get_current_user)):
    return Response(template(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@study_sets.post("/excel/import", response_model=list[StudyItem])
def study_excel(subject_id: UUID, document_id: UUID, file: UploadFile,
                lib: StudyLibrary = Depends(library_access)):
    return lib.read_excel(subject_id, document_id, file.file.read(5 * 1024 * 1024 + 1))


@study_sets.post("/rewrite", response_model=StudyItem)
def rewrite_question(subject_id: UUID, item: StudyItem,
                     lib: StudyLibrary = Depends(library_access),
                     quizzes: StudyQuizService = Depends(get_study_quiz_service)):
    lib.manage(subject_id)
    lib.service._check_items([item], subject_id)
    generated = quizzes.rewrite(subject_id, item, lib.user)
    return StudyItem.model_validate({**generated.model_dump(), "id": item.id})


@study_sets.get("/{study_set_id}", response_model=StudySetResponse)
def get_study_set(
    study_set_id: UUID,
    user: User = Depends(get_current_user),
    service: StudySetService = Depends(_study_sets),
) -> StudySetResponse:
    row = service.get(study_set_id, user)
    return service.response(row, user, with_items=True, takers=service.taker_counts([row], user), own=service.own_results([row], user))


@study_sets.get("/{study_set_id}/analysis", response_model=StudySetAnalysis)
def study_set_analysis(
    study_set_id: UUID,
    response: Response,
    class_group_id: UUID | None = None,
    user: User = Depends(get_current_user),
    service: StudySetService = Depends(_study_sets),
) -> StudySetAnalysis:
    """Anonymous per-question results for the set's managers."""
    response.headers["Cache-Control"] = "no-store"
    return service.analysis(study_set_id, user, class_group_id)


@study_sets.get("/{study_set_id}/analysis.xlsx")
def export_study_set_analysis(
    study_set_id: UUID,
    class_group_id: UUID | None = None,
    user: User = Depends(get_current_user),
    service: StudySetService = Depends(_study_sets),
) -> Response:
    """Anonymous per-question class statistics exported as an Excel (.xlsx) workbook."""
    study_set = service.get(study_set_id, user)
    report = service.analysis(study_set_id, user, class_group_id)
    content = analysis_xlsx(report)
    name = f"{study_set.title} - thong ke ket qua.xlsx"
    return Response(
        content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": (
                f"attachment; filename=\"ket-qua-bo-on-tap.xlsx\"; filename*=UTF-8''{quote(name)}"
            ),
            "Cache-Control": "no-store",
        },
    )


@study_sets.get("/{study_set_id}/export")
def export_study_set(
    study_set_id: UUID,
    answers: bool = False,
    user: User = Depends(get_current_user),
    service: StudySetService = Depends(_study_sets),
) -> Response:
    """The set as a Word file: a student copy, or with answers for the lecturer."""
    study_set, subject = service.for_export(study_set_id, user)
    content = build_docx(
        title=study_set.title,
        subject=f"{subject.code} · {subject.name}",
        items=[StudyItem.model_validate(item) for item in study_set.items],
        with_answers=answers,
        description=study_set.description,
        time_limit_minutes=study_set.time_limit_minutes,
    )
    name = f"{study_set.title}{' - dap an' if answers else ''}.docx"
    return Response(
        content,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f"attachment; filename=\"bo-on-tap.docx\"; filename*=UTF-8''{quote(name)}",
            "Cache-Control": "no-store",
        },
    )


@study_sets.post("", response_model=StudySetResponse, status_code=201)
def create_study_set(
    data: StudySetCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: StudySetService = Depends(_study_sets),
) -> StudySetResponse:
    study_set = service.create(data, user)
    response = service.response(study_set, user, with_items=True)
    AuditLog(session).record(
        user,
        "study_set.create",
        "study_set",
        study_set.id,
        f"Tạo bộ ôn tập “{study_set.title}” ({response.item_count} câu) cho môn {response.subject_code}",
        {"subject_id": str(study_set.subject_id), "published": study_set.published},
    )
    return response


@study_sets.post("/{study_set_id}/assign", response_model=list[StudySetResponse], status_code=201)
def assign_study_set(
    study_set_id: UUID,
    data: StudySetAssignment,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: StudySetService = Depends(_study_sets),
) -> list[StudySetResponse]:
    copies = service.assign(study_set_id, data, user)
    result = [service.response(row, user) for row in copies]
    AuditLog(session).record(
        user, "study_set.create", "study_set", study_set_id,
        f"Giao bản sao bộ ôn tập cho {len(copies)} nhóm lớp",
        {"copies": [str(row.id) for row in copies]},
    )
    return result


@study_sets.patch("/{study_set_id}", response_model=StudySetResponse)
def update_study_set(
    study_set_id: UUID,
    data: StudySetUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: StudySetService = Depends(_study_sets),
) -> StudySetResponse:
    study_set = service.update(study_set_id, data, user)
    response = service.response(study_set, user, with_items=True)
    if data.published is not None and data.model_fields_set == {"published"}:
        summary = f"{'Phát hành' if data.published else 'Thu hồi'} bộ ôn tập “{study_set.title}”"
    else:
        summary = f"Sửa bộ ôn tập “{study_set.title}”"
    AuditLog(session).record(
        user,
        "study_set.update",
        "study_set",
        study_set_id,
        summary,
        {"fields": sorted(data.model_fields_set)},
    )
    return response


@study_sets.delete("/{study_set_id}", status_code=204)
def delete_study_set(
    study_set_id: UUID,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: StudySetService = Depends(_study_sets),
) -> Response:
    title, subject_id = service.delete(study_set_id, user)
    AuditLog(session).record(
        user,
        "study_set.delete",
        "study_set",
        study_set_id,
        f"Xóa bộ ôn tập “{title}”",
        {"subject_id": str(subject_id)},
    )
    return Response(status_code=204)


# ---------- practice attempts ----------
study_attempts = APIRouter(prefix="/study-attempts", tags=["Study sets"])


@study_attempts.post("", response_model=StudyAttemptResponse, status_code=201)
def record_attempt(
    data: StudyAttemptCreate,
    user: User = Depends(get_current_user),
    service: StudySetService = Depends(_study_sets),
) -> StudyAttemptResponse:
    return service.attempt_response(service.record_attempt(data, user))


@study_attempts.get("/progress", response_model=StudyProgressResponse)
def my_progress(
    user: User = Depends(get_current_user), service: StudySetService = Depends(_study_sets)
) -> StudyProgressResponse:
    return service.progress(user)


# ---------- citation notebook ----------
notebook = APIRouter(prefix="/notebook", tags=["Notebook"])


@notebook.get("", response_model=list[SavedCitationResponse])
def list_notebook(
    response: Response,
    q: str | None = Query(default=None, max_length=200),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
) -> list[SavedCitation]:
    service = NotebookService(session)
    response.headers["X-Total-Count"] = str(service.count(user, q=q))
    return service.list(user, q=q, offset=offset, limit=limit)


@notebook.get("/saved", response_model=dict[str, str])
def saved_sources(
    message_ids: list[UUID] = Query(default_factory=list, max_length=200),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
) -> dict[str, str]:
    """Which sources of these answers are already in the notebook."""
    saved = NotebookService(session).saved_source_ids(user, message_ids)
    return {str(source): str(entry) for source, entry in saved.items()}


@notebook.post("", response_model=SavedCitationResponse, status_code=201)
def save_citation(
    data: SavedCitationCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
) -> SavedCitation:
    return NotebookService(session).save(data, user)


@notebook.patch("/{entry_id}", response_model=SavedCitationResponse)
def update_citation(
    entry_id: UUID,
    data: SavedCitationUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
) -> SavedCitation:
    return NotebookService(session).update(entry_id, data, user)


@notebook.delete("/{entry_id}", status_code=204)
def delete_citation(
    entry_id: UUID,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
) -> Response:
    NotebookService(session).delete(entry_id, user)
    return Response(status_code=204)


# ---------- lecturer: teaching, insights and pinned questions ----------
teaching = APIRouter(prefix="/subjects", tags=["Subjects"])


@teaching.get("/teaching", response_model=list[TeachingSubjectSummary])
def my_teaching(
    user: User = Depends(get_current_user), service: InsightsService = Depends(_insights)
) -> list[TeachingSubjectSummary]:
    return service.teaching(user)


@teaching.get("/{subject_id}/insights", response_model=SubjectInsightsResponse)
def subject_insights(
    subject_id: UUID,
    days: int = Query(30, ge=7, le=180),
    user: User = Depends(get_current_user),
    service: InsightsService = Depends(_insights),
) -> SubjectInsightsResponse:
    return service.subject_insights(subject_id, user, days)


@teaching.get("/{subject_id}/pinned-questions", response_model=list[PinnedQuestionResponse])
def list_pinned(
    subject_id: UUID,
    user: User = Depends(get_current_user),
    service: PinnedQuestionService = Depends(_pinned),
) -> list[PinnedQuestion]:
    return service.list(subject_id, user)


@teaching.put("/{subject_id}/pinned-questions", response_model=list[PinnedQuestionResponse])
def replace_pinned(
    subject_id: UUID,
    data: PinnedQuestionsUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: PinnedQuestionService = Depends(_pinned),
) -> list[PinnedQuestion]:
    rows = service.replace(subject_id, data.questions, user)
    AuditLog(session).record(
        user,
        "subject.pinned",
        "subject",
        subject_id,
        f"Cập nhật {len(rows)} câu hỏi ghim",
        {"questions": data.questions},
    )
    return rows


# ---------- class groups ----------
@teaching.get("/{subject_id}/class-groups", response_model=list[ClassGroupResponse])
def list_class_groups(
    subject_id: UUID,
    user: User = Depends(get_current_user),
    service: ClassGroupService = Depends(_class_groups),
) -> list[ClassGroupResponse]:
    return [service.response(group) for group in service.list(subject_id, user)]


@teaching.get(
    "/{subject_id}/class-group-candidates", response_model=list[ClassGroupMemberResponse]
)
def class_group_candidates(
    subject_id: UUID,
    q: str | None = Query(None, max_length=100),
    user: User = Depends(get_current_user),
    service: ClassGroupService = Depends(_class_groups),
) -> list[ClassGroupMemberResponse]:
    return service.candidates(subject_id, q, user)


@teaching.post("/{subject_id}/class-groups", response_model=ClassGroupResponse, status_code=201)
def create_class_group(
    subject_id: UUID,
    data: ClassGroupCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: ClassGroupService = Depends(_class_groups),
) -> ClassGroupResponse:
    group = service.create(subject_id, data.name, user)
    AuditLog(session).record(
        user, "class_group.create", "class_group", group.id, f"Tạo nhóm lớp “{group.name}”",
        {"subject_id": str(subject_id)},
    )
    return service.response(group)


class_groups = APIRouter(prefix="/class-groups", tags=["Subjects"])


@class_groups.patch("/{group_id}", response_model=ClassGroupResponse)
def rename_class_group(
    group_id: UUID,
    data: ClassGroupCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: ClassGroupService = Depends(_class_groups),
) -> ClassGroupResponse:
    group = service.rename(group_id, data.name, user)
    AuditLog(session).record(
        user, "class_group.update", "class_group", group.id, f"Đổi tên nhóm lớp thành “{group.name}”",
        {"subject_id": str(group.subject_id)},
    )
    return service.response(group)


@class_groups.put("/{group_id}/members", response_model=ClassGroupResponse)
def set_class_group_members(
    group_id: UUID,
    data: ClassGroupMembersUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: ClassGroupService = Depends(_class_groups),
) -> ClassGroupResponse:
    group: ClassGroup = service.set_members(group_id, data.user_ids, user)
    AuditLog(session).record(
        user, "class_group.members", "class_group", group.id,
        f"Cập nhật {len(set(data.user_ids))} sinh viên của nhóm “{group.name}”",
        {"subject_id": str(group.subject_id)},
    )
    return service.response(group)


@class_groups.delete("/{group_id}", status_code=204)
def delete_class_group(
    group_id: UUID,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_db),
    service: ClassGroupService = Depends(_class_groups),
) -> Response:
    name, subject_id = service.delete(group_id, user)
    AuditLog(session).record(
        user, "class_group.delete", "class_group", group_id, f"Xóa nhóm lớp “{name}”",
        {"subject_id": str(subject_id)},
    )
    return Response(status_code=204)


# ---------- admin: usage and audit log ----------
admin = APIRouter(tags=["Admin"])


@admin.get("/admin/subject-usage", response_model=list[SubjectUsageRow])
def subject_usage(
    _: User = Depends(require_admin), service: InsightsService = Depends(_insights)
) -> list[SubjectUsageRow]:
    return service.usage()


@admin.get("/audit-events", response_model=list[AuditEventResponse])
def list_audit_events(
    response: Response,
    action: str | None = Query(default=None, max_length=64),
    q: str | None = Query(default=None, max_length=200),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    _: User = Depends(require_admin),
    session: Session = Depends(get_db),
) -> list[AuditEvent]:
    log = AuditLog(session)
    response.headers["X-Total-Count"] = str(log.count(action=action, q=q))
    return log.list(offset=offset, limit=limit, action=action, q=q)


routers = (study_sets, study_attempts, notebook, teaching, class_groups, admin)
