"""Role features: study sets, practice progress, the citation notebook, pinned
questions, class insights with a privacy floor, subject usage and the audit log."""

import importlib.util
from pathlib import Path
from uuid import UUID

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, func, inspect, select

from app.core.enums import (
    ConversationScope,
    DocumentProcessingStatus,
    DocumentVisibility,
    MessageRole,
    UserRole,
)
from app.core.security import create_access_token, hash_password
from app.models.audit_event import AuditEvent
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.models.message import Message
from app.models.message_source import MessageSource
from app.models.user import User
from app.services.insights_service import PRIVACY_FLOOR, keywords

API = "/api/v1"


def make_document(db, owner, subject_id, name, visibility=DocumentVisibility.SUBJECT, status=DocumentProcessingStatus.READY):
    document = Document(
        uploader_id=owner.id,
        subject_id=subject_id,
        file_name=name,
        stored_file_name=f"{name}-{owner.id}.pdf",
        file_path=f"/tmp/{name}.pdf",
        mime_type="application/pdf",
        file_size=100,
        visibility=visibility,
        processing_status=status,
    )
    db.add(document)
    db.commit()
    return document


def ask(db, learner, subject_id, document, question, page=3, rating=None):
    """Store one question and its sourced answer, as the chat would."""
    conversation = Conversation(
        user_id=learner.id,
        title=question[:60],
        scope=ConversationScope.SUBJECT,
        subject_id=subject_id,
    )
    db.add(conversation)
    db.flush()
    chunk = DocumentChunk(
        document_id=document.id,
        chunk_id=f"chunk-{conversation.id}",
        page_number=page,
        chunk_index=db.scalar(
            select(func.count()).where(DocumentChunk.document_id == document.id)
        ),
        text="Định tuyến tĩnh do quản trị viên cấu hình thủ công trên router.",
    )
    db.add(chunk)
    db.flush()
    db.add(Message(conversation_id=conversation.id, role=MessageRole.USER, content=question))
    answer = Message(
        conversation_id=conversation.id,
        role=MessageRole.ASSISTANT,
        content="Câu trả lời có nguồn.",
        feedback_rating=rating,
    )
    db.add(answer)
    db.flush()
    source = MessageSource(
        message_id=answer.id,
        document_id=document.id,
        document_chunk_id=chunk.id,
        page_number=page,
        score=0.9,
    )
    db.add(source)
    db.commit()
    return conversation, answer, source


def learner(db, settings, name):
    user = User(
        full_name=name,
        email=f"{name}@example.com",
        password_hash=hash_password("Test-password-123!"),
        role=UserRole.STUDENT,
    )
    db.add(user)
    db.commit()
    return user, {"Authorization": f"Bearer {create_access_token(user.id, settings)}"}


def item(document, index=1, question=None):
    return {
        "id": f"q{index}",
        "question": question or f"Câu hỏi {index} về định tuyến?",
        "options": ["Tĩnh", "Động", "Cả hai", "Không"],
        "correct_index": 0,
        "explanation": "Theo giáo trình.",
        "source": {"document_id": str(document.id), "document_name": document.file_name, "page_number": 3},
    }


@pytest.fixture
def shared(db, accounts, subject):
    return make_document(db, accounts["lecturer"], UUID(subject["id"]), "Mang-may-tinh.pdf")


# ---------- study sets ----------
def test_lecturer_creates_drafts_publishes_and_learner_practises(client, db, headers, subject, shared):
    body = {"subject_id": subject["id"], "title": "Ôn chương 3", "items": [item(shared, 1), item(shared, 2)]}
    assert client.post(f"{API}/study-sets", headers=headers["student"], json=body).status_code == 403
    created = client.post(f"{API}/study-sets", headers=headers["lecturer"], json=body)
    assert created.status_code == 201, created.text
    study_set = created.json()
    assert study_set["item_count"] == 2 and study_set["published"] is False
    assert study_set["can_manage"] is True and study_set["subject_code"] == "AI"

    # A draft stays hidden from learners.
    assert client.get(f"{API}/study-sets", headers=headers["student"]).json() == []
    assert client.get(f"{API}/study-sets/{study_set['id']}", headers=headers["student"]).status_code == 404

    published = client.patch(
        f"{API}/study-sets/{study_set['id']}", headers=headers["lecturer"], json={"published": True}
    )
    assert published.json()["published"] is True
    listed = client.get(f"{API}/study-sets", headers=headers["student"]).json()
    assert [entry["title"] for entry in listed] == ["Ôn chương 3"]
    assert listed[0]["can_manage"] is False and listed[0]["items"] is None
    opened = client.get(f"{API}/study-sets/{study_set['id']}", headers=headers["student"]).json()
    assert len(opened["items"]) == 2
    assert client.patch(
        f"{API}/study-sets/{study_set['id']}", headers=headers["student"], json={"title": "X"}
    ).status_code == 403

    attempt = client.post(
        f"{API}/study-attempts",
        headers=headers["student"],
        json={
            "study_set_id": study_set["id"],
            "title": "Ôn chương 3",
            "correct_count": 1,
            "total_count": 2,
            "review_items": [item(shared, 2)],
        },
    )
    assert attempt.status_code == 201
    assert attempt.json()["subject_id"] == subject["id"] and attempt.json()["review_count"] == 1
    progress = client.get(f"{API}/study-attempts/progress", headers=headers["student"]).json()
    assert progress["attempt_count"] == 1 and progress["average_percent"] == 50
    assert [entry["question"] for entry in progress["review_items"]] == ["Câu hỏi 2 về định tuyến?"]
    # Progress is personal.
    assert client.get(f"{API}/study-attempts/progress", headers=headers["other"]).json()["attempt_count"] == 0

    assert client.delete(f"{API}/study-sets/{study_set['id']}", headers=headers["lecturer"]).status_code == 204
    actions = list(db.scalars(select(AuditEvent.action).order_by(AuditEvent.created_at)))
    assert {"study_set.create", "study_set.update", "study_set.delete"} <= set(actions)


def test_study_sets_never_quote_private_documents(client, db, headers, accounts, subject):
    private = make_document(db, accounts["lecturer"], None, "rieng.pdf", DocumentVisibility.PRIVATE)
    db.commit()
    response = client.post(
        f"{API}/study-sets",
        headers=headers["lecturer"],
        json={"subject_id": subject["id"], "title": "Bộ", "items": [item(private)]},
    )
    assert response.status_code == 403


def test_attempt_needs_an_owned_conversation_or_visible_set(client, db, headers, accounts, subject, shared):
    conversation, _, _ = ask(db, accounts["student"], UUID(subject["id"]), shared, "Định tuyến tĩnh là gì?")
    body = {"conversation_id": str(conversation.id), "title": "Ôn nhanh", "correct_count": 3, "total_count": 4}
    assert client.post(f"{API}/study-attempts", headers=headers["other"], json=body).status_code == 404
    mine = client.post(f"{API}/study-attempts", headers=headers["student"], json=body)
    assert mine.status_code == 201 and mine.json()["subject_id"] == subject["id"]
    assert client.post(
        f"{API}/study-attempts", headers=headers["student"], json={"title": "x", "correct_count": 1, "total_count": 1}
    ).status_code == 422
    assert client.post(
        f"{API}/study-attempts", headers=headers["student"], json={**body, "correct_count": 5}
    ).status_code == 422


# ---------- composing a study set without a chat ----------
def add_chunks(db, document, pages):
    for index, page in enumerate(pages):
        db.add(
            DocumentChunk(
                document_id=document.id,
                chunk_id=f"{document.id}-{page}",
                page_number=page,
                chunk_index=index,
                text=f"Trang {page}: định tuyến tĩnh được cấu hình thủ công, định tuyến động dùng giao thức.",
            )
        )
    db.commit()


@pytest.fixture
def fake_quiz(client, monkeypatch):
    """Grounded generation without an LLM: one item per context chunk."""
    from types import SimpleNamespace

    from app.api.rag_dependencies import get_rag_service
    from app.rag.quiz_generator import GroundedQuizItem
    from app.services import study_quiz_service

    seen = []

    def generate(provider, context, *, question_count, answer_language, topic, avoid_questions=(), **_):
        seen.append([chunk.page_number for chunk in context])
        avoid = set(avoid_questions)
        return [
            GroundedQuizItem(
                question=f"Trang {chunk.page_number} nói gì?",
                options=["Tĩnh", "Động", "Cả hai", "Không"],
                correct_index=0,
                explanation="Theo giáo trình.",
                source=chunk,
            )
            for chunk in context
            if f"Trang {chunk.page_number} nói gì?" not in avoid
        ][:question_count]

    monkeypatch.setattr(study_quiz_service, "generate_grounded_quiz", generate)
    client.app.dependency_overrides[get_rag_service] = lambda: SimpleNamespace(
        _retriever=None, _llm_provider=None
    )
    yield seen
    client.app.dependency_overrides.pop(get_rag_service, None)


def test_lecturer_drafts_items_from_subject_documents(client, db, headers, accounts, subject, shared, fake_quiz):
    add_chunks(db, shared, [1, 2, 3, 4, 5])
    other = make_document(db, accounts["lecturer"], UUID(subject["id"]), "Khac.pdf")
    add_chunks(db, other, [1])
    private = make_document(db, accounts["lecturer"], None, "rieng.pdf", DocumentVisibility.PRIVATE)
    url = f"{API}/study-sets/draft"
    body = {"subject_id": subject["id"], "question_count": 3}

    assert client.post(url, headers=headers["student"], json=body).status_code == 403
    drafted = client.post(url, headers=headers["lecturer"], json=body)
    assert drafted.status_code == 200, drafted.text
    assert drafted.headers["cache-control"] == "no-store"
    assert len(drafted.json()["items"]) == 3

    one = client.post(
        url,
        headers=headers["lecturer"],
        json={**body, "document_ids": [str(shared.id)], "page_from": 2, "page_to": 3},
    )
    assert one.status_code == 200, one.text
    assert fake_quiz[-1] == [2, 3]
    pages = {entry["source"]["page_number"] for entry in one.json()["items"]}
    assert pages <= {2, 3} and {entry["source"]["document_name"] for entry in one.json()["items"]} == {"Mang-may-tinh.pdf"}

    # A page range only makes sense inside one document.
    assert client.post(url, headers=headers["lecturer"], json={**body, "page_from": 2}).status_code == 422
    # Private files and unknown documents are refused.
    refused = client.post(url, headers=headers["lecturer"], json={**body, "document_ids": [str(private.id)]})
    assert refused.status_code == 409
    # Nothing was stored.
    assert client.get(f"{API}/study-sets", headers=headers["lecturer"]).json() == []


def test_long_drafts_come_in_rounds_and_new_drafts_ask_new_questions(
    client, headers, db, subject, shared, fake_quiz
):
    add_chunks(db, shared, list(range(1, 26)))
    url = f"{API}/study-sets/draft"
    body = {"subject_id": subject["id"], "question_count": 20}

    first = client.post(url, headers=headers["lecturer"], json=body)
    assert first.status_code == 200, first.text
    items = first.json()["items"]
    questions = [entry["question"] for entry in items]
    assert len(questions) == 20 and len(set(questions)) == 20
    assert [entry["id"] for entry in items] == [f"quiz-{n}" for n in range(1, 21)]
    # Two model calls of ten; the second one reads passages the first did not cite.
    assert len(fake_quiz) == 2
    assert not set(fake_quiz[0][:10]) & set(fake_quiz[1][:10])

    again = client.post(
        url,
        headers=headers["lecturer"],
        json={
            **body,
            "question_count": 5,
            "avoid_questions": questions,
            "used_chunk_ids": [entry["source"]["chunk_id"] for entry in items],
        },
    )
    assert again.status_code == 200, again.text
    fresh = again.json()["items"]
    assert len(fresh) == 5 and not {entry["question"] for entry in fresh} & set(questions)

    everything = client.post(
        url,
        headers=headers["lecturer"],
        json={**body, "avoid_questions": [f"Trang {n} nói gì?" for n in range(1, 26)]},
    )
    assert everything.status_code == 409 and "hỏi hết" in everything.json()["detail"]
    assert client.post(url, headers=headers["lecturer"], json={**body, "question_count": 31}).status_code == 422


def test_a_failed_round_keeps_earlier_questions_and_uses_the_spare_round(
    client, headers, db, subject, shared, fake_quiz, monkeypatch
):
    from app.core.exceptions import LLMError
    from app.services import study_quiz_service

    add_chunks(db, shared, list(range(1, 31)))
    working = study_quiz_service.generate_grounded_quiz
    calls = []

    def flaky(*args, **kwargs):
        calls.append(1)
        if len(calls) == 2:
            raise LLMError("Language provider is busy")
        return working(*args, **kwargs)

    monkeypatch.setattr(study_quiz_service, "generate_grounded_quiz", flaky)
    response = client.post(
        f"{API}/study-sets/draft",
        headers=headers["lecturer"],
        json={"subject_id": subject["id"], "question_count": 20},
    )
    assert response.status_code == 200, response.text
    assert len(response.json()["items"]) == 20 and len(calls) == 3


def test_saved_items_cite_this_subject_on_real_pages(client, db, headers, accounts, subject, shared):
    add_chunks(db, shared, [1, 2, 3])
    url = f"{API}/study-sets"
    base = {"subject_id": subject["id"], "title": "Bộ"}
    too_far = item(shared)
    too_far["source"]["page_number"] = 9
    response = client.post(url, headers=headers["lecturer"], json={**base, "items": [item(shared, 1), too_far]})
    assert response.status_code == 400 and "Câu 2" in response.json()["detail"]

    major = client.get(f"{API}/subjects/{subject['id']}", headers=headers["admin"]).json()["major_id"]
    elsewhere = client.post(
        f"{API}/subjects",
        headers=headers["admin"],
        json={"major_id": major, "code": "NET", "name": "Mạng", "description": None},
    ).json()
    foreign = make_document(db, accounts["lecturer"], UUID(elsewhere["id"]), "Mang.pdf")
    response = client.post(url, headers=headers["lecturer"], json={**base, "items": [item(foreign)]})
    assert response.status_code == 400 and "môn khác" in response.json()["detail"]

    created = client.post(url, headers=headers["lecturer"], json={**base, "items": [item(shared, 1)]})
    assert created.status_code == 201
    edited = item(shared, 1, "Câu đã sửa?")
    edited["options"] = ["A", "B", "C", "D"]
    edited["correct_index"] = 2
    patched = client.patch(
        f"{url}/{created.json()['id']}", headers=headers["lecturer"], json={"items": [edited, item(shared, 2)]}
    )
    assert patched.status_code == 200
    saved = patched.json()["items"]
    assert saved[0]["question"] == "Câu đã sửa?" and saved[0]["correct_index"] == 2 and len(saved) == 2


# ---------- citation notebook ----------
def test_notebook_saves_snapshot_of_own_sources_only(client, db, headers, accounts, subject, shared):
    _, answer, source = ask(db, accounts["student"], UUID(subject["id"]), shared, "Định tuyến tĩnh là gì?")
    url = f"{API}/notebook"
    assert client.post(url, headers=headers["other"], json={"message_source_id": str(source.id)}).status_code == 403
    saved = client.post(url, headers=headers["student"], json={"message_source_id": str(source.id), "note": " Nhớ ví dụ "})
    assert saved.status_code == 201
    entry = saved.json()
    assert entry["question"] == "Định tuyến tĩnh là gì?" and entry["page_number"] == 3
    assert entry["document_name"] == "Mang-may-tinh.pdf" and "thủ công" in entry["excerpt"]
    assert entry["note"] == "Nhớ ví dụ"
    assert client.post(url, headers=headers["student"], json={"message_source_id": str(source.id)}).status_code == 409

    listed = client.get(url, headers=headers["student"], params={"q": "tĩnh"})
    assert listed.headers["X-Total-Count"] == "1"
    assert client.get(url, headers=headers["student"], params={"q": "không có"}).json() == []
    assert client.get(url, headers=headers["other"]).json() == []
    saved_ids = client.get(f"{url}/saved", headers=headers["student"], params={"message_ids": [str(answer.id)]})
    assert saved_ids.json() == {str(source.id): entry["id"]}

    assert client.patch(f"{url}/{entry['id']}", headers=headers["other"], json={"note": "x"}).status_code == 404
    edited = client.patch(f"{url}/{entry['id']}", headers=headers["student"], json={"note": "Ôn lại"})
    assert edited.json()["note"] == "Ôn lại"
    assert client.delete(f"{url}/{entry['id']}", headers=headers["student"]).status_code == 204
    assert client.get(url, headers=headers["student"]).headers["X-Total-Count"] == "0"


# ---------- pinned questions ----------
def test_lecturer_pins_questions_learners_read_them(client, db, headers, subject):
    url = f"{API}/subjects/{subject['id']}/pinned-questions"
    body = {"questions": ["  Định tuyến tĩnh là gì? ", "định tuyến tĩnh là gì?", "", "So sánh RIP và OSPF"]}
    assert client.put(url, headers=headers["student"], json=body).status_code == 403
    pinned = client.put(url, headers=headers["lecturer"], json=body)
    assert pinned.status_code == 200
    assert [row["text"] for row in pinned.json()] == ["Định tuyến tĩnh là gì?", "So sánh RIP và OSPF"]
    assert [row["position"] for row in client.get(url, headers=headers["student"]).json()] == [0, 1]
    assert client.put(url, headers=headers["lecturer"], json={"questions": ["x"] * 9}).status_code == 422
    assert client.put(url, headers=headers["lecturer"], json={"questions": []}).json() == []
    assert db.scalar(select(AuditEvent).where(AuditEvent.action == "subject.pinned")) is not None


def test_restricted_subject_hides_pins_from_outsiders(client, headers, accounts, subject):
    client.put(
        f"{API}/subjects/{subject['id']}/policy",
        headers=headers["admin"],
        json={"restricted": True, "lecturer_ids": [str(accounts["lecturer"].id)], "student_ids": [str(accounts["student"].id)]},
    )
    url = f"{API}/subjects/{subject['id']}/pinned-questions"
    assert client.put(url, headers=headers["lecturer"], json={"questions": ["Câu hỏi"]}).status_code == 200
    assert client.get(url, headers=headers["student"]).status_code == 200
    assert client.get(url, headers=headers["other"]).status_code == 403


# ---------- teaching overview and class insights ----------
def test_teaching_lists_assigned_and_shared_subjects_with_counts(client, db, headers, accounts, subject, shared):
    make_document(db, accounts["lecturer"], UUID(subject["id"]), "loi.pdf", status=DocumentProcessingStatus.FAILED)
    db.commit()
    ask(db, accounts["student"], UUID(subject["id"]), shared, "Định tuyến tĩnh là gì?")
    assert client.get(f"{API}/subjects/teaching", headers=headers["student"]).status_code == 403
    rows = client.get(f"{API}/subjects/teaching", headers=headers["lecturer"]).json()
    assert len(rows) == 1
    row = rows[0]
    assert row["subject_code"] == "AI" and row["is_assigned"] is False
    assert (row["document_count"], row["ready_count"], row["failed_count"]) == (2, 1, 1)
    assert row["question_count_7d"] == 1

    client.put(
        f"{API}/subjects/{subject['id']}/policy",
        headers=headers["admin"],
        json={"lecturer_ids": [str(accounts["lecturer"].id)], "student_ids": [str(accounts["student"].id)]},
    )
    row = client.get(f"{API}/subjects/teaching", headers=headers["lecturer"]).json()[0]
    assert row["is_assigned"] is True and row["student_count"] == 1


def test_insights_withhold_question_texts_below_privacy_floor(client, db, settings, headers, accounts, subject, shared):
    subject_id = UUID(subject["id"])
    ask(db, accounts["student"], subject_id, shared, "Định tuyến tĩnh hoạt động thế nào?", rating="UNHELPFUL")
    # A lecturer's own test question is not class activity.
    ask(db, accounts["lecturer"], subject_id, shared, "Câu thử của giảng viên")
    url = f"{API}/subjects/{subject['id']}/insights"
    assert client.get(url, headers=headers["student"]).status_code == 403
    few = client.get(url, headers=headers["lecturer"]).json()
    assert few["question_count"] == 1 and few["learner_count"] == 1
    assert few["recent_questions"] == [] and few["unhelpful_questions"] == []
    assert few["unhelpful_count"] == 1 and few["privacy_floor"] == PRIVACY_FLOOR
    assert few["top_pages"][0]["page_number"] == 3
    assert len(few["daily_questions"]) == 30 and few["daily_questions"][-1]["count"] == 1

    for index in range(PRIVACY_FLOOR - 1):
        user, _ = learner(db, settings, f"hoc-vien-{index}")
        ask(db, user, subject_id, shared, f"Định tuyến tĩnh khác định tuyến động ở đâu {index}?", page=5, rating="HELPFUL")
    many = client.get(url, headers=headers["lecturer"]).json()
    assert many["learner_count"] == PRIVACY_FLOOR and many["question_count"] == PRIVACY_FLOOR
    assert len(many["recent_questions"]) == PRIVACY_FLOOR
    assert [question["text"] for question in many["unhelpful_questions"]] == ["Định tuyến tĩnh hoạt động thế nào?"]
    assert many["helpful_count"] == PRIVACY_FLOOR - 1
    assert "định tuyến" in {keyword["term"] for keyword in many["keywords"]}
    assert "user_id" not in str(many)


def test_restricted_subject_insights_need_assignment(client, db, settings, headers, accounts, subject):
    client.put(f"{API}/subjects/{subject['id']}/policy", headers=headers["admin"], json={"restricted": True})
    url = f"{API}/subjects/{subject['id']}/insights"
    assert client.get(url, headers=headers["lecturer"]).status_code == 403
    assert client.get(url, headers=headers["admin"]).status_code == 200
    assert client.get(f"{API}/subjects/{subject['id']}/insights?days=3", headers=headers["admin"]).status_code == 422


def test_keywords_prefer_topic_terms_over_function_words():
    terms = [entry.term for entry in keywords([
        "Định tuyến tĩnh là gì?",
        "Cho biết định tuyến động và DHCP",
        "Giải thích DHCP và định tuyến",
    ])]
    assert terms[0] == "định tuyến"
    assert "dhcp" in terms
    assert "là" not in terms and "gì" not in terms
    split = [entry.term for entry in keywords([
        "Tóm tắt nội dung chính về giao thức định tuyến",
        "Tóm tắt nội dung chính về giao thức OSPF",
        "Giao thức định tuyến động",
    ])]
    assert "giao thức" in split and "định tuyến" in split
    assert not {"tóm tắt", "nội dung", "tắt nội", "dung chính", "thức định"} & set(split)


# ---------- admin: usage and audit log ----------
def test_admin_usage_and_audit_log(client, db, headers, accounts, subject, shared):
    ask(db, accounts["student"], UUID(subject["id"]), shared, "Định tuyến tĩnh là gì?", rating="HELPFUL")
    assert client.get(f"{API}/admin/subject-usage", headers=headers["lecturer"]).status_code == 403
    usage = client.get(f"{API}/admin/subject-usage", headers=headers["admin"]).json()
    assert usage == [
        {
            "subject_id": subject["id"],
            "subject_code": "AI",
            "subject_name": "Trí tuệ nhân tạo",
            "document_count": 1,
            "failed_count": 0,
            "conversation_count": 1,
            "question_count": 1,
            "answer_count": 1,
            "sourced_answer_count": 1,
            "helpful_count": 1,
            "unhelpful_count": 0,
            "study_set_count": 0,
        }
    ]

    client.patch(f"{API}/users/{accounts['other'].id}/status", headers=headers["admin"], json={"is_active": False})
    assert client.get(f"{API}/audit-events", headers=headers["lecturer"]).status_code == 403
    events = client.get(f"{API}/audit-events", headers=headers["admin"])
    assert int(events.headers["X-Total-Count"]) >= 3  # major + subject from the fixture, user status
    actions = [event["action"] for event in events.json()]
    assert {"user.status", "major.create", "subject.create"} <= set(actions)
    subjects_only = client.get(f"{API}/audit-events", headers=headers["admin"], params={"action": "subject"}).json()
    assert {event["action"] for event in subjects_only} == {"subject.create"}
    found = client.get(f"{API}/audit-events", headers=headers["admin"], params={"q": "Khóa tài khoản"}).json()
    assert [event["actor_name"] for event in found] == ["admin"]


def test_private_uploads_stay_out_of_the_audit_log(client, db, headers, rag_resources, pdf_bytes, subject):
    files = {"file": ("ca-nhan.pdf", pdf_bytes, "application/pdf")}
    client.post(f"{API}/documents", headers=headers["student"], files=files, data={"visibility": "PRIVATE"})
    assert db.scalar(select(AuditEvent).where(AuditEvent.action == "document.upload")) is None
    files = {"file": ("chung.pdf", pdf_bytes, "application/pdf")}
    shared = client.post(
        f"{API}/documents",
        headers=headers["lecturer"],
        files=files,
        data={"visibility": "SUBJECT", "subject_id": subject["id"]},
    )
    assert shared.status_code == 201
    event = db.scalar(select(AuditEvent).where(AuditEvent.action == "document.upload"))
    assert event is not None and "chung.pdf" in event.summary
    assert client.delete(f"{API}/documents/{shared.json()['id']}", headers=headers["lecturer"]).status_code == 204
    assert db.scalar(select(AuditEvent).where(AuditEvent.action == "document.delete")) is not None


# ---------- migration ----------
def test_learning_migration_only_adds_its_tables_and_rolls_back():
    path = Path(__file__).parents[2] / "alembic/versions/1c7e4b92d5a0_learning_roles.py"
    spec = importlib.util.spec_from_file_location("learning_roles_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    assert migration.down_revision == "d3f71a2c9b60"
    engine = create_engine("sqlite://")
    new_tables = {"study_sets", "study_attempts", "saved_citations", "pinned_questions", "audit_events"}
    with engine.begin() as connection:
        from sqlalchemy import text

        connection.execute(text("CREATE TABLE users (id TEXT PRIMARY KEY)"))
        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()
        assert set(inspect(connection).get_table_names()) == {"users"} | new_tables
        migration.downgrade()
        assert inspect(connection).get_table_names() == ["users"]
