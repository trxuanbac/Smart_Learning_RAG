"""Select only supported interpreter/platform locks before executing pip."""

import pytest

from scripts.install_locked_dependencies import environment_target


@pytest.mark.parametrize("machine,target", [("x86_64", "linux-amd64.lock"), ("aarch64", "linux-arm64.lock")])
def test_linux_python312_selects_the_correct_cpu_lock(machine: str, target: str) -> None:
    assert environment_target("Linux", machine, (3, 12)) == target


@pytest.mark.parametrize("system,machine,version", [
    ("Darwin", "arm64", (3, 12)), ("Windows", "AMD64", (3, 12)),
    ("Linux", "x86_64", (3, 13)), ("Linux", "armv7l", (3, 12)),
])
def test_unsupported_environments_fail_before_install(system: str, machine: str, version: tuple[int, int]) -> None:
    with pytest.raises(ValueError, match="Python 3.12|Linux"):
        environment_target(system, machine, version)
