#!/usr/bin/env python3
"""Create local .env files from the committed examples.

Never overwrites an existing file. For a new backend/.env it generates a random
JWT_SECRET_KEY and DEV_SEED_PASSWORD, and points DATABASE_URL at the Docker
PostgreSQL from docker-compose.dev.yml, so the app runs without manual editing;
LLM keys (GEMINI_API_KEY / OPENAI_API_KEY) still have to be filled in by hand.
"""

from __future__ import annotations

import os
import re
import secrets
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Must match the default in docker-compose.dev.yml (override both with DEV_POSTGRES_PASSWORD).
DEV_POSTGRES_PASSWORD = os.environ.get("DEV_POSTGRES_PASSWORD", "smart_learning_rag_dev")


def _set_if_empty(text: str, key: str, value: str) -> str:
    return re.sub(rf"^{key}=\s*$", f"{key}={value}", text, flags=re.MULTILINE)


def main() -> None:
    backend_env = ROOT / "backend/.env"
    if backend_env.exists():
        print("backend/.env exists: kept unchanged")
    else:
        text = (ROOT / "backend/.env.example").read_text(encoding="utf-8")
        text = _set_if_empty(text, "JWT_SECRET_KEY", secrets.token_urlsafe(48))
        text = _set_if_empty(text, "DEV_SEED_PASSWORD", secrets.token_urlsafe(12))
        # The committed template keeps a placeholder password; use the dev database one.
        text = re.sub(
            r"^(DATABASE_URL=[^:]+://[^:]+:)change-me@",
            lambda m: f"{m.group(1)}{DEV_POSTGRES_PASSWORD}@",
            text,
            flags=re.MULTILINE,
        )
        backend_env.write_text(text, encoding="utf-8")
        backend_env.chmod(0o600)
        print("backend/.env created (random JWT secret and seed password).")
        print("  -> Add GEMINI_API_KEY or OPENAI_API_KEY to enable answers: docs/GEMINI_SETUP.md")

    frontend_env = ROOT / "frontend/.env"
    if frontend_env.exists():
        print("frontend/.env exists: kept unchanged")
    else:
        shutil.copyfile(ROOT / "frontend/.env.example", frontend_env)
        print("frontend/.env created.")


if __name__ == "__main__":
    main()
