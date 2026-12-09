"""Private operation allowances are durable and conservative, not billing data."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import pytest

from app.core.config import Settings


def configuration(tmp_path: Path, **updates) -> Settings:
    return Settings(
        _env_file=None,
        app_env="test",
        upload_directory=tmp_path,
        usage_limits_enabled=True,
        usage_daily_chat_limit=2,
        usage_daily_summary_limit=1,
        **updates,
    )


def test_daily_reservation_survives_new_service_and_rejects_over_limit(tmp_path):
    from app.core.exceptions import UsageLimitError
    from app.services.usage_service import UsageService

    settings = configuration(tmp_path)
    user = uuid4()
    UsageService(settings).reserve_chat(user, summary=True)
    UsageService(settings).reserve_chat(user, summary=False)
    with pytest.raises(UsageLimitError):
        UsageService(settings).reserve_chat(user, summary=False)
    record = json.loads((tmp_path / ".usage" / f"{user}.json").read_text())
    assert record["chat_requests"] == 2 and record["summary_requests"] == 1
    assert (tmp_path / ".usage" / f"{user}.json").stat().st_mode & 0o777 == 0o600


def test_summary_allowance_failure_does_not_consume_regular_allowance(tmp_path):
    from app.core.exceptions import UsageLimitError
    from app.services.usage_service import UsageService

    usage = UsageService(configuration(tmp_path))
    user = uuid4()
    usage.reserve_chat(user, summary=True)
    with pytest.raises(UsageLimitError):
        usage.reserve_chat(user, summary=True)
    usage.reserve_chat(user, summary=False)


def test_day_reset_is_utc_and_clock_backwards_cannot_reopen_allowance(tmp_path):
    from app.core.exceptions import UsageLimitError
    from app.services.usage_service import UsageService

    clock = [datetime(2026, 10, 24, 23, 59, tzinfo=timezone.utc)]
    usage = UsageService(configuration(tmp_path), now=lambda: clock[0])
    user = uuid4()
    usage.reserve_chat(user, summary=False)
    usage.reserve_chat(user, summary=False)
    clock[0] = datetime(2026, 10, 25, tzinfo=timezone.utc)
    usage.reserve_chat(user, summary=False)
    usage.reserve_chat(user, summary=False)
    clock[0] = datetime(2026, 10, 24, 23, 59, tzinfo=timezone.utc)
    with pytest.raises(UsageLimitError):
        usage.reserve_chat(user, summary=False)


def test_parallel_reservations_cannot_exceed_daily_limit(tmp_path):
    from app.core.exceptions import UsageLimitError
    from app.services.usage_service import UsageService

    user = uuid4()
    settings = configuration(tmp_path)
    barrier = Barrier(6)

    def reserve(_):
        barrier.wait()
        try:
            UsageService(settings).reserve_chat(user, summary=False)
            return True
        except UsageLimitError:
            return False

    with ThreadPoolExecutor(max_workers=6) as pool:
        assert sum(pool.map(reserve, range(6))) == 2


def test_active_chat_slot_releases_on_failure_and_isolated_between_users(tmp_path):
    from app.core.exceptions import UsageLimitError
    from app.services.usage_service import UsageService

    usage = UsageService(configuration(tmp_path))
    user = uuid4()
    with usage.chat_slot(user):
        with pytest.raises(UsageLimitError):
            with UsageService(configuration(tmp_path)).chat_slot(user):
                pytest.fail("Concurrent same-account generation was allowed")
        with usage.chat_slot(uuid4()):
            pass
    with usage.chat_slot(user):
        pass


@pytest.mark.parametrize("body", ["not json", "{}", '{"chat_requests":true}'])
def test_corrupt_state_fails_closed_instead_of_resetting(tmp_path, body):
    from app.core.exceptions import ServiceUnavailableError
    from app.services.usage_service import UsageService

    user = uuid4()
    (tmp_path / ".usage").mkdir()
    (tmp_path / ".usage" / f"{user}.json").write_text(body)
    with pytest.raises(ServiceUnavailableError):
        UsageService(configuration(tmp_path)).reserve_chat(user, summary=False)


def test_symlink_state_never_changes_external_target(tmp_path):
    from app.core.exceptions import ServiceUnavailableError
    from app.services.usage_service import UsageService

    user = uuid4()
    outside = tmp_path / "outside"
    outside.write_text("private")
    (tmp_path / ".usage").mkdir()
    (tmp_path / ".usage" / f"{user}.json").symlink_to(outside)
    with pytest.raises(ServiceUnavailableError):
        UsageService(configuration(tmp_path)).reserve_chat(user, summary=False)
    assert outside.read_text() == "private"


def test_test_environment_defaults_off_without_touching_storage(tmp_path):
    from app.services.usage_service import UsageService

    settings = Settings(_env_file=None, app_env="test", upload_directory=tmp_path)
    UsageService(settings).reserve_chat(uuid4(), summary=False)
    assert list(tmp_path.iterdir()) == []


def test_partial_json_record_does_not_restore_missing_counters(tmp_path):
    from app.core.exceptions import ServiceUnavailableError
    from app.services.usage_service import UsageService

    user = uuid4()
    (tmp_path / ".usage").mkdir()
    (tmp_path / ".usage" / f"{user}.json").write_text(
        json.dumps(
            {"user_id": str(user), "window_date": datetime.now(timezone.utc).date().isoformat()}
        )
    )
    with pytest.raises(ServiceUnavailableError):
        UsageService(configuration(tmp_path)).reserve_chat(user, summary=False)


def test_slot_does_not_translate_work_errors_to_a_quota_outage(tmp_path):
    from app.services.usage_service import UsageService

    with pytest.raises(ValueError, match="work failed"):
        with UsageService(configuration(tmp_path)).chat_slot(uuid4()):
            raise ValueError("work failed")


def test_unstarted_stream_close_releases_slot_across_worker_threads(tmp_path):
    from app.services.usage_service import UsageService
    from app.services.usage_stream import GuardedUsageStream

    usage = UsageService(configuration(tmp_path))
    user = uuid4()
    slot = usage.chat_slot(user)
    slot.__enter__()

    def events():
        yield {"event": "status"}

    stream = GuardedUsageStream(events(), lambda: slot.__exit__(None, None, None))
    with ThreadPoolExecutor(max_workers=1) as pool:
        pool.submit(stream.close).result()
    with usage.chat_slot(user):
        pass
