"""Isolated relational sessions with real FK constraints for business tests."""

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from app.db.base import Base
import app.models  # noqa: F401 — register all metadata before create_all


@pytest.fixture
def db() -> Session:
    import os
    from uuid import uuid4
    from sqlalchemy import make_url
    from sqlalchemy.schema import CreateSchema, DropSchema

    database_url = os.environ.get("BUSINESS_TEST_DATABASE_URL")
    base_engine = None
    schema = None
    if database_url:
        url = make_url(database_url)
        if url.get_backend_name() != "postgresql" or not (url.database or "").endswith(
            "_test"
        ):
            raise ValueError(
                "BUSINESS_TEST_DATABASE_URL must point to a dedicated PostgreSQL *_test database"
            )
        base_engine = create_engine(url, hide_parameters=True)
        schema = "test_" + uuid4().hex
        with base_engine.begin() as connection:
            connection.execute(CreateSchema(schema))
        engine = base_engine.execution_options(schema_translate_map={None: schema})
    else:
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )

        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, record) -> None:
            connection.execute("PRAGMA foreign_keys=ON")

    try:
        Base.metadata.create_all(engine)
        with Session(engine, expire_on_commit=False) as session:
            yield session
    finally:
        if base_engine is not None and schema is not None:
            with base_engine.begin() as connection:
                connection.execute(DropSchema(schema, cascade=True))
        engine.dispose()


@pytest.fixture
def settings(tmp_path):
    from app.core.config import Settings

    return Settings(
        _env_file=None,
        app_env="test",
        jwt_secret_key="test-only-secret-not-for-production-123456789",
        upload_directory=tmp_path / "uploads",
        chroma_persist_directory=tmp_path / "chroma",
    )


@pytest.fixture
def client(db, settings):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.api.dependencies import get_db

    application = create_app(settings)

    def override_db():
        try:
            yield db
        finally:
            db.rollback()

    application.dependency_overrides[get_db] = override_db
    with TestClient(application) as test_client:
        yield test_client


@pytest.fixture
def accounts(db):
    from app.core.enums import UserRole
    from app.core.security import hash_password
    from app.models.user import User

    users = {}
    for name, role in (
        ("admin", UserRole.ADMIN),
        ("lecturer", UserRole.LECTURER),
        ("student", UserRole.STUDENT),
        ("other", UserRole.STUDENT),
    ):
        user = User(
            full_name=name,
            email=f"{name}@example.com",
            password_hash=hash_password("Test-password-123!"),
            role=role,
        )
        db.add(user)
        users[name] = user
    db.commit()
    return users


@pytest.fixture
def headers(accounts, settings):
    from app.core.security import create_access_token

    return {
        name: {"Authorization": f"Bearer {create_access_token(user.id, settings)}"}
        for name, user in accounts.items()
    }


@pytest.fixture
def rag_resources(client, settings, tmp_path):
    """Small real local embedding model and persistent Chroma, no downloads."""
    from sentence_transformers import SentenceTransformer

    try:
        from sentence_transformers.sentence_transformer.modules import BoW
    except ImportError:
        from sentence_transformers.models import BoW
    from app.rag.embeddings.sentence_transformer import (
        SentenceTransformerEmbeddingProvider,
    )
    from app.rag.vectorstores.chroma import ChromaVectorStore
    from app.api.rag_dependencies import get_embedding_provider, get_vector_store

    model_path = tmp_path / "model"
    SentenceTransformer(
        modules=[
            BoW(
                vocab=[
                    "Artificial",
                    "intelligence",
                    "learning",
                    "machine",
                    "data",
                    "neural",
                    "networks",
                    "algorithms",
                    "Mathematics",
                    "science",
                    # Vietnamese whole-document summary commands must also
                    # have a nonzero vector in this tiny offline test model.
                    "tóm",
                ]
            )
        ]
    ).save(str(model_path))
    embedding = SentenceTransformerEmbeddingProvider(
        settings.model_copy(update={"embedding_model_name": str(model_path)})
    )
    store = ChromaVectorStore(settings)
    client.app.dependency_overrides[get_embedding_provider] = lambda: embedding
    client.app.dependency_overrides[get_vector_store] = lambda: store
    return embedding, store


@pytest.fixture
def pdf_bytes() -> bytes:
    import pymupdf

    with pymupdf.open() as pdf:
        pdf.new_page().insert_text(
            (72, 72),
            "Artificial intelligence and machine learning use data and algorithms.",
        )
        return pdf.tobytes()


@pytest.fixture
def subject(client, headers):
    major = client.post(
        "/api/v1/majors", headers=headers["admin"], json={"code": "IT", "name": "CNTT"}
    ).json()
    return client.post(
        "/api/v1/subjects",
        headers=headers["admin"],
        json={"major_id": major["id"], "code": "AI", "name": "Trí tuệ nhân tạo"},
    ).json()
