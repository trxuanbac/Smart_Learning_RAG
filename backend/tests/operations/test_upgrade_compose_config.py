"""Render deployment settings without a daemon, private env files, or services."""

import json
import os
from pathlib import Path
import shutil
import stat
import subprocess

import pytest

from app.core.config import Settings
from app.core.exceptions import UsageLimitError
from app.services.login_throttle import LoginThrottle


ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(params=["docker-compose.yml", "docker-compose.production.yml"])
def render_compose(request, tmp_path):
    docker = shutil.which("docker")
    if not docker:
        pytest.skip("Docker Compose CLI unavailable")

    def render(overrides=None):
        values = {
            "PUBLIC_DOMAIN": "learning.example.com",
            "ACME_EMAIL": "ops@example.com",
            "POSTGRES_PASSWORD": "a" * 48,
            "JWT_SECRET_KEY": "b" * 48,
            "LLM_PROVIDER": "gemini",
            "LLM_MODEL_NAME": "synthetic-test-model",
            "GEMINI_API_KEY": "synthetic-test-key",
            "CORS_ORIGINS": '["https://learning.example.com"]',
            **(overrides or {}),
        }
        env_file = tmp_path / "synthetic.env"
        env_file.write_text("\n".join(f"{key}={value}" for key, value in values.items()) + "\n")
        result = subprocess.run(
            [docker, "compose", "--env-file", str(env_file), "-f",
             str(ROOT / request.param), "config", "--format", "json"],
            capture_output=True,
            text=True,
            timeout=30,
            # Explicit synthetic values cannot be overridden by shell settings.
            env={key: os.environ[key] for key in ("PATH", "HOME") if key in os.environ},
        )
        assert result.returncode == 0, result.stderr
        return json.loads(result.stdout)

    return render


def backend_settings(config, monkeypatch):
    with monkeypatch.context() as environment:
        for key in list(os.environ):
            environment.delenv(key)
        for key, value in config["services"]["backend"]["environment"].items():
            environment.setenv(key, value)
        return Settings(_env_file=None)


def test_upgrade_defaults_keep_optional_services_disabled(render_compose, monkeypatch):
    settings = backend_settings(render_compose(), monkeypatch)

    assert settings.quality_judge_enabled is False
    assert settings.email_verification_enabled is False
    assert settings.email_verification_required is False
    assert settings.effective_auth_login_throttle is True
    assert settings.word_preview_enabled is True


def test_upgrade_overrides_reach_backend_settings(render_compose, monkeypatch):
    settings = backend_settings(render_compose({
        "QUALITY_JUDGE_ENABLED": "true",
        "QUALITY_JUDGE_MAX_INVALID_RETRIES": "0",
        "QUALITY_JUDGE_TIMEOUT_SECONDS": "22",
        "QUALITY_JUDGE_MAX_OUTPUT_TOKENS": "2048",
        "SMTP_HOST": "smtp.example.com",
        "SMTP_FROM_EMAIL": "no-reply@example.com",
        "EMAIL_VERIFICATION_ENABLED": "true",
        "EMAIL_VERIFICATION_REQUIRED": "true",
        "EMAIL_VERIFICATION_TOKEN_MINUTES": "15",
        "EMAIL_VERIFICATION_COOLDOWN_SECONDS": "90",
        "AUTH_LOGIN_THROTTLE_ENABLED": "false",
        "AUTH_LOGIN_MAX_ATTEMPTS": "6",
        "AUTH_LOGIN_IP_MAX_ATTEMPTS": "30",
        "AUTH_LOGIN_WINDOW_SECONDS": "120",
        "AUTH_LOGIN_THROTTLE_DIRECTORY": "/app/data/uploads/.custom_auth_limits",
        "WORD_PREVIEW_ENABLED": "false",
        "WORD_PREVIEW_DIRECTORY": "/app/data/custom_previews",
        "WORD_PREVIEW_MAX_INPUT_MB": "12",
        "WORD_PREVIEW_MAX_PAGES": "80",
        "WORD_PREVIEW_MAX_OUTPUT_MB": "60",
        "WORD_PREVIEW_CACHE_TTL_SECONDS": "3600",
        "WORD_PREVIEW_CACHE_MAX_MB": "250",
        "WORD_PREVIEW_DPI": "96",
        "WORD_PREVIEW_RENDERER_REVISION": "fonts-v2",
    }), monkeypatch)

    expected = {
        "quality_judge_enabled": True,
        "quality_judge_max_invalid_retries": 0,
        "quality_judge_timeout_seconds": 22.0,
        "quality_judge_max_output_tokens": 2048,
        "email_verification_enabled": True,
        "email_verification_required": True,
        "email_verification_token_minutes": 15,
        "email_verification_cooldown_seconds": 90,
        "auth_login_throttle_enabled": False,
        "auth_login_max_attempts": 6,
        "auth_login_ip_max_attempts": 30,
        "auth_login_window_seconds": 120,
        "auth_login_throttle_directory": Path("/app/data/uploads/.custom_auth_limits"),
        "word_preview_enabled": False,
        "word_preview_directory": Path("/app/data/custom_previews"),
        "word_preview_max_input_mb": 12,
        "word_preview_max_pages": 80,
        "word_preview_max_output_mb": 60,
        "word_preview_cache_ttl_seconds": 3600,
        "word_preview_cache_max_mb": 250,
        "word_preview_dpi": 96,
        "word_preview_renderer_revision": "fonts-v2",
    }
    assert settings.model_dump(include=set(expected)) == expected


def test_login_limit_survives_backend_recreation_in_private_named_volume(
    render_compose, monkeypatch, tmp_path,
):
    config = render_compose()
    settings = backend_settings(config, monkeypatch)
    throttle_directory = settings.auth_login_throttle_directory
    mounts = [
        mount for mount in config["services"]["backend"]["volumes"]
        if throttle_directory.is_relative_to(mount["target"])
    ]
    assert len(mounts) == 1, "Login counters must survive container recreation"
    mount = mounts[0]
    assert mount["type"] == "volume"
    assert mount["source"] in config["volumes"]
    assert not mount.get("read_only", False)
    relative_directory = throttle_directory.relative_to(mount["target"])
    assert relative_directory.parts[0].startswith(".")

    # Map the rendered named volume into a temporary directory, then recreate
    # the consumer with the same persistent state instead of starting containers.
    local_directory = tmp_path / "volume" / relative_directory
    settings = settings.model_copy(update={"auth_login_throttle_directory": local_directory})
    throttle = LoginThrottle(settings, clock=lambda: 1000)
    for _ in range(10):
        throttle.check_attempt("student@example.com", "192.0.2.1")
    recreated_settings = backend_settings(render_compose(), monkeypatch).model_copy(
        update={"auth_login_throttle_directory": local_directory},
    )
    with pytest.raises(UsageLimitError):
        LoginThrottle(recreated_settings, clock=lambda: 1001).check_attempt(
            "student@example.com", "192.0.2.1",
        )
    assert stat.S_IMODE(local_directory.stat().st_mode) == 0o700
    assert stat.S_IMODE((local_directory / "login.json").stat().st_mode) == 0o600
