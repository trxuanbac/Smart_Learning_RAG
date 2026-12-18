"""End-to-end RBAC tests for Subject Enrollment and Lecturer Assignment (Nhóm B.2)."""

from __future__ import annotations

from app.core.enums import UserRole
from app.core.security import create_access_token, hash_password
from app.db.base import Base
from app.models.user import User


def _upload_doc(client, auth_header, pdf_bytes, *, visibility: str, subject_id: str | None = None):
    data = {"visibility": visibility}
    if subject_id is not None:
        data["subject_id"] = subject_id
    return client.post(
        "/api/v1/documents",
        headers=auth_header,
        data=data,
        files={"file": ("Bai_giang_AI.pdf", pdf_bytes, "application/pdf")},
    )


def test_subject_memberships_add_no_table() -> None:
    """Subject enrollment lives in its JSON store: the eight core tables are
    intact and no enrollment table exists. Class groups (sections inside one
    subject) have their own members table; it never decides who may read the
    subject."""
    tables = set(Base.metadata.tables)
    assert {
        "users",
        "majors",
        "subjects",
        "documents",
        "document_chunks",
        "conversations",
        "messages",
        "message_sources",
    } <= tables
    assert not any(
        ("member" in name or "enrol" in name) and not name.startswith("class_group")
        for name in tables
    )


def test_restricted_subject_enforces_lecturer_assignment_and_student_enrollment(
    client, headers, accounts, settings, db, rag_resources, pdf_bytes, subject
) -> None:
    # Add a second unassigned lecturer to verify lecturer isolation.
    lecturer2 = User(
        full_name="Giảng viên Khác",
        email="lecturer2@example.com",
        password_hash=hash_password("Test-password-123!"),
        role=UserRole.LECTURER,
    )
    db.add(lecturer2)
    db.commit()
    lecturer2_header = {
        "Authorization": f"Bearer {create_access_token(lecturer2.id, settings)}"
    }

    subject_id = subject["id"]

    # 1. Admin enables restricted SUBJECT RBAC and assigns `lecturer` (not `lecturer2`).
    policy_res = client.put(
        f"/api/v1/subjects/{subject_id}/policy",
        headers=headers["admin"],
        json={
            "restricted": True,
            "allow_self_enroll": True,
            "lecturer_ids": [str(accounts["lecturer"].id)],
            "student_ids": [],
        },
    )
    assert policy_res.status_code == 200, policy_res.text
    policy = policy_res.json()
    assert policy["restricted"] is True
    assert policy["lecturer_count"] == 1
    assert policy["lecturers"][0]["email"] == "lecturer@example.com"

    # 2. Unassigned lecturer2 cannot upload SUBJECT documents to this restricted subject.
    denied_upload = _upload_doc(
        client, lecturer2_header, pdf_bytes, visibility="SUBJECT", subject_id=subject_id
    )
    assert denied_upload.status_code == 403

    # 3. Assigned lecturer CAN upload SUBJECT documents.
    ok_upload = _upload_doc(
        client, headers["lecturer"], pdf_bytes, visibility="SUBJECT", subject_id=subject_id
    )
    assert ok_upload.status_code == 201, ok_upload.text
    doc_id = ok_upload.json()["id"]

    # 4. Admin uploads a PUBLIC document to the same subject — PUBLIC must remain open!
    pub_upload = _upload_doc(
        client, headers["admin"], pdf_bytes, visibility="PUBLIC", subject_id=subject_id
    )
    assert pub_upload.status_code == 201
    pub_doc_id = pub_upload.json()["id"]

    # 5. Unenrolled student cannot read SUBJECT doc or create SUBJECT/DOCUMENT conversation,
    #    and never sees other students' IDs in /subjects/memberships.
    student_memberships = client.get(
        "/api/v1/subjects/memberships", headers=headers["student"]
    ).json()
    assert len(student_memberships) == 1
    assert student_memberships[0]["enrolled"] is False
    assert student_memberships[0]["can_access_content"] is False
    assert student_memberships[0]["student_ids"] == []

    visible_before = client.get(
        f"/api/v1/documents?subject_id={subject_id}", headers=headers["student"]
    )
    assert visible_before.status_code == 200
    assert visible_before.headers["X-Total-Count"] == "1"
    assert [d["id"] for d in visible_before.json()] == [pub_doc_id]

    assert (
        client.get(f"/api/v1/documents/{doc_id}", headers=headers["student"]).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/conversations",
            headers=headers["student"],
            json={"scope": "SUBJECT", "subject_id": subject_id, "title": "Hỏi môn AI"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/conversations",
            headers=headers["student"],
            json={"scope": "DOCUMENT", "document_id": doc_id, "title": "Hỏi bài giảng"},
        ).status_code
        == 403
    )

    # 6. Student self-enrolls -> immediately gains access to SUBJECT documents & conversations!
    enroll_res = client.post(
        f"/api/v1/subjects/{subject_id}/enroll", headers=headers["student"]
    )
    assert enroll_res.status_code == 200, enroll_res.text
    assert enroll_res.json()["enrolled"] is True
    assert enroll_res.json()["can_access_content"] is True
    # Student still does not receive the raw student_ids roster list (privacy protection).
    assert enroll_res.json()["student_ids"] == []

    visible_after = client.get(
        f"/api/v1/documents?subject_id={subject_id}", headers=headers["student"]
    )
    assert visible_after.headers["X-Total-Count"] == "2"
    assert {d["id"] for d in visible_after.json()} == {doc_id, pub_doc_id}
    assert (
        client.get(f"/api/v1/documents/{doc_id}", headers=headers["student"]).status_code
        == 200
    )
    conv_res = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"scope": "SUBJECT", "subject_id": subject_id, "title": "Hỏi môn AI"},
    )
    assert conv_res.status_code == 201, conv_res.text
    conv_id = conv_res.json()["id"]

    # 7. Assigned lecturer can lock self-enrollment (`allow_self_enroll=False`),
    #    blocking `other` student from self-enrolling, while NOT allowed to alter `lecturer_ids`.
    lock_res = client.put(
        f"/api/v1/subjects/{subject_id}/policy",
        headers=headers["lecturer"],
        json={"allow_self_enroll": False},
    )
    assert lock_res.status_code == 200
    assert lock_res.json()["allow_self_enroll"] is False
    assert lock_res.json()["student_ids"] == [str(accounts["student"].id)]

    escalate_attempt = client.put(
        f"/api/v1/subjects/{subject_id}/policy",
        headers=headers["lecturer"],
        json={"restricted": False},
    )
    assert escalate_attempt.status_code == 403

    closed_enroll = client.post(
        f"/api/v1/subjects/{subject_id}/enroll", headers=headers["other"]
    )
    assert closed_enroll.status_code == 403

    # 8. When student unenrolls, existing SUBJECT conversation is immediately re-validated and blocked!
    unenroll_res = client.delete(
        f"/api/v1/subjects/{subject_id}/enroll", headers=headers["student"]
    )
    assert unenroll_res.status_code == 200
    assert unenroll_res.json()["enrolled"] is False
    assert (
        client.get(f"/api/v1/conversations/{conv_id}", headers=headers["student"]).status_code
        == 403
    )
