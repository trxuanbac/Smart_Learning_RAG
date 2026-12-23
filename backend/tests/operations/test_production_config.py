"""Production preparation must fail safely before any external service is used."""

import json
from pathlib import Path
import stat
import shutil
import subprocess
import sys

import pytest

from app.operations.production_config import (
    ProductionConfigurationError,
    check_production_configuration,
    prepare_production_configuration,
    read_private_environment,
)


BACKEND = Path(__file__).resolve().parents[2]


def write_private(path: Path, content: str) -> Path:
    path.write_text(content, encoding="utf-8")
    path.chmod(0o600)
    return path


def prepared(tmp_path: Path) -> Path:
    source = write_private(
        tmp_path / "backend.env",
        "LLM_PROVIDER=gemini\nLLM_MODEL_NAME=gemini-synthetic-test\n"
        "GEMINI_API_KEY=synthetic-private-provider-key-012345\n"
        "GOOGLE_CLIENT_ID=123456-test.apps.googleusercontent.com\n"
        "EMBEDDING_MODEL_NAME=sentence-transformers/synthetic-model\n"
        "RAG_CHUNK_SIZE=800\nRAG_CHUNK_OVERLAP=100\nRAG_REQUIRE_CITATIONS=false\n"
        "DATABASE_URL=postgresql://old:private-old-password@localhost/old\n"
        "JWT_SECRET_KEY=private-old-jwt\n",
    )
    output = tmp_path / ".env.production"
    prepare_production_configuration(
        domain="learning.university.vn",
        email="operator@university.vn",
        output=output,
        source=source,
    )
    return output


def test_preparation_copies_only_intended_settings_and_uses_new_secrets(tmp_path):
    output = prepared(tmp_path)
    env = read_private_environment(output)
    assert stat.S_IMODE(output.stat().st_mode) == 0o600
    assert env["LLM_MODEL_NAME"] == "gemini-synthetic-test"
    assert env["EMBEDDING_MODEL_NAME"] == "sentence-transformers/synthetic-model"
    assert env["GEMINI_API_KEY"] == "synthetic-private-provider-key-012345"
    assert env["RAG_CHUNK_SIZE"] == "800"
    assert env["RAG_REQUIRE_CITATIONS"] == "true"
    assert "DATABASE_URL" not in env and "private-old-password" not in output.read_text()
    assert "private-old-jwt" not in output.read_text()
    assert len(env["POSTGRES_PASSWORD"]) >= 48
    assert len(env["JWT_SECRET_KEY"]) >= 32
    assert json.loads(env["CORS_ORIGINS"]) == ["https://learning.university.vn"]
    assert not [item for item in check_production_configuration(output) if item.status == "FAIL"]


def test_preparation_never_overwrites_an_existing_file(tmp_path):
    output = prepared(tmp_path)
    previous = output.read_bytes()
    with pytest.raises(ProductionConfigurationError, match="exist"):
        prepare_production_configuration("learning.university.vn", "op@university.vn", output)
    assert output.read_bytes() == previous


@pytest.mark.parametrize("domain", [
    "localhost", "127.0.0.1", "https://learning.university.vn", "study.vn/path",
    "study.vn:443", "*.study.vn", "example.com", "study.invalid", "a b.vn",
])
def test_preparation_rejects_non_public_or_placeholder_hosts_without_writing(tmp_path, domain):
    output = tmp_path / ".env.production"
    with pytest.raises(ProductionConfigurationError):
        prepare_production_configuration(domain, "op@university.vn", output)
    assert not output.exists()


def test_private_environment_refuses_world_readable_and_symbolic_link(tmp_path):
    output = prepared(tmp_path)
    output.chmod(0o644)
    with pytest.raises(ProductionConfigurationError, match="0600|private"):
        read_private_environment(output)
    output.chmod(0o600)
    linked = tmp_path / "linked"
    linked.symlink_to(output)
    with pytest.raises(ProductionConfigurationError):
        read_private_environment(linked)


def test_preflight_refuses_a_fifo_instead_of_waiting_for_a_writer(tmp_path):
    import os

    source = tmp_path / "not-a-regular-file"
    os.mkfifo(source, mode=0o600)
    result = subprocess.run([
        sys.executable, str(BACKEND / "scripts/check_production.py"),
        "--env-file", str(source), "--skip-docker", "--json",
    ], capture_output=True, text=True, timeout=3)
    assert result.returncode == 1
    assert json.loads(result.stdout)[0]["status"] == "FAIL"


@pytest.mark.parametrize("line", ["APP_ENV=development", "CORS_ORIGINS='[\"https://other.vn\"]'",
    "POSTGRES_PASSWORD=short", "JWT_SECRET_KEY=short", "DEV_SEED_PASSWORD=demo-password",
    "GEMINI_API_KEY=", "LLM_MODEL_NAME=", "GOOGLE_CLIENT_ID=synthetic-private-bad-value"])
def test_preflight_reports_unsafe_values_without_echoing_secrets(tmp_path, line):
    output = prepared(tmp_path)
    name = line.split("=", 1)[0]
    content = "\n".join(x for x in output.read_text().splitlines() if not x.startswith(name + "="))
    output.write_text(content + "\n" + line + "\n")
    checks = check_production_configuration(output)
    assert any(item.status == "FAIL" for item in checks)
    rendered = repr(checks)
    assert "synthetic-private" not in rendered
    assert "demo-password" not in rendered


def test_environment_parser_refuses_ambiguous_duplicate_and_interpolated_values(tmp_path):
    for content in (
        "PUBLIC_DOMAIN=a.vn\nPUBLIC_DOMAIN=b.vn\n",
        "JWT_SECRET_KEY=${PRIVATE_KEY}\n", "JWT_SECRET_KEY=$PRIVATE_KEY\n",
        "LLM_MODEL_NAME='synthetic\\\\model'\n",
    ):
        path = write_private(tmp_path / "ambiguous.env", content)
        with pytest.raises(ProductionConfigurationError):
            read_private_environment(path)


def test_compose_preflight_does_not_inherit_shell_configuration_overrides(tmp_path):
    import os

    output = prepared(tmp_path)
    executable = tmp_path / "docker"
    executable.write_text(
        f"#!{sys.executable}\nimport os,sys\n"
        "sys.exit(7 if any(k in os.environ for k in ('PUBLIC_DOMAIN','LLM_MODEL_NAME','COMPOSE_PROJECT_NAME','LOG_LEVEL')) else 0)\n"
    )
    executable.chmod(0o700)
    result = subprocess.run([
        sys.executable, str(BACKEND / "scripts/check_production.py"), "--env-file", str(output), "--json",
    ], text=True, capture_output=True, env={**os.environ, "PATH": str(tmp_path),
        "PUBLIC_DOMAIN": "wrong-host.vn", "LLM_MODEL_NAME": "wrong-model",
        "LOG_LEVEL": "DEBUG", "COMPOSE_PROJECT_NAME": "wrong-project"})
    assert result.returncode == 0, result.stdout
    assert next(c for c in json.loads(result.stdout) if c["name"] == "compose")["status"] == "PASS"


def test_compose_error_diagnostics_cannot_expose_private_values(tmp_path):
    import os

    output = prepared(tmp_path)
    executable = tmp_path / "docker"
    executable.write_text(f"#!{sys.executable}\nimport sys\nprint('synthetic-private-leaked-value',file=sys.stderr)\nsys.exit(1)\n")
    executable.chmod(0o700)
    result = subprocess.run([
        sys.executable, str(BACKEND / "scripts/check_production.py"), "--env-file", str(output), "--json",
    ], text=True, capture_output=True, env={**os.environ, "PATH": str(tmp_path)})
    assert result.returncode == 1
    assert "synthetic-private-leaked-value" not in result.stdout + result.stderr


def test_generated_quoted_values_have_identical_meaning_in_compose(tmp_path):
    import os
    import re

    if not shutil.which("docker"):
        pytest.skip("Docker Compose CLI unavailable")
    source = write_private(tmp_path / "source.env", "LLM_PROVIDER=gemini\nLLM_MODEL_NAME=synthetic-model\nGEMINI_API_KEY=\"synthetic'quoted-key\"\n")
    output = tmp_path / ".env.production"
    prepare_production_configuration("learning.university.vn", "o'p@university.vn", output, source)
    compose = BACKEND.parent / "docker-compose.production.yml"
    variables = set(re.findall(r"\$\{([A-Z][A-Z0-9_]*)", compose.read_text()))
    result = subprocess.run([
        "docker", "compose", "--env-file", str(output), "-f", str(compose), "config", "--format", "json",
    ], capture_output=True, text=True, timeout=30,
        env={k: v for k, v in os.environ.items() if k not in variables and not k.startswith("COMPOSE_")})
    assert result.returncode == 0, "Compose could not render synthetic configuration"
    rendered = json.loads(result.stdout)
    assert rendered["services"]["backend"]["environment"]["GEMINI_API_KEY"] == "synthetic'quoted-key"
    assert rendered["services"]["gateway"]["environment"]["ACME_EMAIL"] == "o'p@university.vn"


def test_cli_reports_missing_provider_config_and_no_secret_in_output(tmp_path):
    output = tmp_path / ".env.production"
    created = subprocess.run([
        sys.executable, str(BACKEND / "scripts/prepare_production.py"),
        "--domain", "learning.university.vn", "--email", "op@university.vn", "--output", str(output),
    ], text=True, capture_output=True)
    assert created.returncode == 0, created.stderr
    values = read_private_environment(output)
    result = subprocess.run([
        sys.executable, str(BACKEND / "scripts/check_production.py"),
        "--env-file", str(output), "--skip-docker", "--json",
    ], text=True, capture_output=True)
    assert result.returncode == 1
    checks = json.loads(result.stdout)
    assert any(c["name"] == "provider" and c["status"] == "FAIL" for c in checks)
    assert values["JWT_SECRET_KEY"] not in result.stdout + result.stderr + created.stdout + created.stderr
    assert values["POSTGRES_PASSWORD"] not in result.stdout + result.stderr + created.stdout + created.stderr


def test_cli_invalid_config_never_prints_traceback_or_original_contents(tmp_path):
    source = write_private(tmp_path / "bad.env", "GOOGLE_CLIENT_ID=synthetic-private-invalid\n")
    result = subprocess.run([
        sys.executable, str(BACKEND / "scripts/check_production.py"),
        "--env-file", str(source), "--skip-docker", "--json",
    ], capture_output=True, text=True)
    assert result.returncode == 1
    assert "Traceback" not in result.stderr
    assert "synthetic-private-invalid" not in result.stdout + result.stderr


@pytest.mark.parametrize("changes", [
    {"EMAIL_VERIFICATION_ENABLED": "true"},
    {"SMTP_HOST": "smtp.university.vn"},
    {"SMTP_HOST": "smtp.university.vn", "SMTP_FROM_EMAIL": "login@university.vn", "SMTP_USERNAME": "test"},
    {"SMTP_PASSWORD": "synthetic-password"},
])
def test_partial_production_mail_settings_fail_without_disclosing_input(tmp_path, changes):
    path = prepared(tmp_path)
    lines = [line for line in path.read_text().splitlines() if line.split("=")[0] not in changes]
    path.write_text("\n".join(lines + [f"{key}={value}" for key, value in changes.items()]) + "\n")
    checks = check_production_configuration(path)
    assert any(c.name == "settings" and c.status == "FAIL" for c in checks)
    assert "synthetic-password" not in repr(checks)


def test_production_mail_status_requires_delivery_check(tmp_path):
    path = prepared(tmp_path)
    assert any(c.name == "email" and "SMTP disabled" in c.message for c in check_production_configuration(path))
    path.write_text(path.read_text().replace("SMTP_HOST=''", "SMTP_HOST=smtp.university.vn")
                    .replace("SMTP_FROM_EMAIL=''", "SMTP_FROM_EMAIL=login@university.vn")
                    .replace("EMAIL_VERIFICATION_ENABLED='false'", "EMAIL_VERIFICATION_ENABLED=true"))
    checks = check_production_configuration(path)
    assert all(c.status != "FAIL" for c in checks)
    assert any(c.name == "email" and c.status == "MANUAL" and "receipt" in c.message for c in checks)
