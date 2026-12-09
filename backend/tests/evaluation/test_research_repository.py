"""Filesystem research state must survive restarts and reject unsafe access."""

from uuid import uuid4

import pytest

from app.core.exceptions import ConflictError, DomainError, NotFoundError
from app.repositories.research_repository import ResearchRepository


def test_dataset_revisions_prevent_lost_edits(tmp_path):
    repository = ResearchRepository(tmp_path)
    identifier = str(uuid4())
    repository.create_dataset({"id": identifier, "name": "Pilot", "revision": 0})
    assert repository.get_dataset(identifier)["name"] == "Pilot"
    updated = repository.update_dataset(
        {"id": identifier, "name": "Reviewed", "revision": 0}, expected_revision=0
    )
    assert updated["revision"] == 1
    with pytest.raises(ConflictError):
        repository.update_dataset(
            {"id": identifier, "name": "Stale edit", "revision": 0}, expected_revision=0
        )
    assert ResearchRepository(tmp_path).get_dataset(identifier)["name"] == "Reviewed"


def test_run_status_is_persisted_and_missing_runs_are_explicit(tmp_path):
    repository = ResearchRepository(tmp_path)
    identifier = str(uuid4())
    repository.save_run({"id": identifier, "status": "PENDING"})
    assert ResearchRepository(tmp_path).get_run(identifier)["status"] == "PENDING"
    repository.save_run({"id": identifier, "status": "FAILED"})
    assert repository.list_runs()[0]["status"] == "FAILED"
    with pytest.raises(NotFoundError):
        repository.get_run(str(uuid4()))


@pytest.mark.parametrize("identifier", ["../uploads", "../../.env", "/tmp", "not-a-uuid"])
def test_research_paths_reject_non_uuid_input(tmp_path, identifier):
    repository = ResearchRepository(tmp_path)
    with pytest.raises(DomainError):
        repository.run_path(identifier)


def test_artifacts_are_allowlisted_not_arbitrary_files(tmp_path):
    repository = ResearchRepository(tmp_path)
    identifier = str(uuid4())
    repository.save_run({"id": identifier, "status": "COMPLETED"})
    directory = repository.run_path(identifier)
    (directory / "results").mkdir()
    allowed = directory / "results/retrieval_experiments.csv"
    allowed.write_text("experiment_id\n", encoding="utf-8")
    assert repository.artifact_path(identifier, allowed.name) == allowed
    for unsafe in ("run.json", "../../.env", ".env", "generation_audit.json"):
        with pytest.raises((NotFoundError, DomainError)):
            repository.artifact_path(identifier, unsafe)


@pytest.mark.parametrize("kind", ["dataset", "run", "result"])
def test_json_reads_do_not_follow_symlinks_outside_research_storage(tmp_path, kind):
    root = tmp_path / "research"
    repository = ResearchRepository(root)
    identifier = str(uuid4())
    outside = tmp_path / "outside.json"
    outside.write_text('{"private_marker": true}', encoding="utf-8")
    if kind == "dataset":
        path = repository.dataset_path(identifier) / "dataset.json"
        read = repository.get_dataset
    else:
        path = repository.run_path(identifier) / ("run.json" if kind == "run" else "result.json")
        read = repository.get_run if kind == "run" else repository.read_results
    path.parent.mkdir(parents=True)
    path.symlink_to(outside)
    with pytest.raises(DomainError):
        read(identifier)
