"""Audit actual public names, schemas, SQL tables, enums and versioned endpoints."""

import argparse
import ast
import importlib
import inspect
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

CLASS_MODULES = {
    "DocumentPage": "app.rag.schemas",
    "DocumentChunk": "app.rag.schemas",
    "RetrievedChunk": "app.rag.schemas",
    "IndexingResult": "app.rag.schemas",
    "RAGAnswer": "app.rag.schemas",
    "PDFDocumentLoader": "app.rag.document_loader",
    "TextCleaner": "app.rag.text_cleaner",
    "DocumentChunker": "app.rag.chunker",
    "EmbeddingProvider": "app.rag.embeddings.base",
    "SentenceTransformerEmbeddingProvider": "app.rag.embeddings.sentence_transformer",
    "VectorStore": "app.rag.vectorstores.base",
    "ChromaVectorStore": "app.rag.vectorstores.chroma",
    "DocumentIndexingService": "app.rag.indexing_service",
    "Retriever": "app.rag.retriever",
    "LLMProvider": "app.rag.llms.base",
    "OpenAILLMProvider": "app.rag.llms.openai_provider",
    "RAGPromptBuilder": "app.rag.prompt_builder",
    "RAGService": "app.rag.service",
    "EvaluationQuestion": "app.evaluation.schemas",
    "RetrievalEvaluator": "app.evaluation.evaluator",
    "ExperimentRunner": "app.evaluation.experiment_runner",
    "User": "app.models.user",
    "Major": "app.models.major",
    "Subject": "app.models.subject",
    "Document": "app.models.document",
    "Conversation": "app.models.conversation",
    "Message": "app.models.message",
    "MessageSource": "app.models.message_source",
}
TABLES = {
    "users",
    "majors",
    "subjects",
    "documents",
    "document_chunks",
    "conversations",
    "messages",
    "message_sources",
}
# Role features (study sets, practice, notebook, pinned questions, audit log,
# class groups)
# live beside the eight core business tables and never change them.
LEARNING_TABLES = {
    "study_sets",
    "study_attempts",
    "saved_citations",
    "pinned_questions",
    "audit_events",
    "class_groups",
    "class_group_members",
}
ENUMS = {
    "UserRole": ["ADMIN", "LECTURER", "STUDENT"],
    "DocumentVisibility": ["PRIVATE", "SUBJECT", "PUBLIC"],
    "DocumentProcessingStatus": ["UPLOADED", "PROCESSING", "READY", "FAILED"],
    "ConversationScope": ["DOCUMENT", "SUBJECT", "PRIVATE_DOCUMENT"],
    "MessageRole": ["USER", "ASSISTANT"],
}


def audit_contract() -> dict[str, str]:
    """Return only observed CORRECT/INCONSISTENT/MISSING statuses."""
    findings = {}
    for name, module in CLASS_MODULES.items():
        try:
            value = getattr(importlib.import_module(module), name)
            findings[name] = (
                "CORRECT"
                if inspect.isclass(value) and value.__name__ == name
                else "INCONSISTENT"
            )
        except (ImportError, AttributeError):
            findings[name] = "MISSING"
    from app.db.base import Base
    from app.models.document_chunk import DocumentChunk
    from app.core import enums
    from app.main import create_app
    from app.rag.schemas import (
        DocumentPage,
        DocumentChunk as RAGDocumentChunk,
        RetrievedChunk,
    )

    findings["smart-learning-rag"] = (
        "CORRECT"
        if Path(__file__).resolve().parents[2].name == "smart-learning-rag"
        else "INCONSISTENT"
    )
    findings["DocumentChunk (database)"] = (
        "CORRECT"
        if DocumentChunk.__tablename__ == "document_chunks"
        else "INCONSISTENT"
    )
    findings["SQL tables (exact set)"] = (
        "CORRECT"
        if set(Base.metadata.tables) == TABLES | LEARNING_TABLES
        else "INCONSISTENT"
    )
    for table in TABLES | LEARNING_TABLES:
        findings[table] = "CORRECT" if table in Base.metadata.tables else "MISSING"
    for name, expected in ENUMS.items():
        enum = getattr(enums, name, None)
        findings[name] = (
            "MISSING"
            if enum is None
            else "CORRECT"
            if [item.value for item in enum] == expected
            else "INCONSISTENT"
        )
    page_fields = {"document_id", "document_name", "page_number", "text"}
    chunk_fields = page_fields | {"chunk_id", "chunk_index"}
    findings["RAG schemas (exact fields)"] = (
        "CORRECT"
        if set(DocumentPage.model_fields) == page_fields
        and set(RAGDocumentChunk.model_fields) == chunk_fields
        and set(RetrievedChunk.model_fields) == chunk_fields | {"score", "rank"}
        else "INCONSISTENT"
    )
    methods = {
        "PDFDocumentLoader.load": ["file_path", "document_id"],
        "TextCleaner.clean": ["text"],
        "DocumentChunker.chunk_pages": ["pages", "chunk_size", "chunk_overlap"],
        "EmbeddingProvider.embed_documents": ["texts"],
        "EmbeddingProvider.embed_query": ["text"],
        "EmbeddingProvider.get_dimension": [],
        "VectorStore.add_chunks": ["chunks", "embeddings"],
        "VectorStore.search": ["query_embedding", "top_k", "document_ids"],
        "VectorStore.delete_document": ["document_id"],
        "VectorStore.clear": [],
        "Retriever.retrieve": ["question", "top_k", "document_ids", "score_threshold"],
        "DocumentIndexingService.index_pdf": [
            "file_path",
            "document_id",
            "chunk_size",
            "chunk_overlap",
        ],
        "LLMProvider.generate": ["system_prompt", "user_prompt"],
        "RAGService.ask": [
            "question", "top_k", "document_ids", "score_threshold", "answer_language",
        ],
    }
    for name, parameters in methods.items():
        class_name, method_name = name.split(".")
        cls = getattr(importlib.import_module(CLASS_MODULES[class_name]), class_name)
        signature = inspect.signature(getattr(cls, method_name))
        actual = [
            parameter
            for parameter in signature.parameters
            if parameter != "self"
        ]
        compatible = actual == parameters
        if name == "RAGService.ask" and compatible:
            # The owner requested selectable answer languages on 25/10/2026.
            # Its additive option must never change existing positional calls.
            language = signature.parameters["answer_language"]
            compatible = language.kind is inspect.Parameter.KEYWORD_ONLY and language.default == "vi"
        findings[name] = "CORRECT" if compatible else "INCONSISTENT"
    paths = create_app().openapi()["paths"]
    from app.rag.vectorstores.chroma import _COLLECTION_NAME

    findings["Chroma collection document_chunks"] = (
        "CORRECT" if _COLLECTION_NAME == "document_chunks" else "INCONSISTENT"
    )
    required_operations = {
        ("post", "/api/v1/auth/register"),
        ("post", "/api/v1/auth/login"),
        ("get", "/api/v1/auth/me"),
        ("get", "/api/v1/users"),
        ("get", "/api/v1/users/{user_id}"),
        ("patch", "/api/v1/users/{user_id}/role"),
        ("patch", "/api/v1/users/{user_id}/status"),
    }
    for resource, parameter in (("majors", "major_id"), ("subjects", "subject_id")):
        required_operations |= {
            ("get", f"/api/v1/{resource}"),
            ("post", f"/api/v1/{resource}"),
            ("get", f"/api/v1/{resource}/{{{parameter}}}"),
            ("put", f"/api/v1/{resource}/{{{parameter}}}"),
            ("delete", f"/api/v1/{resource}/{{{parameter}}}"),
        }
    for resource, parameter in (
        ("documents", "document_id"),
        ("conversations", "conversation_id"),
    ):
        required_operations |= {
            ("get", f"/api/v1/{resource}"),
            ("post", f"/api/v1/{resource}"),
            ("get", f"/api/v1/{resource}/{{{parameter}}}"),
            ("delete", f"/api/v1/{resource}/{{{parameter}}}"),
        }
    required_operations.add(
        ("post", "/api/v1/conversations/{conversation_id}/messages")
    )
    findings["Required API operations"] = (
        "CORRECT"
        if all(method in paths.get(path, {}) for method, path in required_operations)
        else "MISSING"
    )
    findings["/api/v1"] = (
        "CORRECT"
        if all(path.startswith("/api/v1/") or path == "/health" for path in paths)
        else "INCONSISTENT"
    )
    forbidden = {
        "PageData",
        "TextChunk",
        "SearchResult",
        "RagEngine",
        "QAEngine",
        "TextSplitter",
        "ChunkService",
        "Faculty",
        "Department",
        "Course",
        "QAService",
        "ChatbotService",
        "QuestionAnswerService",
    }
    declared = {
        node.name
        for file in Path(__file__).resolve().parents[1].joinpath("app").rglob("*.py")
        for node in ast.walk(ast.parse(file.read_text(encoding="utf-8")))
        if isinstance(node, ast.ClassDef)
    }
    findings["No forbidden replacement classes"] = (
        "CORRECT" if not declared & forbidden else "INCONSISTENT"
    )
    return dict(sorted(findings.items()))


def write_reports(findings: dict[str, str]) -> None:
    root = Path(__file__).resolve().parents[2]
    (root / "docs/naming_audit.md").write_text(
        "# Naming audit\n\nGenerated from actual imports, model metadata and OpenAPI.\n\n| Name | Status |\n| --- | --- |\n"
        + "".join(f"| {name} | {status} |\n" for name, status in findings.items()),
        encoding="utf-8",
    )
    from app.main import create_app

    paths = create_app().openapi()["paths"]
    lines = [
        "# API — smart-learning-rag\n\n",
        "Business endpoints use /api/v1 and Bearer JWT. Password register/login and Google config/login are public authentication endpoints; Google login verifies a browser challenge and signed Google ID token. /health is public.\n\n",
        "| Method | Path | Operation |\n| --- | --- | --- |\n",
    ]
    for path, operations in paths.items():
        for method, operation in operations.items():
            if method in {"get", "post", "put", "patch", "delete"}:
                lines.append(
                    f"| {method.upper()} | `{path}` | {operation.get('summary', '')} |\n"
                )
    lines.append(
        "\nSwagger: /docs and /api/v1/docs. OpenAPI: /api/v1/openapi.json; ReDoc: /api/v1/redoc.\n"
    )
    lines.append(
        "\nPUBLIC/SUBJECT document reads require login; PRIVATE reads require uploader/ADMIN. Delete requires uploader/ADMIN. Major/Subject writes and user administration require ADMIN. Conversations, messages and their history are owner-only, including against other admins.\n"
    )
    (root / "docs/API_INVENTORY.md").write_text("".join(lines), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-reports", action="store_true")
    args = parser.parse_args()
    findings = audit_contract()
    for name, status in findings.items():
        print(f"{name}: {status}")
    if args.write_reports:
        write_reports(findings)
    return 0 if all(value == "CORRECT" for value in findings.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
