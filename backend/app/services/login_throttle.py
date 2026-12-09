"""Shared, bounded login limits keyed by HMAC rather than raw identity or address."""

from collections.abc import Callable
import hashlib
import hmac
import json
import math
from pathlib import Path
import time
from filelock import FileLock, Timeout
from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableError, UsageLimitError
from app.evaluation.research_io import write_json

MAX_BUCKETS = 10000
MAX_STATE_BYTES = 2 * 1024 * 1024


class LoginThrottle:
    """Rate-limit attempts across processes sharing the configured private directory.

    This is a fixed window for all credential attempts, not a permanent account
    disable. Known and unknown addresses follow identical rules. Horizontally
    separate deployments must share this directory or enforce limits at the edge.
    """

    def __init__(self, settings: Settings, *, clock: Callable[[], float] = time.time) -> None:
        self.settings, self.clock = settings, clock

    def _key(self, value: str) -> str:
        return hmac.new(
            self.settings.jwt_secret_key.get_secret_value().encode(), value.encode(), hashlib.sha256
        ).hexdigest()

    def check_attempt(self, email: str, client_address: str) -> None:
        if not self.settings.effective_auth_login_throttle:
            return
        now = self.clock()
        if not math.isfinite(now) or now < 0:
            raise ServiceUnavailableError("Login protection is temporarily unavailable")
        directory = Path(self.settings.auth_login_throttle_directory)
        path = directory / "login.json"
        try:
            directory.mkdir(parents=True, exist_ok=True, mode=0o700)
            directory.chmod(0o700)
            if path.is_symlink():
                raise ValueError("Unsafe state path")
            with FileLock(str(directory / "login.lock"), timeout=2):
                state = {}
                if path.exists():
                    if path.stat().st_size > MAX_STATE_BYTES:
                        raise ValueError("State too large")
                    state = json.loads(path.read_text())
                    if not isinstance(state, dict) or len(state) > MAX_BUCKETS:
                        raise ValueError("Invalid state")
                    for value in state.values():
                        if (
                            not isinstance(value, dict)
                            or type(value.get("count")) is not int
                            or value["count"] < 0
                            or type(value.get("until")) not in (int, float)
                            or not math.isfinite(value["until"])
                        ):
                            raise ValueError("Invalid bucket")
                state = {key: value for key, value in state.items() if value["until"] > now}
                keys = [
                    (
                        self._key("identity:" + email.strip().lower()),
                        self.settings.auth_login_max_attempts,
                    ),
                    (
                        self._key("address:" + client_address),
                        self.settings.auth_login_ip_max_attempts,
                    ),
                ]
                for key, limit in keys:
                    bucket = state.get(key)
                    if bucket and bucket["count"] >= limit:
                        raise UsageLimitError(
                            "Too many login attempts. Please try again later.",
                            math.ceil(bucket["until"] - now),
                        )
                if len(state) + sum(key not in state for key, _ in keys) > MAX_BUCKETS:
                    raise UsageLimitError(
                        "Too many login attempts. Please try again later.",
                        self.settings.auth_login_window_seconds,
                    )
                for key, _ in keys:
                    bucket = state.setdefault(
                        key, {"count": 0, "until": now + self.settings.auth_login_window_seconds}
                    )
                    bucket["count"] += 1
                write_json(path, state)
                path.chmod(0o600)
        except (OSError, ValueError, TypeError, Timeout):
            raise ServiceUnavailableError("Login protection is temporarily unavailable") from None
