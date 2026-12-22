"""Exercise the production transport against a local socket, with synthetic files."""
import socket
import socketserver
import struct
import threading

import pytest

from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableError
from app.operations.office_worker import OfficeJob
from app.services.document_converter import WordDocumentConverter
from app.services.word_preview_renderer import WordPreviewRenderer
from tests.business.test_word_preview_renderer import _long_docx


def test_worker_absence_never_falls_back_to_local_office(tmp_path, monkeypatch):
    monkeypatch.setenv("OFFICE_WORKER_SOCKET", str(tmp_path / "absent"))
    source = tmp_path / "test.doc"
    source.write_bytes(bytes.fromhex("d0cf11e0a1b11ae1"))
    with pytest.raises(ServiceUnavailableError, match="chưa sẵn sàng"):
        WordDocumentConverter().extract_text(source)


def test_preview_through_private_socket(tmp_path, monkeypatch):
    if WordDocumentConverter().resolve_binary() is None:
        pytest.skip("LibreOffice unavailable")
    from app.services import office_ipc

    settings = Settings(_env_file=None, app_env="test", word_preview_dpi=96)
    source = tmp_path / "demo.docx"
    _long_docx(source)
    output = tmp_path / "output"
    output.mkdir()
    # macOS socket paths are short. Only the client runs with the socket setting.
    monkeypatch.chdir(tmp_path)
    with socketserver.UnixStreamServer("worker.sock", OfficeJob) as server:
        server.settings = settings
        server.timeout = 5
        worker = threading.Thread(target=server.handle_request, daemon=True)
        monkeypatch.setattr(office_ipc, "worker_socket", lambda: None if threading.current_thread() == worker else "worker.sock")
        worker.start()
        pages = WordPreviewRenderer(settings).render(source, output)
        worker.join(timeout=5)
        assert len(pages) >= 3
        assert len(list(output.glob("*.png"))) == len(pages)


def test_production_requires_worker_even_without_explicit_address(monkeypatch):
    from app.services import office_ipc

    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("OFFICE_WORKER_SOCKET", raising=False)
    assert office_ipc.worker_socket() == office_ipc.SOCKET


def test_oversized_frame_is_refused_before_body_is_read():
    from app.services.office_ipc import Channel

    sender, receiver = socket.socketpair()
    with sender, receiver:
        sender.sendall(struct.pack(">I", 513))
        with pytest.raises(ValueError, match="limit"):
            Channel(receiver, 1).receive(512)


def test_incomplete_preview_removes_staged_pages(tmp_path, monkeypatch):
    from app.services import office_ipc

    source = tmp_path / "sample.docx"
    _long_docx(source)
    output = tmp_path / "pages"
    output.mkdir()
    monkeypatch.setenv("OFFICE_WORKER_SOCKET", "worker.sock")

    def interrupted(address, path, directory, settings):
        (directory / "page-0001.png").write_bytes(b"fixture")
        raise ServiceUnavailableError("interrupted")

    monkeypatch.setattr(office_ipc, "preview", interrupted)
    with pytest.raises(ServiceUnavailableError, match="interrupted"):
        WordPreviewRenderer(Settings(_env_file=None)).render(source, output)
    assert not list(output.iterdir())
