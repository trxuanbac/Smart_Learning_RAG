# ruff: noqa: F811 - pytest fixtures are imported from test_learning_roles
"""Class groups, timed sets with due dates, server-side scoring, per-question
results, the spaced review schedule, Word export and draft quality controls."""

import io
import zipfile
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import UUID

from sqlalchemy import select

from app.models.study_set import StudyAttempt
from tests.business.test_learning_roles import (  # noqa: F401 - fixtures
    API,
    add_chunks,
    fake_quiz,
    item,
    make_document,
    shared,
)


def make_set(client, headers, subject, shared, **extra):
    body = {
        "subject_id": subject["id"],
        "title": "Ôn định tuyến",
        "items": [item(shared, 1), item(shared, 2), item(shared, 3)],
        "published": True,
        **extra,
    }
    response = client.post(f"{API}/study-sets", headers=headers["lecturer"], json=body)
    assert response.status_code == 201, response.text
    return response.json()


def answer(client, headers, who, study_set, choices, **extra):
    """Submit one quiz round; ``choices`` maps item number to the option picked."""
    answers = [
        {
            "item_id": f"q{n}",
            "question": f"Câu hỏi {n} về định tuyến?",
            "chosen": choices.get(n),
            "correct": True,  # the server recomputes this
        }
        for n in (1, 2, 3)
    ]
    response = client.post(
        f"{API}/study-attempts",
        headers=headers[who],
        json={
            "study_set_id": study_set["id"],
            "mode": "quiz",
            "title": study_set["title"],
            "correct_count": 3,
            "total_count": 3,
            "answers": answers,
            **extra,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


# ---------- class groups ----------
def test_groups_limit_a_set_to_their_members(client, db, headers, accounts, subject, shared):
    url = f"{API}/subjects/{subject['id']}/class-groups"
    assert client.post(url, headers=headers["student"], json={"name": "Nhóm 1"}).status_code == 403
    group = client.post(url, headers=headers["lecturer"], json={"name": "Nhóm 1"})
    assert group.status_code == 201, group.text
    group = group.json()
    assert client.post(url, headers=headers["lecturer"], json={"name": "nhóm 1"}).status_code == 409

    members = f"{API}/class-groups/{group['id']}/members"
    # Only active students may join.
    refused = client.put(members, headers=headers["lecturer"], json={"user_ids": [str(accounts["lecturer"].id)]})
    assert refused.status_code == 400
    joined = client.put(members, headers=headers["lecturer"], json={"user_ids": [str(accounts["student"].id)]})
    assert joined.status_code == 200 and joined.json()["member_count"] == 1

    found = client.get(
        f"{API}/subjects/{subject['id']}/class-group-candidates", headers=headers["lecturer"], params={"q": "oth"}
    )
    assert [row["email"] for row in found.json()] == ["other@example.com"]

    assigned = make_set(client, headers, subject, shared, class_group_id=group["id"])
    assert assigned["class_group_name"] == "Nhóm 1"
    everyone = make_set(client, headers, subject, shared, title="Cả lớp")

    def visible(who):
        return {row["id"] for row in client.get(f"{API}/study-sets", headers=headers[who]).json()}

    assert visible("student") == {assigned["id"], everyone["id"]}
    assert visible("other") == {everyone["id"]}
    assert client.get(f"{API}/study-sets/{assigned['id']}", headers=headers["other"]).status_code == 404

    # A group of another subject is refused.
    major = client.get(f"{API}/subjects/{subject['id']}", headers=headers["admin"]).json()["major_id"]
    elsewhere = client.post(
        f"{API}/subjects",
        headers=headers["admin"],
        json={"major_id": major, "code": "NET2", "name": "Mạng 2", "description": None},
    ).json()
    foreign = client.post(
        f"{API}/subjects/{elsewhere['id']}/class-groups", headers=headers["admin"], json={"name": "Nhóm A"}
    ).json()
    moved = client.patch(
        f"{API}/study-sets/{everyone['id']}", headers=headers["lecturer"], json={"class_group_id": foreign["id"]}
    )
    assert moved.status_code == 400

    # Deleting the group hands its sets back to the whole subject.
    assert client.delete(f"{API}/class-groups/{group['id']}", headers=headers["lecturer"]).status_code == 204
    assert visible("other") == {assigned["id"], everyone["id"]}
    listed = client.get(url, headers=headers["lecturer"]).json()
    assert listed == []


# ---------- timing, scoring and results ----------
def test_timed_sets_validate_their_settings(client, headers, subject, shared):
    body = {"subject_id": subject["id"], "title": "Thi", "items": [item(shared, 1)]}
    assert (
        client.post(f"{API}/study-sets", headers=headers["lecturer"], json={**body, "due_at": "2026-12-20T10:00:00"}).status_code
        == 422
    )
    assert (
        client.post(f"{API}/study-sets", headers=headers["lecturer"], json={**body, "time_limit_minutes": 0}).status_code
        == 422
    )
    created = make_set(client, headers, subject, shared, time_limit_minutes=15, due_at="2026-12-20T10:00:00+07:00")
    assert created["time_limit_minutes"] == 15
    assert datetime.fromisoformat(created["due_at"]) == datetime(2026, 12, 20, 3, tzinfo=timezone.utc)
    cleared = client.patch(
        f"{API}/study-sets/{created['id']}", headers=headers["lecturer"], json={"time_limit_minutes": None, "due_at": None}
    ).json()
    assert cleared["time_limit_minutes"] is None and cleared["due_at"] is None


def test_the_server_scores_rounds_and_marks_late_ones(client, headers, subject, shared):
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    study_set = make_set(client, headers, subject, shared, due_at=past, time_limit_minutes=10)
    # Item 1 right, item 2 wrong, item 3 unanswered when time ran out.
    attempt = answer(client, headers, "student", study_set, {1: 0, 2: 1}, duration_seconds=600)
    assert (attempt["correct_count"], attempt["total_count"]) == (1, 3)
    assert attempt["late"] is True and attempt["duration_seconds"] == 600

    bogus = client.post(
        f"{API}/study-attempts",
        headers=headers["student"],
        json={
            "study_set_id": study_set["id"],
            "title": "x",
            "correct_count": 1,
            "total_count": 1,
            "answers": [{"item_id": "nope", "question": "?", "chosen": 0, "correct": True}],
        },
    )
    assert bogus.status_code == 400


def test_results_per_question_use_each_students_first_round(client, headers, accounts, subject, shared):
    study_set = make_set(client, headers, subject, shared)
    answer(client, headers, "student", study_set, {1: 0, 2: 1, 3: 0})
    answer(client, headers, "student", study_set, {1: 0, 2: 0, 3: 0})  # practising again
    answer(client, headers, "other", study_set, {1: 2, 2: 0})
    url = f"{API}/study-sets/{study_set['id']}/analysis"

    assert client.get(url, headers=headers["student"]).status_code == 403
    result = client.get(url, headers=headers["lecturer"])
    assert result.status_code == 200 and result.headers["cache-control"] == "no-store"
    data = result.json()
    assert (data["attempt_count"], data["student_count"]) == (3, 2)
    assert data["average_percent"] == 50  # 2/3 and 1/3 on the first rounds
    first, second, third = data["items"]
    assert (first["correct"], first["answered"], first["correct_percent"]) == (1, 2, 50)
    assert first["choices"] == [1, 0, 1, 0, 0]
    assert second["choices"] == [1, 1, 0, 0, 0]
    assert third["choices"] == [1, 0, 0, 0, 1]  # the last slot: not answered

    # The set list tells managers how many students took it; learners never see it.
    listed = client.get(f"{API}/study-sets", headers=headers["lecturer"]).json()
    assert [row["taker_count"] for row in listed if row["id"] == study_set["id"]] == [2]
    seen = client.get(f"{API}/study-sets", headers=headers["student"]).json()
    assert all(row["taker_count"] is None for row in seen)
    # Each caller also gets their own rounds and best score on every set.
    mine = next(row for row in seen if row["id"] == study_set["id"])
    assert (mine["my_attempt_count"], mine["my_best_percent"]) == (2, 100)
    lecturer_row = next(row for row in listed if row["id"] == study_set["id"])
    assert (lecturer_row["my_attempt_count"], lecturer_row["my_best_percent"]) == (0, None)

    group = client.post(
        f"{API}/subjects/{subject['id']}/class-groups", headers=headers["lecturer"], json={"name": "Nhóm 2"}
    ).json()
    client.put(
        f"{API}/class-groups/{group['id']}/members",
        headers=headers["lecturer"],
        json={"user_ids": [str(accounts["other"].id)]},
    )
    only = client.get(url, headers=headers["lecturer"], params={"class_group_id": group["id"]}).json()
    assert only["student_count"] == 1 and only["items"][0]["choices"] == [0, 0, 1, 0, 0]

    excel_url = f"{url}.xlsx"
    assert client.get(excel_url, headers=headers["student"]).status_code == 403
    excel = client.get(excel_url, headers=headers["lecturer"], params={"class_group_id": group["id"]})
    assert excel.status_code == 200 and excel.headers["cache-control"] == "no-store"
    assert excel.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert "filename*=UTF-8''" in excel.headers["content-disposition"]
    with zipfile.ZipFile(io.BytesIO(excel.content)) as archive:
        sheet_xml = archive.read("xl/worksheets/sheet1.xml").decode()
    assert "Tỉ lệ đúng (%)" in sheet_xml and "Câu hỏi 1 về định tuyến?" in sheet_xml
    assert "0%" in sheet_xml and "Trang 3" in sheet_xml


# ---------- spaced review ----------
def _age(db, days):
    """Move every recorded round ``days`` into the past."""
    for attempt in db.scalars(select(StudyAttempt)):
        attempt.created_at = attempt.created_at - timedelta(days=days)
    db.commit()


def _review(client, headers, study_set, chosen):
    response = client.post(
        f"{API}/study-attempts",
        headers=headers["student"],
        json={
            "mode": "review",
            "title": "Ôn lại câu đã sai",
            "correct_count": 0,
            "total_count": 1,
            "answers": [
                {
                    "study_set_id": study_set["id"],
                    "item_id": "q2",
                    "question": "Câu hỏi 2 về định tuyến?",
                    "chosen": chosen,
                    "correct": False,
                }
            ],
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_missed_questions_come_back_on_a_widening_schedule(client, db, headers, subject, shared):
    study_set = make_set(client, headers, subject, shared)
    answer(client, headers, "student", study_set, {1: 0, 2: 1, 3: 0})

    def progress():
        return client.get(f"{API}/study-attempts/progress", headers=headers["student"]).json()

    now = progress()
    assert [entry["item"]["id"] for entry in now["review_queue"]] == ["q2"]
    assert now["review_items"][0]["question"] == "Câu hỏi 2 về định tuyến?"
    assert now["average_percent"] == 67

    # A correct review waits a day, then three, then seven; the fourth retires it.
    for waited in (1, 3, 7):
        assert _review(client, headers, study_set, 0)["correct_count"] == 1
        later = progress()
        assert later["review_queue"] == [] and later["upcoming_count"] == 1
        _age(db, waited)
        assert [entry["box"] for entry in progress()["review_queue"]] == [
            {1: 1, 3: 2, 7: 3}[waited]
        ]
    _review(client, headers, study_set, 0)
    done = progress()
    assert done["review_queue"] == [] and done["upcoming_count"] == 0 and done["mastered_count"] == 1
    # Review rounds never change the quiz average.
    assert done["average_percent"] == 67

    # A new miss puts it straight back.
    _review(client, headers, study_set, 3)
    assert [entry["box"] for entry in progress()["review_queue"]] == [0]


# ---------- Word export ----------
def test_sets_export_to_word_with_or_without_answers(client, headers, subject, shared):
    study_set = make_set(client, headers, subject, shared, time_limit_minutes=20)
    url = f"{API}/study-sets/{study_set['id']}/export"
    assert client.get(url, headers=headers["student"]).status_code == 403

    def document(params):
        response = client.get(url, headers=headers["lecturer"], params=params)
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("application/vnd.openxmlformats")
        assert "filename*=UTF-8''" in response.headers["content-disposition"]
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            assert "[Content_Types].xml" in archive.namelist()
            return archive.read("word/document.xml").decode()

    student_copy = document({})
    assert "Câu 1. " in student_copy and "Câu hỏi 3 về định tuyến?" in student_copy
    assert "Đáp án" not in student_copy and "Họ và tên" in student_copy and "20 phút" in student_copy
    answer_copy = document({"answers": "true"})
    assert "Đáp án: A" in answer_copy and "Bảng đáp án" in answer_copy and "trang 3" in answer_copy


# ---------- draft quality ----------
def test_drafts_skip_front_matter_and_pass_the_level(client, db, headers, subject, shared, fake_quiz, monkeypatch):
    from app.models.document_chunk import DocumentChunk
    from app.services import study_quiz_service

    db.add(
        DocumentChunk(
            document_id=shared.id,
            chunk_id=f"{shared.id}-cover",
            page_number=1,
            chunk_index=99,
            text="MẠNG MÁY TÍNH\nGiảng viên: ThS. A\nEmail: a@example.edu.vn\nĐiện thoại: 0912345678",
        )
    )
    db.commit()
    add_chunks(db, shared, [2, 3, 4])
    seen_levels = []
    working = study_quiz_service.generate_grounded_quiz

    def recording(*args, level="mixed", **kwargs):
        seen_levels.append(level)
        return working(*args, **kwargs)

    monkeypatch.setattr(study_quiz_service, "generate_grounded_quiz", recording)
    drafted = client.post(
        f"{API}/study-sets/draft",
        headers=headers["lecturer"],
        json={"subject_id": subject["id"], "question_count": 3, "level": "apply"},
    )
    assert drafted.status_code == 200, drafted.text
    assert seen_levels == ["apply"]
    # Items carry the level the lecturer chose, whatever the model labelled.
    assert {item["level"] for item in drafted.json()["items"]} == {"apply"}
    assert 1 not in fake_quiz[-1]
    assert client.post(
        f"{API}/study-sets/draft",
        headers=headers["lecturer"],
        json={"subject_id": subject["id"], "level": "hard"},
    ).status_code == 422


def test_reworded_repeats_are_dropped_but_other_terms_are_kept(client, db, headers, subject, shared, fake_quiz, monkeypatch):
    from app.api.rag_dependencies import get_rag_service
    from app.rag.quiz_generator import GroundedQuizItem
    from app.services import study_quiz_service

    add_chunks(db, shared, [2, 3, 4])
    questions = [
        "Mạng WAN phục vụ phạm vi nào?",  # other terms: kept
        "Phạm vi phục vụ của mạng LAN là gì?",  # reworded repeat: dropped
        "Router hoạt động ở tầng nào?",
    ]

    def generate(provider, context, *, question_count, **_):
        return [
            GroundedQuizItem(question=text, options=["A", "B", "C", "D"], correct_index=0, explanation="x", source=chunk)
            for text, chunk in zip(questions, context)
        ]

    class Embedder:
        """As measured on the real model: LAN and WAN questions sit at 0.9."""

        def embed_documents(self, texts):
            return [
                [1.0, 0.0] if "LAN" in t else [0.9, 0.4359] if "WAN" in t else [0.0, 1.0]
                for t in texts
            ]

    monkeypatch.setattr(study_quiz_service, "generate_grounded_quiz", generate)
    client.app.dependency_overrides[get_rag_service] = lambda: SimpleNamespace(
        _retriever=SimpleNamespace(_embedding_provider=Embedder()), _llm_provider=None
    )
    drafted = client.post(
        f"{API}/study-sets/draft",
        headers=headers["lecturer"],
        json={"subject_id": subject["id"], "question_count": 3, "avoid_questions": ["Mạng LAN phục vụ phạm vi nào?"]},
    )
    assert drafted.status_code == 200, drafted.text
    assert [entry["question"] for entry in drafted.json()["items"]] == [
        "Mạng WAN phục vụ phạm vi nào?",
        "Router hoạt động ở tầng nào?",
    ]


def test_class_group_actions_are_audited(client, db, headers, subject):
    from app.models.audit_event import AuditEvent

    group = client.post(
        f"{API}/subjects/{subject['id']}/class-groups", headers=headers["lecturer"], json={"name": "Nhóm 3"}
    ).json()
    client.patch(f"{API}/class-groups/{group['id']}", headers=headers["lecturer"], json={"name": "Nhóm 3B"})
    client.delete(f"{API}/class-groups/{group['id']}", headers=headers["lecturer"])
    actions = [row.action for row in db.scalars(select(AuditEvent).order_by(AuditEvent.created_at))]
    assert actions[-3:] == ["class_group.create", "class_group.update", "class_group.delete"]
    assert UUID(group["id"])


def test_assignment_copies_and_protected_results(client, headers, subject, shared):
    original = make_set(client, headers, subject, shared)
    url = f"{API}/study-sets/{original['id']}"
    teacher = headers["lecturer"]
    groups = [
        client.post(f"{API}/subjects/{subject['id']}/class-groups",
                    headers=teacher, json={"name": name}).json()["id"]
        for name in ("Sáng", "Chiều")
    ]
    payload = {"group_ids": groups}
    assert client.post(url + "/assign", headers=headers["student"], json=payload).status_code == 403
    bad = {"group_ids": [groups[0], original["id"]]}
    assert client.post(url + "/assign", headers=teacher, json=bad).status_code == 400
    assert len(client.get(f"{API}/study-sets", headers=teacher).json()) == 1
    copies = client.post(url + "/assign", headers=teacher, json=payload)
    assert copies.status_code == 201, copies.text
    assert [row["class_group_id"] for row in copies.json()] == groups
    assert all(row["id"] != original["id"] and row["published"] for row in copies.json())
    answer(client, headers, "student", original, {1: 0})
    assert client.get(url, headers=teacher).json()["taker_count"] == 1
    assert client.patch(url, headers=teacher, json={"items": original["items"][:1]}).status_code == 409
    assert client.patch(url, headers=teacher, json={"class_group_id": groups[0]}).status_code == 409
    assert client.patch(url, headers=teacher, json={"published": False}).status_code == 200
    assert client.get(url, headers=teacher).json()["items"] == original["items"]


def test_window_limit_version_restore_trash(client, headers, subject, shared):
    teacher, student = headers["lecturer"], headers["student"]
    future = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    row = make_set(
        client,
        headers,
        subject,
        shared,
        attempt_limit=1,
        opens_at=future,
        shuffle_questions=True,
    )
    assert row["shuffle_questions"] is True
    url = f"{API}/study-sets/{row['id']}"
    assert client.get(url, headers=student).status_code == 404
    assert client.get(f"{API}/study-sets", headers=student).json() == []
    assert client.patch(url, headers=teacher, json={"due_at": future}).status_code == 400
    assert client.patch(url, headers=teacher, json={"opens_at": None, "title": "Mới"}).status_code == 200
    old = client.get(url + "/versions", headers=teacher).json()
    assert len(old) == 1 and old[0]["title"] == row["title"]
    assert client.get(url + "/versions", headers=student).status_code == 403
    assert client.get(f"{API}/study-sets/{old[0]['id']}", headers=student).status_code == 404
    answer(client, headers, "student", row, {1: 0})
    assert client.get(url, headers=student).json()["my_attempt_count"] == 1
    result = client.post(f"{API}/study-attempts", headers=student, json={
        "study_set_id": row["id"], "title": "Mới", "correct_count": 1, "total_count": 1,
    })
    assert result.status_code == 409
    restored = client.post(url + f"/versions/{old[0]['id']}/restore", headers=teacher)
    assert restored.status_code == 201
    draft = client.get(f"{API}/study-sets/{restored.json()['id']}", headers=teacher).json()
    assert not draft["published"] and draft["items"] == row["items"]
    assert client.delete(url, headers=teacher).status_code == 204
    assert client.get(url, headers=teacher).status_code == 404
    trash = f"{API}/study-sets/trash"
    assert client.get(trash, headers=student).json() == []
    assert client.get(trash, headers=teacher).json()[0]["id"] == row["id"]
    assert client.post(f"{trash}/{row['id']}/restore", headers=student).status_code == 403
    assert client.post(f"{trash}/{row['id']}/restore", headers=teacher).status_code == 200
    after = client.get(url, headers=teacher).json()
    assert not after["published"] and after["taker_count"] == 1


def test_bank_excel_and_rewrite(client, db, headers, subject, shared, fake_quiz):
    from app.evaluation.dataset_spreadsheets import questions_xlsx_bytes
    from app.services.study_library import HEADERS

    add_chunks(db, shared, [1, 2, 3])
    teacher, student = headers["lecturer"], headers["student"]
    base = f"{API}/study-sets"
    bank = f"{base}/bank/{subject['id']}"
    assert client.get(bank, headers=student).status_code == 403
    assert client.post(bank, headers=teacher, json=[item(shared)]).status_code == 201
    entry = client.get(bank, headers=teacher).json()[0]
    path = f"{base}/bank/items/{entry['id']}"
    assert client.get(base, headers=teacher).json() == []
    assert client.put(path, headers=teacher, json=item(shared, 2)).status_code == 200
    assert client.delete(path, headers=teacher).status_code == 204
    assert client.get(bank, headers=teacher).json() == []
    assert client.post(f"{base}/trash/{entry['id']}/restore", headers=teacher).status_code == 200
    assert client.get(bank, headers=teacher).json()[0]["item"]["id"] == "q2"
    sheet = questions_xlsx_bytes([dict(zip(HEADERS, ["Câu hỏi?", "A", "B", "C", "D", "B", "Giải thích", 3]))], columns=HEADERS)
    url = f"{base}/excel/import?subject_id={subject['id']}&document_id={shared.id}"
    parsed = client.post(url, headers=teacher, files={"file": ("a.xlsx", sheet)})
    assert parsed.status_code == 200, parsed.text
    assert parsed.json()[0]["correct_index"] == 1
    assert client.post(url, headers=teacher, files={"file": ("x.xlsx", b"bad")}).status_code == 400
    rewrite = f"{base}/rewrite?subject_id={subject['id']}"
    assert client.post(rewrite, headers=student, json=item(shared)).status_code == 403
    result = client.post(rewrite, headers=teacher, json=item(shared))
    assert result.status_code == 200, result.text
    assert result.json()["question"] == "Trang 3 nói gì?" and result.json()["id"] == "q1"
