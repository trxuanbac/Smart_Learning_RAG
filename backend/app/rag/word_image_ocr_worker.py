"""Isolated image-to-text OCR through MuPDF's native OCR device, without PDF.

This file also runs as a standalone isolated Python child process. Keep imports
independent of application configuration so the child does not inherit secrets
or need to load the web application. Only one embedded raster is read at a time.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import pymupdf

MAX_IMAGE_BYTES = 20 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
MAX_TEXT_CHARACTERS = 2_000_000


def extract_image_text(image_bytes: bytes, *, languages: str, tessdata: Path, dpi: int) -> str:
    """OCR a bounded raster directly into structured text, preserving Unicode.

    The image decoder first reads its header, allowing pixel limits to be checked
    before rasterization. The MuPDF OCR device forwards recognized glyphs to a
    structured-text device. No document, PDF page, PDF bytes or temporary image
    is created. The parent process enforces the total wall-clock deadline.
    """
    if not image_bytes or len(image_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("Word image byte limit exceeded or image is empty")
    mupdf = pymupdf.mupdf
    image = mupdf.FzImage(pymupdf.JM_BufferFromBytes(image_bytes))
    width, height = image.w(), image.h()
    if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
        raise ValueError("Word image pixel limit exceeded")

    # The raster's original dimensions determine the render budget. DPI changes
    # the OCR resolution metadata, never upsamples an already large bitmap.
    mediabox = mupdf.FzRect(0, 0, width * 72 / dpi, height * 72 / dpi)
    transform = mupdf.fz_scale(dpi / 72, dpi / 72)
    text_page = mupdf.FzStextPage(mupdf.FzRect(0, 0, width, height))
    text_device = mupdf.fz_new_stext_device(text_page, mupdf.FzStextOptions())
    ocr_device = mupdf.fz_new_ocr_device(
        text_device, transform, mediabox, 0, languages, str(tessdata), None, None,
    )
    mupdf.fz_fill_image(
        ocr_device, image, mupdf.FzMatrix(width, 0, 0, height, 0, 0),
        1, mupdf.FzColorParams(),
    )
    mupdf.fz_close_device(ocr_device)
    mupdf.fz_close_device(text_device)
    text = pymupdf.TextPage(text_page).extractText()
    if len(text) > MAX_TEXT_CHARACTERS:
        raise ValueError("Word image OCR text limit exceeded")
    return text.strip()


def _main() -> int:
    """Keep child diagnostics generic and emit only bounded UTF-8 OCR text."""
    if len(sys.argv) != 4:
        return 2
    try:
        image = sys.stdin.buffer.read(MAX_IMAGE_BYTES + 1)
        text = extract_image_text(
            image, languages=sys.argv[1], tessdata=Path(sys.argv[2]), dpi=int(sys.argv[3]),
        )
        sys.stdout.buffer.write(json.dumps({"text": text}, ensure_ascii=False).encode("utf-8"))
        return 0
    except Exception:
        # Do not return image content, environment, local paths or native logs.
        sys.stderr.write("Embedded Word image OCR failed\n")
        return 1


if __name__ == "__main__":
    raise SystemExit(_main())
