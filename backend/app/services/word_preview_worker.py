"""Trusted LibreOffice entrypoint, copied into a disposable user script profile.

This module runs inside LibreOffice's Python provider, not the API interpreter.
It never imports application settings or credentials. The uploaded document's
macros remain disabled even though this application-owned entrypoint can run.
"""

from __future__ import annotations

import json
from pathlib import Path
import struct
from typing import Any

import uno

def _property(name: str, value: object) -> Any:
    """Build an explicitly named UNO PropertyValue at the office boundary."""
    prop = uno.createUnoStruct("com.sun.star.beans.PropertyValue")
    prop.Name = name
    prop.Value = value
    return prop


def run(*_arguments: object) -> None:
    """Paginate one read-only Word copy and export distinct current-page PNGs."""
    # The script provider sets __file__ to a file URL, unlike normal Python.
    filename = uno.fileUrlToSystemPath(__file__) if __file__.startswith("file:") else __file__
    script_dir = Path(filename).resolve().parent
    config = json.loads((script_dir / "job.json").read_text(encoding="utf-8"))
    result_path = Path(config["result_path"])
    output = Path(config["output_directory"])
    # LibreOffice injects the context into this module's namespace at invocation.
    desktop = globals()["XSCRIPTCONTEXT"].getDesktop()
    doc = None
    result: dict[str, object] = {"completed": False}
    try:
        doc = desktop.loadComponentFromURL(
            Path(config["source_path"]).as_uri(), "_blank", 0,
            (
                _property("Hidden", True),
                _property("ReadOnly", True),
                _property("MacroExecutionMode", uno.getConstantByName(
                    "com.sun.star.document.MacroExecMode.NEVER_EXECUTE",
                )),
                _property("UpdateDocMode", uno.getConstantByName(
                    "com.sun.star.document.UpdateDocMode.NO_UPDATE",
                )),
                _property("UpdateFromTemplate", False),
            ),
        )
        if doc is None:
            raise RuntimeError("LOAD_FAILED")
        controller = doc.getCurrentController()
        cursor = controller.getViewCursor()
        cursor.jumpToLastPage()  # Force full layout; cached Pages metadata is not used.
        count = int(cursor.getPage())
        if count < 1 or count > int(config["max_pages"]):
            raise RuntimeError("PAGE_LIMIT")
        styles = doc.getStyleFamilies().getByName("PageStyles")
        pages: list[dict[str, object]] = []
        total_bytes = 0
        for number in range(1, count + 1):
            if not cursor.jumpToPage(number) or int(cursor.getPage()) != number:
                raise RuntimeError("PAGE_NAVIGATION_FAILED")
            style = styles.getByName(cursor.PageStyleName)
            width = float(style.Width) * 96 / 2540
            height = float(style.Height) * 96 / 2540
            if not 0 < width <= 20000 or not 0 < height <= 20000:
                raise RuntimeError("PAGE_SIZE_LIMIT")
            scale = min(float(config["dpi"]) / 96, 4096 / width, 6144 / height)
            pixel_width = max(1, round(width * scale))
            pixel_height = max(1, round(height * scale))
            target = output / f"page-{number:04d}.png"
            filter_data = uno.Any("[]com.sun.star.beans.PropertyValue", (
                _property("PixelWidth", pixel_width),
                _property("PixelHeight", pixel_height),
            ))
            # Writer exports the current view page; its CLI PageNumber option
            # does not select a Writer page. Never loop that CLI option instead.
            doc.storeToURL(target.as_uri(), (
                _property("FilterName", "writer_png_Export"),
                _property("Overwrite", False),
                _property("FilterData", filter_data),
            ))
            with target.open("rb") as stream:
                header = stream.read(24)
            if len(header) != 24 or header[:8] != b"\x89PNG\r\n\x1a\n":
                raise RuntimeError("INVALID_PAGE_IMAGE")
            actual_width, actual_height = struct.unpack(">II", header[16:24])
            if not 0 < actual_width <= 8192 or not 0 < actual_height <= 12288:
                raise RuntimeError("RASTER_SIZE_LIMIT")
            total_bytes += target.stat().st_size
            if total_bytes > int(config["max_output_bytes"]):
                raise RuntimeError("OUTPUT_SIZE_LIMIT")
            pages.append({
                "page_number": number, "width": width, "height": height,
                "pixel_width": actual_width, "pixel_height": actual_height,
            })
        result = {"completed": True, "pages": pages}
    except Exception as exc:
        # Do not emit source text, file URLs or office diagnostics to API/logs.
        allowed = {"LOAD_FAILED", "PAGE_LIMIT", "PAGE_NAVIGATION_FAILED",
                   "PAGE_SIZE_LIMIT", "INVALID_PAGE_IMAGE", "RASTER_SIZE_LIMIT", "OUTPUT_SIZE_LIMIT"}
        code = str(exc) if type(exc) is RuntimeError and str(exc) in allowed else "RENDER_FAILED"
        result = {"completed": False, "error": code}
    finally:
        result_path.write_text(json.dumps(result), encoding="utf-8")
        try:
            if doc is not None:
                doc.close(True)
        finally:
            desktop.terminate()


g_exportedScripts = (run,)
