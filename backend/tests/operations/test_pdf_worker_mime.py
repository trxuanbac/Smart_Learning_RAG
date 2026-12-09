"""Real Nginx headers for JavaScript module workers, with no published ports."""
from pathlib import Path
import re
import subprocess
import time
from uuid import uuid4

import pytest

from tests.operations.test_production_compose import docker_ready, local_image

ROOT = Path(__file__).resolve().parents[3]


@pytest.mark.parametrize("configuration", ["frontend/nginx.conf", "deploy/nginx.production.conf"])
def test_pdf_module_worker_has_javascript_mime_and_missing_asset_is_404(tmp_path, configuration):
    docker_ready()
    image = local_image(["smart-learning-rag-production-check-frontend:latest"])
    assets = tmp_path / "assets"
    assets.mkdir()
    (assets / "fixture-worker.mjs").write_text("postMessage('synthetic worker only');")
    (tmp_path / "index.html").write_text("<html>synthetic SPA fixture</html>")
    name = "smart-learning-rag-worker-mime-" + uuid4().hex[:12]
    try:
        run = subprocess.run([
            "docker", "run", "-d", "--name", name, "--network", "none", "--add-host", "backend:127.0.0.1",
            "--mount", f"type=bind,src={tmp_path},dst=/usr/share/nginx/html,readonly",
            "--mount", f"type=bind,src={ROOT / configuration},dst=/etc/nginx/conf.d/default.conf,readonly",
            image,
        ], capture_output=True, text=True, timeout=20)
        assert run.returncode == 0, run.stderr
        for _ in range(30):
            result = subprocess.run(["docker", "exec", name, "wget", "-S", "-O", "/dev/null", "http://127.0.0.1:8080/assets/fixture-worker.mjs"], capture_output=True, text=True, timeout=5)
            if result.returncode == 0:
                break
            time.sleep(0.1)
        assert result.returncode == 0, result.stderr
        assert re.search(r"Content-Type:\s*(?:application|text)/javascript", result.stderr, re.I), result.stderr
        missing = subprocess.run(["docker", "exec", name, "wget", "-S", "-O", "/dev/null", "http://127.0.0.1:8080/assets/missing-worker.mjs"], capture_output=True, text=True, timeout=5)
        assert missing.returncode != 0 and "404" in missing.stderr
        ports = subprocess.run(["docker", "port", name], capture_output=True, text=True, timeout=5)
        assert ports.stdout.strip() == ""
    finally:
        subprocess.run(["docker", "rm", "-f", name], capture_output=True, timeout=10)
