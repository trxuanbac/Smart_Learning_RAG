"""CLI smoke checks use subprocesses and never connect to a database."""

from pathlib import Path
import subprocess
import sys

import pytest

from app.operations import offline_recovery as recovery

BACKEND = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize("script", ["backup_data.py", "restore_data.py"])
def test_cli_requires_explicit_services_stopped_before_any_operation(script):
    result = subprocess.run(
        [sys.executable, str(BACKEND / "scripts" / script)], capture_output=True, text=True
    )
    assert result.returncode == 2
    assert "--services-stopped" in result.stderr
    assert "Traceback" not in result.stderr


def test_cli_help_documents_isolated_restore_destination():
    result = subprocess.run(
        [sys.executable, str(BACKEND / "scripts/restore_data.py"), "--help"],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0
    assert "--target-directory" in result.stdout and "--database-url-file" in result.stdout


def test_database_url_file_must_be_private_regular_and_bounded(tmp_path):
    private = tmp_path / "database-url"
    private.write_text("postgresql://user:synthetic-secret@localhost/isolated_restore\n")
    private.chmod(0o600)
    assert (
        recovery.read_database_url_file(private)
        == "postgresql://user:synthetic-secret@localhost/isolated_restore"
    )
    private.chmod(0o644)
    with pytest.raises(recovery.RecoveryError, match="private|0600"):
        recovery.read_database_url_file(private)
    private.chmod(0o600)
    linked = tmp_path / "linked"
    linked.symlink_to(private)
    with pytest.raises(recovery.RecoveryError):
        recovery.read_database_url_file(linked)
