"""Repositories perform real persistence and scoped database queries."""

from app.core.enums import UserRole, DocumentVisibility, DocumentProcessingStatus
from app.models import User, Major, Subject, Document
from app.repositories.user_repository import UserRepository
from app.repositories.major_repository import MajorRepository
from app.repositories.subject_repository import SubjectRepository
from app.repositories.document_repository import DocumentRepository


def test_user_lookup_and_major_persistence(db) -> None:
    users = UserRepository(db)
    user = users.add(
        User(
            full_name="Người dùng",
            email="test@example.com",
            password_hash="hash",
            role=UserRole.STUDENT,
        )
    )
    db.commit()
    assert users.get(user.id) is user
    assert users.get_by_email("test@example.com") is user
    assert users.get_by_email("missing@example.com") is None
    majors = MajorRepository(db)
    major = majors.add(Major(code="IT", name="Công nghệ thông tin"))
    db.commit()
    assert majors.get_by_code("IT") is major
    assert majors.list() == [major]


def test_subject_filter_and_document_visibility_queries(db) -> None:
    user = User(
        full_name="A", email="a@example.com", password_hash="h", role=UserRole.STUDENT
    )
    other = User(
        full_name="B", email="b@example.com", password_hash="h", role=UserRole.STUDENT
    )
    major = Major(code="A", name="A")
    db.add_all([user, other, major])
    db.flush()
    subject = Subject(major_id=major.id, code="S", name="S")
    db.add(subject)
    db.flush()
    assert SubjectRepository(db).list(major_id=major.id) == [subject]

    def document(owner, visibility, i):
        return Document(
            uploader_id=owner.id,
            subject_id=subject.id,
            file_name=f"{i}.pdf",
            stored_file_name=f"{i}.pdf",
            file_path=f"/{i}.pdf",
            mime_type="application/pdf",
            file_size=1,
            visibility=visibility,
            processing_status=DocumentProcessingStatus.READY,
        )

    mine = document(user, DocumentVisibility.PRIVATE, 1)
    hidden = document(other, DocumentVisibility.PRIVATE, 2)
    shared = document(other, DocumentVisibility.SUBJECT, 3)
    db.add_all([mine, hidden, shared])
    db.commit()
    results = DocumentRepository(db).list_accessible(user)
    assert {item.id for item in results} == {mine.id, shared.id}
    assert (
        len(
            DocumentRepository(db).list_accessible(
                user, visibility=DocumentVisibility.PRIVATE
            )
        )
        == 1
    )
