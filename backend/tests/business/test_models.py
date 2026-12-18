"""Model naming, constraints and relational persistence tests."""

import uuid
import pytest
from sqlalchemy import create_engine, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.db.base import Base
from app.models import (
    User,
    Major,
    Subject,
    Document,
    DocumentChunk,
    Conversation,
    MessageSource,
)
from app.core.enums import (
    UserRole,
    ConversationScope,
)


def test_exact_tables_and_enum_values() -> None:
    assert set(Base.metadata.tables) == {
        "users",
        "majors",
        "subjects",
        "documents",
        "document_chunks",
        "conversations",
        "messages",
        "message_sources",
        "study_sets",
        "study_attempts",
        "saved_citations",
        "pinned_questions",
        "audit_events",
        "class_groups",
        "class_group_members",
    }
    assert [role.value for role in UserRole] == ["ADMIN", "LECTURER", "STUDENT"]
    assert [scope.value for scope in ConversationScope] == [
        "DOCUMENT",
        "SUBJECT",
        "PRIVATE_DOCUMENT",
    ]


def test_uuid_defaults_and_unique_subject_code_per_major() -> None:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        user = User(
            full_name="Tên",
            email="test@example.com",
            password_hash="hash",
            role=UserRole.STUDENT,
        )
        major = Major(code="AI", name="Trí tuệ nhân tạo")
        session.add_all([user, major])
        session.flush()
        assert isinstance(user.id, uuid.UUID)
        assert user.is_active is True
        assert user.created_at is not None
        session.add_all(
            [
                Subject(major_id=major.id, code="ML", name="A"),
                Subject(major_id=major.id, code="ML", name="B"),
            ]
        )
        with pytest.raises(IntegrityError):
            session.flush()


def test_all_foreign_keys_and_metadata_only_vectors() -> None:
    expected = {"users", "subjects"}
    assert {fk.column.table.name for fk in Document.__table__.foreign_keys} == expected
    assert "embedding" not in DocumentChunk.__table__.columns
    assert MessageSource.__table__.c.document_chunk_id.nullable
    assert inspect(Conversation).columns.scope.type.enum_class is ConversationScope
