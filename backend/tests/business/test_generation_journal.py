"""Failed generation observations survive rollback without private business data."""

import json

from app.rag.llms.telemetry import GenerationTelemetry, ProviderRequest, bind_telemetry


def test_journal_is_bounded_private_and_rejects_content(tmp_path):
    from app.services.generation_journal import GenerationJournal

    journal = GenerationJournal(tmp_path, limit=2)
    for _ in range(3):
        collector = GenerationTelemetry()
        with bind_telemetry(collector), ProviderRequest("gemini", "model") as request:
            request.fail("TIMEOUT")
        journal.append(collector.snapshot())
    rows = journal.read()
    assert len(rows) == 2
    assert rows[0]["requests"][0]["error_type"] == "TIMEOUT"
    assert journal.path.stat().st_mode & 0o777 == 0o600
    assert journal.path.parent.stat().st_mode & 0o777 == 0o700
    journal.append({"content": "PRIVATE", "requests": []})
    assert "PRIVATE" not in journal.path.read_text()
    assert json.loads(journal.path.read_text())["dropped_records"] == 1


def test_journal_never_follows_symlink(tmp_path):
    from app.services.generation_journal import GenerationJournal

    target = tmp_path / "outside"
    target.write_text("protected")
    root = tmp_path / "runtime"
    root.mkdir()
    (root / "_operations").symlink_to(tmp_path, target_is_directory=True)
    journal = GenerationJournal(root)
    journal.append({"requests": [{"provider": "gemini"}]})
    assert journal.read() == []
    assert target.read_text() == "protected"


def test_corrupt_and_oversized_journal_report_unavailable_without_overwriting(
    tmp_path, monkeypatch
):
    import app.services.generation_journal as module

    journal = module.GenerationJournal(tmp_path)
    journal.path.parent.mkdir()
    journal.path.write_text("INVALID JSON")
    assert journal.retention()["status"] == "CORRUPT"
    assert journal.retention()["available"] is False
    assert journal.retention()["dropped_records"] is None
    collector = GenerationTelemetry()
    with bind_telemetry(collector), ProviderRequest("gemini", "model") as request:
        request.fail("TIMEOUT")
    journal.append(collector.snapshot())
    assert journal.path.read_text() == "INVALID JSON"
    monkeypatch.setattr(module, "MAX_BYTES", 5)
    assert journal.retention()["status"] == "OVERSIZED"


def test_clean_requests_rejects_unhashable_untrusted_fields():
    from app.services.generation_journal import clean_requests

    assert clean_requests([{"provider": [], "status": "SUCCESS"}]) == []


def test_journal_module_has_no_platform_specific_import():
    import ast
    import inspect
    import app.services.generation_journal as module

    imports = [
        node
        for node in ast.walk(ast.parse(inspect.getsource(module)))
        if isinstance(node, (ast.Import, ast.ImportFrom))
    ]
    assert not any(
        (isinstance(node, ast.Import) and any(alias.name == "fcntl" for alias in node.names))
        or (isinstance(node, ast.ImportFrom) and node.module == "fcntl")
        for node in imports
    )


def test_journal_preserves_truncated_generation_coverage(tmp_path, monkeypatch):
    import app.rag.llms.telemetry as module
    from app.services.generation_journal import GenerationJournal

    monkeypatch.setattr(module, "MAX_REQUESTS", 1)
    collector = GenerationTelemetry()
    for _ in range(2):
        with bind_telemetry(collector), ProviderRequest("gemini", "model"):
            pass
    journal = GenerationJournal(tmp_path)
    journal.append(collector.snapshot())
    assert journal.read()[0]["dropped_requests"] == 1


def test_structurally_corrupt_journal_does_not_silently_report_zero_failures(tmp_path):
    from app.services.generation_journal import GenerationJournal

    journal = GenerationJournal(tmp_path)
    journal.path.parent.mkdir()
    journal.path.write_text(
        json.dumps(
            {
                "version": 1,
                "records": [
                    {"version": 1, "requests": [{"provider": "gemini", "status": "SUCCESS"}]}
                ],
            }
        )
    )
    assert journal.retention()["status"] == "CORRUPT"
    assert journal.retention()["retained_records"] is None
