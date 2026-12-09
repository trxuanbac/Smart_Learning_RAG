"""Bounded, read-only checks shared by document downloads and indexing."""

from hashlib import sha256
import logging
from pathlib import Path

from app.core.exceptions import ConflictError, NotFoundError

logger = logging.getLogger(__name__)


def verify_original_integrity(
    path: Path, expected_size: int, expected_sha256: str | None,
) -> str:
    """Verify known upload evidence and return the current digest in memory.

    A missing legacy checksum permits only a size check against upload metadata;
    the returned digest can detect changes during a single processing attempt.
    This function never writes files, records a checksum or proves an unknown
    historical upload digest. Reads use fixed-size blocks and stop on growth.
    """
    try:
        if not path.is_file():
            raise NotFoundError("Document file is unavailable")
        unchanged = path.stat().st_size == expected_size
        digest = sha256()
        read_bytes = 0
        if unchanged:
            with path.open("rb") as stream:
                while block := stream.read(64 * 1024):
                    read_bytes += len(block)
                    if read_bytes > expected_size:
                        break
                    digest.update(block)
            unchanged = read_bytes == expected_size and (
                expected_sha256 is None or digest.hexdigest() == expected_sha256
            )
    except OSError:
        raise NotFoundError("Document file is unavailable") from None
    if not unchanged:
        logger.warning("An original document failed its stored integrity check")
        raise ConflictError(
            "Tệp gốc đã thay đổi so với bản đã lưu. Không thể xem hoặc tải xuống tệp này."
        )
    return digest.hexdigest()
