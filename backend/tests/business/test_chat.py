"""Authenticated chat with real retrieval and mocked language generation."""

import uuid
from unittest.mock import create_autospec
import pytest
from sqlalchemy import select
from app.api.rag_dependencies import get_llm_provider, get_rag_service
from app.core.enums import DocumentProcessingStatus
from app.core.exceptions import LLMError
from app.models import Document, Message, MessageSource
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER
from app.rag.schemas import RAGAnswer, RetrievedChunk
from app.rag.service import RAGService
from tests.business.test_documents import upload


@pytest.mark.parametrize("scope", ["DOCUMENT", "PRIVATE_DOCUMENT", "SUBJECT"])
def test_chat_scopes_save_messages_and_backend_sources(
    client, headers, accounts, rag_resources, pdf_bytes, db, subject, scope
) -> None:
    kwargs = (
        {"role": "lecturer", "visibility": "SUBJECT", "subject_id": subject["id"]}
        if scope == "SUBJECT"
        else {}
    )
    document = upload(client, headers, pdf_bytes, **kwargs).json()
    llm = create_autospec(LLMProvider, instance=True)
    llm.generate.return_value = "Câu trả lời từ context."
    client.app.dependency_overrides[get_llm_provider] = lambda: llm
    payload = {
        "scope": scope,
        **(
            {"subject_id": subject["id"]}
            if scope == "SUBJECT"
            else {"document_id": document["id"]}
        ),
    }
    conversation = client.post(
        "/api/v1/conversations", headers=headers["student"], json=payload
    ).json()
    url = f"/api/v1/conversations/{conversation['id']}/messages"
    for role in ("other", "admin"):
        assert (
            client.post(
                url, headers=headers[role], json={"content": "Artificial intelligence?"}
            ).status_code
            == 403
        )
    response = client.post(
        url, headers=headers["student"], json={"content": "Artificial intelligence?"}
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["user_message"]["role"] == "USER"
    assert data["assistant_message"]["content"] == "Câu trả lời từ context."
    source = data["assistant_message"]["sources"][0]
    assert source["document_id"] == document["id"]
    assert source["document_name"] == "Giáo trình.pdf"
    assert source["document_chunk_id"] is not None
    assert source["page_number"] == 1
    assert len(list(db.scalars(select(Message)))) == 2
    assert len(list(db.scalars(select(MessageSource)))) == 1
    detail = client.get(
        f"/api/v1/conversations/{conversation['id']}", headers=headers["student"]
    ).json()
    assert [message["role"] for message in detail["messages"]] == ["USER", "ASSISTANT"]
    assert detail["messages"][1]["sources"][0]["document_id"] == document["id"]


def test_empty_subject_returns_exact_fallback_without_llm(
    client, headers, rag_resources, subject
) -> None:
    llm = create_autospec(LLMProvider, instance=True)
    client.app.dependency_overrides[get_llm_provider] = lambda: llm
    conversation = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"scope": "SUBJECT", "subject_id": subject["id"]},
    ).json()
    response = client.post(
        f"/api/v1/conversations/{conversation['id']}/messages",
        headers=headers["student"],
        json={"content": "Artificial intelligence?"},
    )
    assert response.status_code == 201
    assert (
        response.json()["assistant_message"]["content"] == INSUFFICIENT_CONTEXT_ANSWER
    )
    assert response.json()["assistant_message"]["sources"] == []
    llm.generate.assert_not_called()


def test_failed_llm_rolls_back_both_messages(
    client, headers, rag_resources, pdf_bytes, db
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    llm = create_autospec(LLMProvider, instance=True)
    llm.generate.side_effect = LLMError("Unavailable")
    client.app.dependency_overrides[get_llm_provider] = lambda: llm
    conversation = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"scope": "DOCUMENT", "document_id": document["id"]},
    ).json()
    response = client.post(
        f"/api/v1/conversations/{conversation['id']}/messages",
        headers=headers["student"],
        json={"content": "Artificial intelligence?"},
    )
    assert response.status_code == 502
    assert list(db.scalars(select(Message))) == []


def test_readiness_and_revoked_access_rechecked(
    client, headers, rag_resources, pdf_bytes, db, accounts
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    conversation = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"scope": "DOCUMENT", "document_id": document["id"]},
    ).json()
    url = f"/api/v1/conversations/{conversation['id']}/messages"
    record = db.get(Document, uuid.UUID(document["id"]))
    record.processing_status = DocumentProcessingStatus.FAILED
    db.commit()
    assert (
        client.post(
            url, headers=headers["student"], json={"content": "Question"}
        ).status_code
        == 409
    )
    record.processing_status = DocumentProcessingStatus.READY
    record.uploader_id = accounts["other"].id
    db.commit()
    assert (
        client.post(
            url, headers=headers["student"], json={"content": "Question"}
        ).status_code
        == 403
    )


def test_empty_question_rejected(client, headers, rag_resources, subject) -> None:
    conversation = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"scope": "SUBJECT", "subject_id": subject["id"]},
    ).json()
    assert (
        client.post(
            f"/api/v1/conversations/{conversation['id']}/messages",
            headers=headers["student"],
            json={"content": "  "},
        ).status_code
        == 422
    )


def test_unexpected_source_outside_authorized_ids_is_rejected(
    client, headers, rag_resources, pdf_bytes, db
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    conversation = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={"scope": "DOCUMENT", "document_id": document["id"]},
    ).json()
    rag = create_autospec(RAGService, instance=True)
    rag.ask.return_value = RAGAnswer(
        answer="Must not be returned",
        sources=[
            RetrievedChunk(
                chunk_id="bad",
                document_id=str(uuid.uuid4()),
                document_name="Other.pdf",
                page_number=1,
                chunk_index=0,
                text="Unexpected source",
                score=0.8,
                rank=1,
            )
        ],
    )
    client.app.dependency_overrides[get_rag_service] = lambda: rag
    response = client.post(
        f"/api/v1/conversations/{conversation['id']}/messages",
        headers=headers["student"],
        json={"content": "Question"},
    )
    assert response.status_code == 500
    assert "Must not be returned" not in response.text
    assert list(db.scalars(select(Message))) == []


def test_subject_retrieval_uses_two_ready_pdfs_and_excludes_other_scopes(
    client, headers, rag_resources, pdf_bytes, db, subject
) -> None:
    import json
    import pymupdf
    from app.models import Subject
    ready_ids = set()
    # Distinct evidence exercises the subject filter without duplicate suppression.
    for text in ('Artificial intelligence uses machine learning.',
                 'Artificial intelligence uses data and networks.'):
        with pymupdf.open() as pdf:
            pdf.new_page().insert_text((72, 72), text)
            content = pdf.tobytes()
        ready_ids.add(upload(client, headers, content, role='lecturer',
            visibility='SUBJECT', subject_id=subject['id']).json()['id'])
    for status in ('PROCESSING', 'FAILED'):
        item = upload(client, headers, pdf_bytes, role='lecturer',
            visibility='SUBJECT', subject_id=subject['id']).json()
        db.get(Document, uuid.UUID(item['id'])).processing_status = DocumentProcessingStatus(status)
    upload(client, headers, pdf_bytes)  # Own PRIVATE must also stay out of SUBJECT.
    other_subject = Subject(major_id=uuid.UUID(subject['major_id']), code='OTHER', name='Other')
    db.add(other_subject)
    db.commit()
    upload(client, headers, pdf_bytes, role='lecturer', visibility='SUBJECT', subject_id=str(other_subject.id))
    llm = create_autospec(LLMProvider, instance=True)
    llm.generate.return_value = 'From two PDFs'
    client.app.dependency_overrides[get_llm_provider] = lambda: llm
    conversation = client.post('/api/v1/conversations', headers=headers['student'],
        json={'scope': 'SUBJECT', 'subject_id': subject['id']}).json()
    response = client.post(f"/api/v1/conversations/{conversation['id']}/messages",
        headers=headers['student'], json={'content': 'Artificial intelligence?'})
    assert response.status_code == 201, response.text
    assert {s['document_id'] for s in response.json()['assistant_message']['sources']} == ready_ids
    context = json.loads(llm.generate.call_args.args[1])['CONTEXT']
    assert {s['document_id'] for s in context} == ready_ids


def test_subject_conversation_filters_selected_document_ids_and_switches_live(
    client, headers, rag_resources, subject
) -> None:
    import json
    import pymupdf

    uploaded_ids: list[str] = []
    for text in (
        "Artificial intelligence chapter one covers search trees.",
        "Artificial intelligence chapter two covers logic inference.",
        "Artificial intelligence chapter three covers neural models.",
    ):
        with pymupdf.open() as pdf:
            pdf.new_page().insert_text((72, 72), text)
            content = pdf.tobytes()
        uploaded_ids.append(
            upload(
                client,
                headers,
                content,
                role="lecturer",
                visibility="SUBJECT",
                subject_id=subject["id"],
            ).json()["id"]
        )
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text(
            (72, 72), "Artificial intelligence personal study summary notes."
        )
        private_bytes = pdf.tobytes()
    own_private_id = upload(
        client,
        headers,
        private_bytes,
        role="student",
        visibility="PRIVATE",
    ).json()["id"]

    llm = create_autospec(LLMProvider, instance=True)
    llm.generate.return_value = "Combined answer"
    client.app.dependency_overrides[get_llm_provider] = lambda: llm

    chosen = [uploaded_ids[0], uploaded_ids[1]]
    created = client.post(
        "/api/v1/conversations",
        headers=headers["student"],
        json={
            "scope": "SUBJECT",
            "subject_id": subject["id"],
            "selected_document_ids": chosen,
        },
    )
    assert created.status_code == 201, created.text
    conv = created.json()
    assert conv["selected_document_ids"] == chosen

    first = client.post(
        f"/api/v1/conversations/{conv['id']}/messages",
        headers=headers["student"],
        json={"content": "Artificial intelligence?"},
    )
    assert first.status_code == 201, first.text
    first_docs = {
        s["document_id"] for s in first.json()["assistant_message"]["sources"]
    }
    assert first_docs == set(chosen)

    # Live switch inside ChatPage: include student's own PRIVATE note for the subject.
    switched = [uploaded_ids[1], own_private_id]
    patched = client.patch(
        f"/api/v1/conversations/{conv['id']}",
        headers=headers["student"],
        json={"selected_document_ids": switched},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["selected_document_ids"] == switched

    second = client.post(
        f"/api/v1/conversations/{conv['id']}/messages",
        headers=headers["student"],
        json={"content": "Artificial intelligence?"},
    )
    assert second.status_code == 201, second.text
    second_docs = {
        s["document_id"] for s in second.json()["assistant_message"]["sources"]
    }
    assert second_docs == set(switched)

    # Reset back to NULL -> dynamic whole-subject shared documents.
    reset = client.patch(
        f"/api/v1/conversations/{conv['id']}",
        headers=headers["student"],
        json={"selected_document_ids": None},
    )
    assert reset.status_code == 200, reset.text
    assert reset.json()["selected_document_ids"] is None

    third = client.post(
        f"/api/v1/conversations/{conv['id']}/messages",
        headers=headers["student"],
        json={"content": "Artificial intelligence?"},
    )
    assert third.status_code == 201, third.text
    context = json.loads(llm.generate.call_args.args[1])["CONTEXT"]
    assert {s["document_id"] for s in context} == set(uploaded_ids)


def test_out_of_scope_nonempty_corpus_does_not_call_llm(
    client, headers, rag_resources, pdf_bytes
) -> None:
    document = upload(client, headers, pdf_bytes).json()
    llm = create_autospec(LLMProvider, instance=True)
    client.app.dependency_overrides[get_llm_provider] = lambda: llm
    conversation = client.post('/api/v1/conversations', headers=headers['student'],
        json={'scope': 'DOCUMENT', 'document_id': document['id']}).json()
    response = client.post(f"/api/v1/conversations/{conversation['id']}/messages",
        headers=headers['student'], json={'content': 'Mathematics science?'})
    assert response.status_code == 201, response.text
    assert response.json()['assistant_message']['content'] == INSUFFICIENT_CONTEXT_ANSWER
    assert response.json()['assistant_message']['sources'] == []
    llm.generate.assert_not_called()
