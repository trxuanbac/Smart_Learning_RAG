"""Single-job Office worker for the private, networkless production container."""
import json
import os
from pathlib import Path
import socketserver
import tempfile

from app.core.config import Settings
from app.core.exceptions import DomainError, ServiceUnavailableError
from app.services.document_converter import WordDocumentConverter
from app.services.office_ipc import Channel, SOCKET, worker_socket
from app.services.word_preview_renderer import WordPreviewRenderer


class OfficeJob(socketserver.BaseRequestHandler):
    def handle(self):
        settings = self.server.settings
        wire = Channel(self.request, settings.word_conversion_timeout_seconds + 5)
        try:
            with tempfile.TemporaryDirectory() as directory:
                work = Path(directory)
                operation = wire.receive(8)
                if operation not in {b"text", b"doc", b"docx"}:
                    raise ValueError
                source = work / ("source.docx" if operation == b"docx" else "source.doc")
                source.write_bytes(wire.receive(200 * 1024**2))
                if operation == b"text":
                    converter = WordDocumentConverter(
                        settings.libreoffice_binary, settings.word_conversion_timeout_seconds,
                    )
                    text = converter.extract_text(source)
                    wire.send(b"ok")
                    wire.send(text.encode("utf-8"))
                else:
                    output = work / "pages"
                    output.mkdir()
                    pages = WordPreviewRenderer(settings).render(source, output)
                    wire.send(b"ok")
                    wire.send(json.dumps([p.model_dump() for p in pages]).encode())
                    for page in pages:
                        wire.send((output / f"page-{page.page_number:04d}.png").read_bytes())
        except ServiceUnavailableError:
            wire.send(b"unavailable")
        except (ValueError, DomainError):
            wire.send(b"invalid")


def serve():
    if worker_socket():
        raise RuntimeError("The Office worker must not act as its own client")
    settings = Settings(_env_file=None)
    if WordDocumentConverter(settings.libreoffice_binary).resolve_binary() is None:
        raise RuntimeError("LibreOffice is missing from the worker image")
    os.umask(0o077)
    path = Path(SOCKET)
    if path.is_socket():
        path.unlink()
    with socketserver.UnixStreamServer(SOCKET, OfficeJob) as server:
        server.settings = settings
        server.serve_forever()


if __name__ == "__main__":
    serve()
