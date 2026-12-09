"""Only facilitator-supplied observations contribute to private UAT exports."""

import csv
import importlib.util
import json
from pathlib import Path

import pytest


def api():
    from app.evaluation import uat

    return uat


def observation(**changes):
    return {
        "session_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "participant_user_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        "task_id": "UAT01",
        "test_date": "2026-11-04",
        "started_at": "2026-11-04T10:00:00+07:00",
        "ended_at": "2026-11-04T10:00:30+07:00",
        "status": "COMPLETED",
        "error_types": [],
        "assistance": False,
        "feedback": "Observed private feedback; user@example.test",
        "satisfaction_score": 4,
        "observed_by_facilitator": True,
        **changes,
    }


def record(directory, **changes):
    return api().record_uat_observation(directory, observation(**changes))


def test_empty_study_creates_no_participants_or_scores_and_exports_null_means(tmp_path):
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    assert list((study / "records").iterdir()) == []
    assert study.stat().st_mode & 0o777 == 0o700
    assert (study / ".participant-key").stat().st_mode & 0o777 == 0o600
    result = api().export_uat_study(study, tmp_path / "export")
    assert result["status"] == "WAITING_FOR_REAL_OBSERVATIONS"
    assert result["participant_count"] == 0
    assert result["task_completion_rate"] == {"value": None, "numerator": 0, "denominator": 0}
    assert result["average_completion_time_seconds"]["value"] is None
    assert result["satisfaction_score"]["value"] is None
    with (tmp_path / "export" / "observations.csv").open() as stream:
        assert list(csv.DictReader(stream)) == []


def test_measured_summary_uses_real_attempts_skips_and_nullable_satisfaction(tmp_path):
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    record(study)
    record(
        study, task_id="UAT02", status="FAILED", ended_at="2026-11-04T10:01:30+07:00",
        satisfaction_score=None, error_types=["LOGIN_REJECTED", "LOGIN_REJECTED"],
    )
    record(
        study, task_id="UAT03", status="SKIPPED", started_at=None, ended_at=None,
        satisfaction_score=None, feedback=None,
    )
    summary = api().export_uat_study(study, tmp_path / "export")
    assert summary["participant_count"] == 1
    assert summary["observation_count"] == 3
    assert summary["task_completion_rate"] == {"value": 0.5, "numerator": 1, "denominator": 2}
    assert summary["task_failure_rate"] == {"value": 0.5, "numerator": 1, "denominator": 2}
    assert summary["skipped_count"] == 1
    assert summary["average_completion_time_seconds"] == {
        "value": 30.0, "numerator": 30.0, "denominator": 1,
    }
    assert summary["satisfaction_score"] == {"value": 4.0, "numerator": 4, "denominator": 1}
    assert summary["error_frequency"] == {"LOGIN_REJECTED": 2}
    assert summary["per_task"]["UAT02"]["failed"] == 1
    assert summary["feedback_count"] == 2


def test_anonymous_csv_hides_account_ids_notes_and_precise_session_times(tmp_path):
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    record(study, feedback="=HYPERLINK(\"https://private.test\")")
    record(study, task_id="UAT02")
    api().export_uat_study(study, tmp_path / "first")
    api().export_uat_study(study, tmp_path / "second")
    payload = (tmp_path / "first" / "observations.csv").read_text()
    assert "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" not in payload
    assert "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" not in payload
    assert "HYPERLINK" not in payload
    assert "10:00" not in payload
    rows = list(csv.DictReader(payload.splitlines()))
    assert rows[0]["participant_code"] == rows[1]["participant_code"]
    assert rows[0]["test_date"] == "2026-11-04"
    assert payload == (tmp_path / "second" / "observations.csv").read_text()
    another = tmp_path / "another-study"
    api().initialize_uat_study(another)
    record(another)
    api().export_uat_study(another, tmp_path / "third")
    third = list(csv.DictReader((tmp_path / "third" / "observations.csv").open()))
    assert rows[0]["participant_code"] != third[0]["participant_code"]


@pytest.mark.parametrize(
    "change",
    [
        {"observed_by_facilitator": False},
        {"observed_by_facilitator": 1},
        {"task_id": "UAT18"},
        {"ended_at": "2026-11-04T09:59:59+07:00"},
        {"started_at": "2026-11-04T10:00:00"},
        {"test_date": "2026-11-03"},
        {"satisfaction_score": 0},
        {"satisfaction_score": True},
        {"error_types": ["=secret"]},
        {"email": "private@example.test"},
        {"status": "COMPLETED", "ended_at": None},
        {"status": "SKIPPED", "started_at": None, "ended_at": None},
    ],
)
def test_invalid_or_unobserved_results_never_write_records(tmp_path, change):
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    with pytest.raises(ValueError):
        record(study, **change)
    assert list((study / "records").iterdir()) == []


def test_records_and_exports_are_immutable_and_invalid_study_is_not_reinitialized(tmp_path):
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    target = record(study)
    previous = target.read_bytes()
    with pytest.raises(ValueError, match="already|duplicate"):
        record(study, status="FAILED")
    assert target.read_bytes() == previous
    with pytest.raises(ValueError, match="fresh|existing"):
        api().initialize_uat_study(study)
    api().export_uat_study(study, tmp_path / "export")
    with pytest.raises(ValueError, match="fresh|existing"):
        api().export_uat_study(study, tmp_path / "export")
    (study / ".participant-key").unlink()
    with pytest.raises(ValueError, match="key|study"):
        api().export_uat_study(study, tmp_path / "lost-key")
    assert not (tmp_path / "lost-key").exists()


def test_one_session_cannot_be_reassigned_to_another_participant(tmp_path):
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    record(study)
    with pytest.raises(ValueError, match="participant|session"):
        record(
            study, task_id="UAT02",
            participant_user_id="cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        )
    assert len(list((study / "records").iterdir())) == 1


def test_corrupt_protocol_is_rejected_without_publishing_any_report(tmp_path):
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    (study / "protocol.json").write_text("[]")
    with pytest.raises(ValueError, match="study|protocol"):
        api().export_uat_study(study, tmp_path / "export")
    assert not (tmp_path / "export").exists()


def test_cli_init_record_export_preserves_private_observation_and_no_database(tmp_path):
    path = Path(__file__).resolve().parents[2] / "scripts" / "uat.py"
    spec = importlib.util.spec_from_file_location("uat_test_cli", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    study = tmp_path / "study"
    assert module.main(["init", "--directory", str(study)]) == 0
    supplied = tmp_path / "observed.json"
    supplied.write_text(json.dumps(observation()))
    assert module.main(["record", "--directory", str(study), "--input", str(supplied)]) == 0
    assert module.main([
        "export", "--directory", str(study), "--output-directory", str(tmp_path / "export"),
    ]) == 0
    assert len(list((study / "records").iterdir())) == 1
    assert (tmp_path / "export" / "summary.json").is_file()


def test_cli_validation_does_not_print_private_payload_values(tmp_path, capsys):
    path = Path(__file__).resolve().parents[2] / "scripts" / "uat.py"
    spec = importlib.util.spec_from_file_location("uat_invalid_test_cli", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    supplied = tmp_path / "private-input.json"
    supplied.write_text(json.dumps(observation(
        participant_user_id="private-account-identity",
        unexpected="private-token-value",
    )))
    assert module.main(["record", "--directory", str(study), "--input", str(supplied)]) == 1
    output = capsys.readouterr()
    assert "private-account-identity" not in output.out + output.err
    assert "private-token-value" not in output.out + output.err
    assert not list((study / "records").iterdir())


def test_busy_study_has_a_bounded_lock_wait(tmp_path, monkeypatch):
    from filelock import FileLock

    study = tmp_path / "study"
    api().initialize_uat_study(study)
    monkeypatch.setattr(api(), "LOCK_TIMEOUT_SECONDS", 0.02, raising=False)
    with FileLock(str(study / ".lock"), timeout=0):
        with pytest.raises(ValueError, match="busy|locked"):
            record(study)
    assert not list((study / "records").iterdir())


@pytest.mark.parametrize("target", ["records", ".participant-key", "protocol.json", ".lock"])
def test_symlinked_study_storage_is_rejected_before_read_or_write(tmp_path, target):
    study = tmp_path / "study"
    api().initialize_uat_study(study)
    original = study / target
    external = tmp_path / f"outside-{target}"
    if target == ".lock":
        external.write_text("outside")
    else:
        original.rename(external)
    original.symlink_to(external, target_is_directory=target == "records")
    with pytest.raises(ValueError, match="symlink|storage"):
        record(study)
    with pytest.raises(ValueError, match="symlink|storage"):
        api().export_uat_study(study, tmp_path / "export")
    assert not (tmp_path / "export").exists()
