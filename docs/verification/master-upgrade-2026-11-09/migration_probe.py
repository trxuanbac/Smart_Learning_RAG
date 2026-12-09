"""Rehearse the upgrade on a disposable local PostgreSQL *_test database only.

Run from backend/ with the project virtualenv. The database must be empty.
This probe never opens the configured application database or calls a provider.
"""

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys
from uuid import UUID

from alembic import command
from alembic.config import Config
from sqlalchemy import MetaData, create_engine, inspect, select, text
from sqlalchemy.engine import make_url


BACKEND = Path(__file__).resolve().parents[3] / "backend"
sys.path.insert(0, str(BACKEND))
LEGACY = "a92d7ef403b1"
HEAD = "d3f71a2c9b60"
TABLES = {
    "users", "majors", "subjects", "documents", "document_chunks",
    "conversations", "messages", "message_sources",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database-url", required=True)
    args = parser.parse_args()
    url = make_url(args.database_url)
    if url.get_backend_name() != "postgresql" or not (url.database or "").endswith("_test"):
        parser.error("Only a disposable PostgreSQL *_test database is allowed")
    host = url.query.get("host", url.host or "")
    if host not in {"localhost", "127.0.0.1", "::1"} and not str(host).startswith("/private/tmp/"):
        parser.error("Only localhost or a /private/tmp socket is allowed")
    engine = create_engine(url, hide_parameters=True)
    try:
        if inspect(engine).get_table_names():
            parser.error("The test database must be empty; existing data will not be modified")
        os.environ.update(
            DATABASE_URL=args.database_url, APP_ENV="test",
            GEMINI_API_KEY="", OPENAI_API_KEY="", SMTP_HOST="",
            DOCUMENT_PROCESSING_ENABLED="false",
        )
        config = Config(str(BACKEND / "alembic.ini"))
        command.upgrade(config, LEGACY)
        metadata = MetaData()
        metadata.reflect(engine)
        now = datetime(2026, 11, 9, tzinfo=timezone.utc)
        ids = [UUID(int=value) for value in range(1, 5)]
        with engine.begin() as connection:
            connection.execute(metadata.tables["users"].insert(), dict(
                id=ids[0], full_name="Synthetic migration account", email="migration@example.com",
                password_hash="synthetic-preserved-hash", role="STUDENT", is_active=True,
                token_version=7, created_at=now, updated_at=now,
            ))
            connection.execute(metadata.tables["documents"].insert(), dict(
                id=ids[1], uploader_id=ids[0], file_name="Tài liệu gốc.docx",
                stored_file_name="synthetic.docx", file_path="/synthetic/not-created.docx",
                mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                file_size=100, visibility="PRIVATE", processing_status="READY",
                word_source_segments=[{"segment_number": 1, "text": "Nội dung gốc tiếng Việt."}],
                created_at=now, updated_at=now,
            ))
            connection.execute(metadata.tables["conversations"].insert(), dict(
                id=ids[2], user_id=ids[0], document_id=ids[1], title="Synthetic history",
                scope="PRIVATE_DOCUMENT", created_at=now, updated_at=now,
            ))
            connection.execute(metadata.tables["messages"].insert(), dict(
                id=ids[3], conversation_id=ids[2], role="ASSISTANT",
                content="Câu trả lời gốc — original answer.", feedback_rating="HELPFUL",
                created_at=now,
            ))

        def snapshot():
            with engine.connect() as connection:
                return {
                    name: connection.execute(select(metadata.tables[name]).order_by(
                        metadata.tables[name].c.id
                    )).all()
                    for name in sorted(TABLES)
                }

        before = snapshot()
        command.upgrade(config, "head")
        assert snapshot() == before, "Upgrade changed legacy values"
        assert set(inspect(engine).get_table_names()) == TABLES | {"alembic_version"}
        with engine.connect() as connection:
            assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == HEAD
            assert connection.execute(text("SELECT revoked_access_tokens, email_verified_at FROM users")).one() == (None, None)
            assert connection.execute(text("SELECT word_structure FROM documents")).scalar_one() is None
            assert connection.execute(text("SELECT generation_metadata FROM messages")).scalar_one() is None
        command.check(config)
        print("PASS: full PostgreSQL upgrade, eight business tables, legacy rows preserved, metadata matches")

        with engine.begin() as connection:
            connection.execute(
                text("UPDATE users SET revoked_access_tokens = CAST(:revocations AS JSON)"),
                {"revocations": json.dumps([{"token_hash": "synthetic", "expires_at": 4102444800}])},
            )
        try:
            command.downgrade(config, LEGACY)
        except RuntimeError as error:
            assert "revok" in str(error).lower(), "Unexpected downgrade failure"
        else:
            raise AssertionError("Downgrade discarded revoked sessions")
        with engine.begin() as connection:
            assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == HEAD
            assert connection.execute(text("SELECT revoked_access_tokens FROM users")).scalar_one()
            connection.execute(text("UPDATE users SET revoked_access_tokens = NULL"))
        command.downgrade(config, LEGACY)
        assert snapshot() == before, "Safe downgrade changed legacy values"
        command.upgrade(config, "head")
        command.check(config)
        assert snapshot() == before
        print("PASS: unsafe downgrade rejected atomically; safe rollback and re-upgrade preserve legacy data")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
