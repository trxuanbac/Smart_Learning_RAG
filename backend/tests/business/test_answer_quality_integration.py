"""Summary authorization and stable source links through the real HTTP pipeline."""

import json
from math import sqrt
import re
from uuid import UUID

import pymupdf
import pytest
from sqlalchemy import select

from app.api.rag_dependencies import (
    get_embedding_provider,
    get_rag_service,
    get_vector_store,
)
from app.core.enums import DocumentProcessingStatus
from app.models import Document, DocumentChunk, Message, MessageSource
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider
from app.rag.llms.base import LLMProvider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.retriever import Retriever
from app.rag.service import RAGService
from app.rag.vectorstores.chroma import ChromaVectorStore
from tests.business.test_documents import upload
from tests.evaluation.test_answer_quality_pipeline import (
    SUMMARY_QUESTION,
    answer_quality_model,  # noqa: F401 -- shared offline model fixture
)


class SummaryProvider(LLMProvider):
    """Keep retrieval, scope checks and persistence real; replace external LLM."""

    def __init__(self, *, invented_citation: bool = False) -> None:
        self.prompts: list[tuple[str, str]] = []
        self.invented_citation = invented_citation

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.prompts.append((system_prompt, user_prompt))
        context = json.loads(user_prompt)["CONTEXT"]
        if self.invented_citation:
            return "Nội dung không hợp lệ [Nguồn](source:invented-private-chunk)."
        return "# Tóm tắt tài liệu\n\n" + "\n".join(
            f"- Trang {chunk['page_number']}: [Tài liệu](source:{chunk['chunk_id']})."
            for chunk in context
        )


def pdf_pages(label: str) -> bytes:
    with pymupdf.open() as pdf:
        for position in ("FIRST", "MIDDLE", "LAST"):
            shared_token = "Dung " if position == "MIDDLE" else ""
            pdf.new_page().insert_text(
                (72, 72),
                f"Artificial intelligence learning data {shared_token}{label}_{position} evidence.",
            )
        return pdf.tobytes()


@pytest.fixture
def summary_resources(client, settings, answer_quality_model):  # noqa: F811
    configuration = settings.model_copy(
        update={
            "embedding_model_name": str(answer_quality_model),
            "rag_top_k": 1,
            "rag_score_threshold": 0.99,
        }
    )
    client.app.state.settings = configuration
    embedding = SentenceTransformerEmbeddingProvider(configuration)
    store = ChromaVectorStore(configuration)
    client.app.dependency_overrides[get_embedding_provider] = lambda: embedding
    client.app.dependency_overrides[get_vector_store] = lambda: store
    return configuration, Retriever(embedding, store)


def install_real_rag(client, resources, provider):
    settings, retriever = resources
    service = RAGService(retriever, provider, RAGPromptBuilder(), settings=settings)
    client.app.dependency_overrides[get_rag_service] = lambda: service
    return service


@pytest.fixture
def subject_corpus(client, headers, db, subject, summary_resources):
    ready = []
    for label in ("ALPHA", "BETA"):
        response = upload(
            client,
            headers,
            pdf_pages(label),
            role="lecturer",
            visibility="SUBJECT",
            subject_id=subject["id"],
        )
        assert response.status_code == 201, response.text
        ready.append(response.json()["id"])

    excluded = []
    for role, label in (("student", "OWN_PRIVATE"), ("other", "OTHER_PRIVATE")):
        response = upload(client, headers, pdf_pages(label), role=role)
        assert response.status_code == 201, response.text
        excluded.append(response.json()["id"])
    for status in (DocumentProcessingStatus.PROCESSING, DocumentProcessingStatus.FAILED):
        response = upload(
            client,
            headers,
            pdf_pages(status.value),
            role="lecturer",
            visibility="SUBJECT",
            subject_id=subject["id"],
        )
        assert response.status_code == 201, response.text
        identifier = response.json()["id"]
        db.get(Document, UUID(identifier)).processing_status = status
        excluded.append(identifier)
    db.commit()

    other_subject = client.post(
        "/api/v1/subjects",
        headers=headers["admin"],
        json={"major_id": subject["major_id"], "code": "OTHER", "name": "Other course"},
    )
    assert other_subject.status_code == 201, other_subject.text
    response = upload(
        client,
        headers,
        pdf_pages("OTHER_SUBJECT"),
        role="lecturer",
        visibility="SUBJECT",
        subject_id=other_subject.json()["id"],
    )
    assert response.status_code == 201, response.text
    excluded.append(response.json()["id"])
    return ready, excluded


def new_conversation(client, headers, **scope):
    response = client.post("/api/v1/conversations", headers=headers["student"], json=scope)
    assert response.status_code == 201, response.text
    return response.json()["id"]


@pytest.mark.integration
def test_subject_summary_sends_only_ready_shared_pdfs_and_stable_original_sources(
    client, headers, db, subject, summary_resources, subject_corpus
):
    ready, excluded = subject_corpus
    provider = SummaryProvider()
    install_real_rag(client, summary_resources, provider)
    conversation_id = new_conversation(client, headers, scope="SUBJECT", subject_id=subject["id"])

    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers["student"],
        json={"content": SUMMARY_QUESTION},
    )

    assert response.status_code == 201, response.text
    assert len(provider.prompts) == 1
    context = json.loads(provider.prompts[0][1])["CONTEXT"]
    assert {chunk["document_id"] for chunk in context} == set(ready)
    assert not ({chunk["document_id"] for chunk in context} & set(excluded))
    assert {(chunk["document_id"], chunk["page_number"]) for chunk in context} == {
        (identifier, page) for identifier in ready for page in (1, 2, 3)
    }
    assert all("PRIVATE" not in chunk["text"] for chunk in context)
    assistant = response.json()["assistant_message"]
    original_sources = assistant["sources"]
    assert len(original_sources) == 6
    chunk_rows = {
        chunk.chunk_id: chunk
        for chunk in db.scalars(select(DocumentChunk))
        if str(chunk.document_id) in ready
    }
    targets = re.findall(r"\]\(source:([^\s)]+)\)", assistant["content"])
    assert set(targets) == set(chunk_rows)
    for source in original_sources:
        chunk = chunk_rows[source["chunk_id"]]
        assert source["document_chunk_id"] == str(chunk.id)
        assert source["text"] == chunk.text
        assert source["page_number"] == chunk.page_number
        expected_score = 1 / sqrt(40) if chunk.page_number == 2 else 0.0
        assert source["score"] == pytest.approx(expected_score, abs=1e-6)

    # History intentionally sorts by SQL score. Citation targets must survive
    # that reordering because their identity is the original chunk ID.
    rows = {str(row.id): row for row in db.scalars(select(MessageSource))}
    for index, source in enumerate(original_sources):
        rows[source["id"]].score = index / len(original_sources)
    db.commit()
    detail = client.get(f"/api/v1/conversations/{conversation_id}", headers=headers["student"])
    assert detail.status_code == 200, detail.text
    reloaded = detail.json()["messages"][1]
    assert reloaded["content"] == assistant["content"]
    assert reloaded["sources"][0]["chunk_id"] == original_sources[-1]["chunk_id"]
    assert reloaded["sources"][0]["chunk_id"] != original_sources[0]["chunk_id"]
    reloaded_by_id = {source["chunk_id"]: source for source in reloaded["sources"]}
    for target in targets:
        assert reloaded_by_id[target]["text"] == chunk_rows[target].text
        assert reloaded_by_id[target]["document_id"] == str(chunk_rows[target].document_id)
    assert client.get(
        f"/api/v1/documents/{ready[0]}/file", headers=headers["student"]
    ).content.startswith(b"%PDF")


@pytest.mark.integration
def test_summary_rejects_invented_citation_without_persisting_exchange(
    client, headers, db, summary_resources
):
    response = upload(client, headers, pdf_pages("ALLOWED"))
    assert response.status_code == 201, response.text
    provider = SummaryProvider(invented_citation=True)
    configuration, retriever = summary_resources
    configuration = configuration.model_copy(update={"rag_score_threshold": None})
    client.app.state.settings = configuration
    install_real_rag(client, (configuration, retriever), provider)
    conversation_id = new_conversation(
        client, headers, scope="PRIVATE_DOCUMENT", document_id=response.json()["id"]
    )

    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers["student"],
        json={"content": SUMMARY_QUESTION},
    )

    assert response.status_code == 502
    assert "invented-private-chunk" not in response.text
    assert len(provider.prompts) == 1
    assert list(db.scalars(select(Message))) == []
    assert list(db.scalars(select(MessageSource))) == []


@pytest.mark.integration
@pytest.mark.parametrize("change", ["ownership", "readiness"])
def test_private_summary_rechecks_access_before_provider(
    client, headers, accounts, db, summary_resources, change
):
    response = upload(client, headers, pdf_pages("PRIVATE"))
    assert response.status_code == 201, response.text
    document_id = response.json()["id"]
    provider = SummaryProvider()
    install_real_rag(client, summary_resources, provider)
    conversation_id = new_conversation(
        client, headers, scope="PRIVATE_DOCUMENT", document_id=document_id
    )
    document = db.get(Document, UUID(document_id))
    if change == "ownership":
        document.uploader_id = accounts["other"].id
    else:
        document.processing_status = DocumentProcessingStatus.FAILED
    db.commit()

    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers["student"],
        json={"content": SUMMARY_QUESTION},
    )

    assert response.status_code == (403 if change == "ownership" else 409)
    assert provider.prompts == []
    assert list(db.scalars(select(Message))) == []
