"""Bounded shared-filesystem throttle treats known and unknown emails identically."""

import json
import pytest
from app.core.config import Settings
from app.core.exceptions import UsageLimitError
from app.services.login_throttle import LoginThrottle


def configuration(tmp_path):
    return Settings(
        _env_file=None,
        app_env="test",
        jwt_secret_key="isolated-test-jwt-key-12345678901234567890",
        auth_login_throttle_enabled=True,
        auth_login_max_attempts=3,
        auth_login_window_seconds=30,
        auth_login_throttle_directory=tmp_path / "limits",
    )


def test_throttle_is_shared_bounded_and_expires_without_email_or_ip_on_disk(tmp_path):
    settings = configuration(tmp_path)
    clock = [1000.0]
    first = LoginThrottle(settings, clock=lambda: clock[0])
    second = LoginThrottle(settings, clock=lambda: clock[0])
    for _ in range(3):
        first.check_attempt("student@example.com", "192.0.2.2")
    with pytest.raises(UsageLimitError) as error:
        second.check_attempt("student@example.com", "192.0.2.3")
    assert error.value.retry_after == 30
    saved = (settings.auth_login_throttle_directory / "login.json").read_text()
    assert "student@example.com" not in saved and "192.0.2." not in saved
    assert len(json.loads(saved)) <= 4
    clock[0] = 1031
    second.check_attempt("student@example.com", "192.0.2.2")


def test_unknown_addresses_have_same_limit_and_http_retry_semantics(tmp_path):
    limiter = LoginThrottle(configuration(tmp_path), clock=lambda: 1000)
    for email in ("known@example.com", "unknown@example.com"):
        for _ in range(3):
            limiter.check_attempt(email, "192.0.2.9")
        with pytest.raises(UsageLimitError):
            limiter.check_attempt(email, "192.0.2.9")


def test_disabled_throttle_never_creates_state(tmp_path):
    settings = configuration(tmp_path).model_copy(update={"auth_login_throttle_enabled": False})
    limiter = LoginThrottle(settings)
    for _ in range(5):
        limiter.check_attempt("x@example.com", "192.0.2.2")
    assert not settings.auth_login_throttle_directory.exists()
