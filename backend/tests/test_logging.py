"""Exercise console logging in a separate process to isolate global state."""

import subprocess
import sys


def test_logging_filters_levels_and_does_not_duplicate_output() -> None:
    result = subprocess.run(
        [sys.executable, "-c", """
import logging
from app.core.logging import configure_logging
configure_logging("WARNING")
configure_logging("WARNING")
logger = logging.getLogger("app.rag.service")
logger.info("hidden-info")
logger.warning("visible-warning")
"""],
        check=True,
        capture_output=True,
        text=True,
    )
    assert "hidden-info" not in result.stderr
    assert result.stderr.count("visible-warning") == 1
    assert "WARNING" in result.stderr
    assert "app.rag.service" in result.stderr
