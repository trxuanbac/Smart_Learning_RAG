"""Local browser harness: real PostgreSQL/PDF/embedding/Chroma; LLM is test-only.

Never use this entry point for the application. It resets only the dedicated
smart_learning_rag_browser_test database and data/browser-tests vector index.
"""

import json
import os
import secrets
from sqlalchemy import make_url
from sqlalchemy.orm import Session
from unittest.mock import create_autospec
import pymupdf
import uvicorn
from app.api.rag_dependencies import get_llm_provider
from app.core.config import BACKEND_DIR, Settings
from app.core.enums import UserRole
from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_engine
from app.main import create_app
from app.models import User
from app.rag.llms.base import LLMProvider
from app.rag.vectorstores.chroma import ChromaVectorStore

TEST_PASSWORD = "Browser-only-test-password-123!"
DIRECTORY = BACKEND_DIR / "data" / "browser-tests"
DATABASE_URL = os.environ.get(
    "BROWSER_TEST_DATABASE_URL",
    "postgresql+psycopg://smart_learning_rag:smart_learning_rag_dev@127.0.0.1:55432/smart_learning_rag_browser_test",
)


def prepare() -> Settings:
    """Reset only the dedicated test DB; fixtures are not thesis research data."""
    url = make_url(DATABASE_URL)
    if url.database != "smart_learning_rag_browser_test" or url.host not in {
        "localhost",
        "127.0.0.1",
    }:
        raise ValueError(
            "Browser harness requires the dedicated local smart_learning_rag_browser_test database"
        )
    from sentence_transformers import SentenceTransformer

    try:
        from sentence_transformers.sentence_transformer.modules import BoW
    except ImportError:
        from sentence_transformers.models import BoW
    DIRECTORY.mkdir(parents=True, exist_ok=True)
    model_path = DIRECTORY / "model"
    SentenceTransformer(
        modules=[
            BoW(
                vocab=[
                    "artificial",
                    "intelligence",
                    "learning",
                    "machine",
                    "data",
                    "neural",
                    "networks",
                    "algorithms",
                    "mathematics",
                    "science",
                ]
            )
        ]
    ).save(str(model_path))
    settings = Settings(
        _env_file=None,
        app_env="test",
        database_url=DATABASE_URL,
        jwt_secret_key=secrets.token_urlsafe(48),
        embedding_model_name=str(model_path),
        upload_directory=DIRECTORY / "uploads",
        chroma_persist_directory=DIRECTORY / "chroma",
    )
    engine = get_engine(settings)
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())
    with Session(engine) as session:
        for email, name, role in (
            ("admin@browser.example", "Quản trị kiểm thử", UserRole.ADMIN),
            ("candidate@browser.example", "Ứng viên kiểm thử", UserRole.STUDENT),
            ("student@browser.example", "Sinh viên kiểm thử", UserRole.STUDENT),
            ("lecturer@browser.example", "Giảng viên kiểm thử", UserRole.LECTURER),
        ):
            session.add(
                User(
                    full_name=name,
                    email=email,
                    password_hash=hash_password(TEST_PASSWORD),
                    role=role,
                )
            )
        session.commit()
    ChromaVectorStore(settings).clear()
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text(
            (72, 72),
            "Artificial intelligence and machine learning use data and algorithms.\nNeural networks are models used in machine learning.",
        )
        pdf.save(str(DIRECTORY / "fixture.pdf"))
    return settings


def main() -> None:
    settings = prepare()
    app = create_app(settings)
    provider = create_autospec(LLMProvider, instance=True)

    def answer(system_prompt: str, user_prompt: str) -> str:
        context = json.loads(user_prompt)["CONTEXT"]
        return "Phản hồi fixture kiểm thử (LLM mock): " + context[0]["text"]

    provider.generate.side_effect = answer
    app.dependency_overrides[get_llm_provider] = lambda: provider
    uvicorn.run(app, host="127.0.0.1", port=8123, log_level="warning")


if __name__ == "__main__":
    main()
