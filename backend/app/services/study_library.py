"""Independent lecturer questions, revision copies, recycle bin and Excel exchange."""

from uuid import UUID, uuid4

from pydantic import ValidationError
from sqlalchemy import select

from app.core.exceptions import DomainError, ForbiddenError, NotFoundError
from app.evaluation.dataset_spreadsheets import questions_xlsx_bytes, read_questions_xlsx
from app.models.document import Document
from app.models.study_set import StudySet
from app.models.user import User
from app.schemas.learning import StudyItem, StudySetCreate
from app.services.study_set_service import StudySetService, _now

HEADERS = ("Câu hỏi", "A", "B", "C", "D", "Đáp án", "Giải thích", "Trang")


def template() -> bytes:
    return questions_xlsx_bytes([], columns=HEADERS)


class StudyLibrary:
    def __init__(self, service: StudySetService, user: User):
        self.service = service
        self.db = service.session
        self.user = user

    def manage(self, subject_id: UUID):
        self.service.subject(subject_id)
        if not self.service.can_manage(subject_id, self.user):
            raise ForbiddenError("Bạn không phụ trách môn này.")

    def bank(self, subject_id: UUID):
        self.manage(subject_id)
        return list(self.db.scalars(select(StudySet).where(
            StudySet.kind == "bank", StudySet.subject_id == subject_id,
            StudySet.created_by == self.user.id, StudySet.deleted_at.is_(None),
        ).order_by(StudySet.updated_at.desc())))

    def save_questions(self, subject_id: UUID, items: list[StudyItem]):
        self.manage(subject_id)
        if not 1 <= len(items) <= 100:
            raise DomainError("Chọn từ 1 đến 100 câu.")
        normalized = self.service._check_items(items, subject_id)
        rows = [StudySet(
            kind="bank", subject_id=subject_id, created_by=self.user.id,
            title=item["question"][:200], items=[item], published=False,
        ) for item in normalized]
        self.db.add_all(rows)
        self.db.commit()
        return rows

    def bank_entry(self, entry_id: UUID):
        row = self.db.get(StudySet, entry_id, with_for_update=True)
        if not row or row.kind != "bank" or row.created_by != self.user.id or row.deleted_at:
            raise NotFoundError("Không tìm thấy câu hỏi.")
        self.manage(row.subject_id)
        return row

    def trash(self):
        rows = self.db.scalars(select(StudySet).where(
            StudySet.deleted_at.is_not(None), StudySet.kind.in_(["set", "bank"]),
        ).order_by(StudySet.deleted_at.desc()))
        return [row for row in rows if (row.kind == "set" or row.created_by == self.user.id)
                and self.service.can_manage(row.subject_id, self.user)]

    def restore(self, identifier: UUID):
        row = self.db.get(StudySet, identifier, with_for_update=True)
        if not row or not row.deleted_at or row.kind not in ("set", "bank") or (
            row.kind == "bank" and row.created_by != self.user.id
        ):
            raise NotFoundError("Không tìm thấy mục đã xóa.")
        self.manage(row.subject_id)
        row.deleted_at = None
        row.published = False
        self.db.commit()
        return row

    def versions(self, identifier: UUID):
        self.service._managed(identifier, self.user)
        return list(self.db.scalars(select(StudySet).where(
            StudySet.kind == "version", StudySet.version_of == identifier,
        ).order_by(StudySet.created_at.desc(), StudySet.id.desc())))

    def recover(self, identifier: UUID, revision: UUID):
        current = self.service._managed(identifier, self.user)
        row = self.db.get(StudySet, revision)
        if not row or row.kind != "version" or row.version_of != current.id:
            raise NotFoundError("Không tìm thấy phiên bản.")
        return self.service.create(StudySetCreate(
            title=("Khôi phục · " + row.title)[:200], subject_id=current.subject_id,
            items=row.items, description=row.description, time_limit_minutes=row.time_limit_minutes,
            class_group_id=row.class_group_id, attempt_limit=row.attempt_limit,
        ), self.user)

    def read_excel(self, subject_id: UUID, document_id: UUID, content: bytes):
        self.manage(subject_id)
        doc = self.db.get(Document, document_id)
        if not doc or doc.subject_id != subject_id or doc.processing_status.value != "READY":
            raise DomainError("Chọn tài liệu đã xử lý của môn này.")
        records = read_questions_xlsx(content, columns=HEADERS)
        if not 1 <= len(records) <= 100:
            raise DomainError("Tệp phải có từ 1 đến 100 câu.")
        items = []
        for number, r in enumerate(records, 2):
            try:
                key = r["Đáp án"].strip().upper()
                if key not in list("ABCD"):
                    raise DomainError(f"Dòng {number} cần đáp án A, B, C hoặc D.")
                items.append(StudyItem(
                    id=str(uuid4()), question=r["Câu hỏi"], options=[r[k] for k in "ABCD"],
                    correct_index="ABCD".index(key), explanation=r["Giải thích"],
                    source={"document_id": doc.id, "document_name": doc.file_name,
                            "page_number": int(r["Trang"])},
                ))
            except (ValueError, ValidationError):
                raise DomainError(f"Dòng {number} có câu hỏi, phương án hoặc trang không hợp lệ.") from None
        self.service._check_items(items, subject_id)
        return items

    def remove_question(self, identifier: UUID):
        self.bank_entry(identifier).deleted_at = _now()
        self.db.commit()
