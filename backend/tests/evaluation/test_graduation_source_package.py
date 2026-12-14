"""Source packages expose reproducible code and labels, never private runtime."""

from pathlib import Path
import hashlib
import json
import subprocess
import sys
from zipfile import ZipFile

import pytest


REPOSITORY = Path(__file__).resolve().parents[3]


def _packager():
    implementation = REPOSITORY / "backend/scripts/package_graduation_source.py"
    assert implementation.is_file(), "Graduation source packager is missing"
    from scripts.package_graduation_source import package_graduation_source

    return package_graduation_source


def _write(root: Path, relative: str, content: str = "temporary fixture") -> None:
    path = root / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


@pytest.fixture
def project(tmp_path: Path) -> Path:
    root = tmp_path / "project"
    _write(root, "README.md", "# Hướng dẫn chạy lại")
    _write(root, "backend/app/main.py", "application_name = 'smart-learning-rag'\n")
    _write(root, "frontend/src/main.tsx", "export const appName = 'smart-learning-rag'\n")
    _write(root, "frontend/package-lock.json", '{"name":"smart-learning-rag"}')
    _write(root, "backend/.env.example", "GEMINI_API_KEY=\nJWT_SECRET_KEY=\nDEV_SEED_PASSWORD=\n")
    _write(root, ".env.docker.example", "POSTGRES_PASSWORD=\nOPENAI_API_KEY=\n")
    _write(root, "docs/research/table.csv", "configuration,count\nbaseline,2\n")
    _write(root, "docs/research/provenance.json", '{"run_id":"fixture-only"}')
    _write(root, "docs/report_assets/architecture.mmd", "flowchart LR\nA-->B")
    _write(root, "docs/thesis/manuscript.md", "# Bản thảo có dấu tiếng Việt")
    _write(root, "backend/data/research/evaluation/questions.csv",
           "question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes\n")
    _write(root, "backend/data/research/evaluation/questions_holdout.csv", "question_id,question\n")
    _write(root, "backend/data/research/evaluation/experiments.yaml", "experiments: []\n")
    _write(root, "backend/data/research/evaluation/holdout_source_review.json", '{"reviewer":"assistant"}')
    return root


def test_packages_real_sources_and_labels_with_verifiable_manifest(project: Path) -> None:
    archive_path = _packager()(project_root=project)
    assert archive_path == project / "docs/submission/smart-learning-rag-source.zip"
    with ZipFile(archive_path) as archive:
        assert archive.testzip() is None
        names = set(archive.namelist())
        for relative in ["README.md", "backend/app/main.py", "frontend/src/main.tsx", "frontend/package-lock.json",
                         "backend/.env.example", ".env.docker.example", "docs/thesis/manuscript.md",
                         "backend/data/research/evaluation/questions.csv", "backend/data/research/evaluation/questions_holdout.csv",
                         "backend/data/research/evaluation/experiments.yaml", "backend/data/research/evaluation/holdout_source_review.json",
                         "docs/research/table.csv", "docs/research/provenance.json", "docs/report_assets/architecture.mmd"]:
            assert "smart-learning-rag/" + relative in names
        assert all(name.startswith("smart-learning-rag/") and ".." not in Path(name).parts for name in names)
        manifest = json.loads(archive.read("smart-learning-rag/SOURCE_MANIFEST.json"))
        assert "SOURCE_MANIFEST.json" not in manifest["files"]
        for relative, information in manifest["files"].items():
            content = archive.read("smart-learning-rag/" + relative)
            assert information["sha256"] == hashlib.sha256(content).hexdigest()
        assert archive.read("smart-learning-rag/backend/.env.example") == b"GEMINI_API_KEY=\nJWT_SECRET_KEY=\nDEV_SEED_PASSWORD=\n"
    outer = json.loads((archive_path.parent / "source_manifest.json").read_text(encoding="utf-8"))
    assert outer["archive"]["sha256"] == hashlib.sha256(archive_path.read_bytes()).hexdigest()
    assert outer["file_count"] == len(manifest["files"])


def test_preserves_line_ending_policy_and_ci_dependency_locks(project: Path) -> None:
    _write(project, ".gitattributes", "*.lock text eol=lf\n")
    _write(project, ".github/workflows/ci.yml", "name: offline-checks\non: push\n")
    _write(project, "backend/requirements-locks/linux-amd64.lock", "fixture==1 --hash=sha256:" + "0" * 64)
    with ZipFile(_packager()(project_root=project)) as archive:
        assert archive.read("smart-learning-rag/.gitattributes") == b"*.lock text eol=lf\n"
        assert "smart-learning-rag/.github/workflows/ci.yml" in archive.namelist()
        assert "smart-learning-rag/backend/requirements-locks/linux-amd64.lock" in archive.namelist()


def test_excludes_secrets_uploads_dependencies_caches_and_generated_archives(project: Path) -> None:
    private_paths = [
        ".env", "backend/.env", "frontend/.env.local", "backend/.env.backup", ".env.docker",
        "backend/data/uploads/course.pdf", "backend/data/uploads/innocent.csv",
        "backend/data/research/runtime/run.json", "backend/data/research/results/private.csv",
        "backend/data/research/evaluation/not-approved.csv", "backend/data/chroma/index.bin",
        "backend/.venv/lib/site.py", "backend/.venv.old/lib/site.py", "backend/.runtime/python/bin/python3.12", "frontend/node_modules/library/index.js", "frontend/dist/index.html",
        "frontend/test-results/state.json", "frontend/playwright-report/index.html", "backend/.pytest_cache/state",
        "backend/app/__pycache__/main.pyc", ".git/config", "docs/submission/thesis.docx",
        "docs/submission/defense.pptx", "docs/submission/thesis.pdf", "docs/submission/previous-source.zip",
        "docs/submission/source_manifest.json", "docs/submission/document_manifest.json",
        "backend/credentials.json", "backend/service_account.json", "backend/private.pem",
    ]
    for relative in private_paths:
        _write(project, relative, "EXCLUDED_SECRET_FIXTURE")
    # A second run must not recurse into its own earlier ZIP or manifests.
    first = _packager()(project_root=project)
    _packager()(project_root=project)
    with ZipFile(first) as archive:
        names = set(archive.namelist())
        assert all("smart-learning-rag/" + relative not in names for relative in private_paths)
        assert not any(name.endswith(".zip") for name in names)
        assert all(b"EXCLUDED_SECRET_FIXTURE" not in archive.read(name) for name in names)


def test_deployment_bundle_is_portable_without_private_runtime_material(project: Path) -> None:
    public = {
        "docker-compose.production.yml": "services: {}\n",
        ".env.production.example": "APP_ENV=production\nGEMINI_API_KEY=\nPOSTGRES_PASSWORD=\nJWT_SECRET_KEY=\n",
        "deploy/Caddyfile": "{$PUBLIC_DOMAIN} {\nreverse_proxy frontend:8080\n}\n",
        "deploy/nginx.production.conf": "server { listen 8080; }\n",
    }
    private = [".env.production", "deploy/.env.private", "backups/production.tar.gz"]
    for name, content in public.items():
        _write(project, name, content)
    for name in private:
        _write(project, name, "PRIVATE_DEPLOYMENT_FIXTURE")
    with ZipFile(_packager()(project_root=project)) as archive:
        for name, content in public.items():
            assert archive.read("smart-learning-rag/" + name) == content.encode()
        assert all("smart-learning-rag/" + name not in archive.namelist() for name in private)


def test_production_template_with_a_real_value_is_refused(project: Path) -> None:
    _write(project, ".env.production.example", "GEMINI_API_KEY=synthetic-not-empty\n")
    with pytest.raises(ValueError, match="must keep GEMINI_API_KEY empty"):
        _packager()(project_root=project)


def test_rejects_an_escaping_symlink_before_creating_archive(project: Path, tmp_path: Path) -> None:
    external = tmp_path / "outside.txt"
    external.write_text("private fixture", encoding="utf-8")
    (project / "backend/app/escape.py").symlink_to(external)
    with pytest.raises(ValueError, match="[Ss]ymlink|outside|within"):
        _packager()(project_root=project)
    assert not (project / "docs/submission/smart-learning-rag-source.zip").exists()


@pytest.mark.parametrize("target", ["backend/.env", "backend/data/research/runtime/private.json", "README.md"])
def test_rejects_selected_file_symlinks_even_when_target_is_inside_project(project: Path, target: str) -> None:
    _write(project, target, "PRIVATE_SYMLINK_FIXTURE")
    (project / "backend/app/alias.py").symlink_to(project / target)
    with pytest.raises(ValueError, match="[Ss]ymlink"):
        _packager()(project_root=project)
    assert not (project / "docs/submission/smart-learning-rag-source.zip").exists()


def test_rejects_output_outside_project(project: Path, tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="outside|within"):
        _packager()(project_root=project, output=tmp_path / "outside.zip")
    assert not (tmp_path / "outside.zip").exists()


def test_nonempty_api_key_in_example_template_fails_without_exposing_value(project: Path) -> None:
    _write(project, "backend/.env.example", "GEMINI_API_KEY=EXAMPLE_MUST_BE_EMPTY\n")
    with pytest.raises(ValueError, match="[Tt]emplate|[Ee]mpty") as error:
        _packager()(project_root=project)
    assert "EXAMPLE_MUST_BE_EMPTY" not in str(error.value)
    assert not (project / "docs/submission/smart-learning-rag-source.zip").exists()


def test_high_confidence_api_key_in_included_source_fails_closed(project: Path) -> None:
    _write(project, "docs/research/accidental.txt", "credential=" + "AIza" + "a" * 35)
    with pytest.raises(ValueError, match="[Ss]ecret|[Cc]redential") as error:
        _packager()(project_root=project)
    assert "AIza" + "a" * 35 not in str(error.value)
    assert not (project / "docs/submission/smart-learning-rag-source.zip").exists()


def test_preserves_known_synthetic_provider_failure_fixture_byte_for_byte(project: Path) -> None:
    relative = "backend/tests/business/test_research_job_safety.py"
    content = (REPOSITORY / relative).read_bytes()
    destination = project / relative
    destination.parent.mkdir(parents=True)
    destination.write_bytes(content)
    output = _packager()(project_root=project)
    with ZipFile(output) as archive:
        assert archive.read("smart-learning-rag/" + relative) == content


def test_cli_creates_archive_with_same_default_interface(project: Path) -> None:
    script = REPOSITORY / "backend/scripts/package_graduation_source.py"
    assert script.is_file(), "Graduation source package CLI is missing"
    result = subprocess.run([sys.executable, str(script), "--project-root", str(project)], capture_output=True, text=True, check=False)
    assert result.returncode == 0, result.stderr
    assert (project / "docs/submission/smart-learning-rag-source.zip").is_file()
