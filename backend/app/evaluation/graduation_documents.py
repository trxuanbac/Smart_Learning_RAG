"""Build real, offline graduation documents without importing the application.

Pandoc provides document conversion; only the Python standard library is needed
for validation, Word layout, ZIP inspection and artifact provenance.
"""

from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from typing import Any
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

from app.evaluation.defense_presentation import format_defense_presentation


REPOSITORY = Path(__file__).resolve().parents[3]
W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
CT = "http://schemas.openxmlformats.org/package/2006/content-types"
MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"
MARKDOWN_FORMAT = "markdown+pipe_tables+table_captions+link_attributes-raw_html-raw_tex"
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"}
ET.register_namespace("w", W)
ET.register_namespace("r", R)


def _within(root: Path, path: Path | str, label: str) -> Path:
    candidate = Path(path)
    resolved = (candidate if candidate.is_absolute() else root / candidate).resolve()
    if not resolved.is_relative_to(root):
        raise ValueError(f"{label} must stay within the project: {path}")
    return resolved


def _source(root: Path, path: Path | str, label: str) -> Path:
    resolved = _within(root, path, label)
    if not resolved.is_file():
        raise ValueError(f"{label} is missing: {path}")
    if not resolved.read_text(encoding="utf-8").strip():
        raise ValueError(f"{label} is empty: {path}")
    return resolved


def _run(command: list[str], root: Path, *, content: str | None = None) -> str:
    try:
        result = subprocess.run(
            command, cwd=root, input=content, capture_output=True,
            text=True, check=False, timeout=180,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise ValueError(f"Document tool could not run ({command[0]}): {exc}") from exc
    if result.returncode:
        detail = (result.stderr or result.stdout).strip()
        raise ValueError(f"Document tool failed ({Path(command[0]).name}): {detail}")
    # Conversion warnings about unavailable resources must never silently leave
    # missing figures in what is presented as a finished document.
    if "[WARNING]" in result.stderr:
        raise ValueError(f"Document conversion warning: {result.stderr.strip()}")
    return result.stdout


def _pandoc_executable(requested: Path | str | None, root: Path) -> tuple[str, str]:
    executable = str(requested) if requested is not None else shutil.which("pandoc")
    if executable is None and Path("/opt/anaconda3/bin/pandoc").is_file():
        executable = "/opt/anaconda3/bin/pandoc"
    if executable is None and (REPOSITORY / "backend/.runtime/pandoc").is_dir():
        bundled = next((REPOSITORY / "backend/.runtime/pandoc").rglob("bin/pandoc"), None)
        if bundled is not None and bundled.is_file():
            executable = str(bundled)
    if not executable:
        raise ValueError("Pandoc is required; install it or supply --pandoc /path/to/pandoc")
    if requested is not None and not Path(executable).is_absolute() and "/" in executable:
        executable = str(root / executable)
    if not shutil.which(executable):
        raise ValueError(f"Pandoc executable not found: {executable}")
    version = _run([executable, "--version"], root).splitlines()[0]
    return executable, version


def _document_ast(root: Path, source: Path, pandoc: str, assets: set[Path]) -> dict[str, Any]:
    ast = json.loads(_run(
        [pandoc, "--from", MARKDOWN_FORMAT, "--to", "json", str(source)], root,
    ))

    def inspect(value: Any) -> None:
        if isinstance(value, dict):
            if value.get("t") == "Image":
                target = value["c"][2]
                parsed = urlsplit(target[0])
                if parsed.scheme or parsed.netloc:
                    raise ValueError(f"Only local project images are allowed; remote image: {target[0]}")
                if parsed.query or parsed.fragment:
                    raise ValueError(f"Image paths cannot contain a query or fragment: {target[0]}")
                relative = Path(unquote(parsed.path))
                # Both source-relative and repository-relative paths are useful
                # in the authored manuscript. Never follow an escaping symlink.
                local = _within(root, source.parent / relative, "Image path")
                if not local.is_file():
                    local = _within(root, relative, "Image path")
                if not local.is_file():
                    raise ValueError(f"Image is missing: {target[0]} (in {source.relative_to(root)})")
                if local.suffix.lower() not in IMAGE_SUFFIXES:
                    raise ValueError(f"Unsupported local image format: {target[0]}")
                assets.add(local)
                target[0] = str(local)
            for child in value.values():
                inspect(child)
        elif isinstance(value, list):
            for child in value:
                inspect(child)

    inspect(ast)
    if not ast.get("blocks"):
        raise ValueError(f"Document has no content: {source.relative_to(root)}")
    return ast


def _element(parent: ET.Element, tag: str, **attributes: str) -> ET.Element:
    node = parent.find(f"{{{W}}}{tag}")
    if node is None:
        node = ET.Element(f"{{{W}}}{tag}")
        owner = parent.tag.rsplit("}", 1)[-1]
        # WordprocessingML requires property containers before their content.
        # Violating that order can make Word repair an otherwise valid ZIP.
        if (owner, tag) in {("r", "rPr"), ("p", "pPr"), ("tr", "trPr"), ("tc", "tcPr"), ("tbl", "tblPr")}:
            parent.insert(0, node)
        elif owner == "style" and tag == "pPr":
            rpr = parent.find(f"{{{W}}}rPr")
            parent.insert(list(parent).index(rpr), node) if rpr is not None else parent.append(node)
        else:
            parent.append(node)
    node.attrib.update({f"{{{W}}}{key}": value for key, value in attributes.items()})
    return node


def _xml_bytes(root: ET.Element) -> bytes:
    # ElementTree drops unused namespace declarations. Remove the optional
    # compatibility hint so it cannot refer to an undeclared prefix after edit.
    for node in root.iter():
        node.attrib.pop(f"{{{MC}}}Ignorable", None)
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def _format_docx(path: Path) -> None:
    with ZipFile(path) as archive:
        entries = {name: archive.read(name) for name in archive.namelist()}
    styles = ET.fromstring(entries["word/styles.xml"])
    defaults = _element(styles, "docDefaults")
    run = _element(_element(defaults, "rPrDefault"), "rPr")
    _element(run, "rFonts", ascii="Times New Roman", hAnsi="Times New Roman", eastAsia="Times New Roman", cs="Times New Roman")
    _element(run, "sz", val="26")
    _element(run, "szCs", val="26")
    _element(run, "lang", val="vi-VN")
    paragraph = _element(_element(defaults, "pPrDefault"), "pPr")
    _element(paragraph, "spacing", line="360", lineRule="auto", after="0")
    for style in styles.findall(f"{{{W}}}style"):
        identity = style.get(f"{{{W}}}styleId", "")
        if style.get(f"{{{W}}}type") == "paragraph":
            ppr = _element(style, "pPr")
            _element(ppr, "spacing", line="360", lineRule="auto")
            _element(ppr, "widowControl")
            if identity in {"Normal", "BodyText", "FirstParagraph"}:
                _element(ppr, "jc", val="both")
                _element(ppr, "ind", firstLine="567")
                _element(ppr, "spacing", before="0", after="0")
            if identity.startswith("Heading"):
                _element(ppr, "keepNext")
                _element(ppr, "ind", firstLine="0")
                _element(ppr, "spacing", before="240", after="120")
                if identity == "Heading1":
                    _element(ppr, "pageBreakBefore")
        rpr = _element(style, "rPr")
        _element(rpr, "rFonts", ascii="Times New Roman", hAnsi="Times New Roman", eastAsia="Times New Roman", cs="Times New Roman")
        if identity in {"Normal", "BodyText", "FirstParagraph", "Compact"}:
            _element(rpr, "sz", val="26")
        elif identity.startswith("Heading"):
            _element(rpr, "sz", val={"Heading1": "32", "Heading2": "28"}.get(identity, "26"))
            _element(rpr, "b")
        elif identity == "Title":
            _element(rpr, "sz", val="36")
    entries["word/styles.xml"] = _xml_bytes(styles)

    document = ET.fromstring(entries["word/document.xml"])
    for section in document.findall(f".//{{{W}}}sectPr"):
        _element(section, "pgSz", w="11906", h="16838")
        _element(section, "pgMar", top="1417", bottom="1417", left="1701", right="1134", header="708", footer="708", gutter="0")
        for old in section.findall(f"{{{W}}}footerReference"):
            section.remove(old)
        footer_reference = ET.Element(f"{{{W}}}footerReference", {f"{{{W}}}type": "default", f"{{{R}}}id": "rIdGraduationFooter"})
        section.insert(0, footer_reference)
    for table in document.findall(f".//{{{W}}}tbl"):
        for row_index, row in enumerate(table.findall(f"{{{W}}}tr")):
            trpr = _element(row, "trPr")
            _element(trpr, "cantSplit")
            if row_index == 0:
                _element(trpr, "tblHeader")
        for p in table.findall(f".//{{{W}}}p"):
            ppr = _element(p, "pPr")
            _element(ppr, "spacing", line="276", lineRule="auto", after="60")
            _element(ppr, "ind", firstLine="0")
            for r in p.findall(f"{{{W}}}r"):
                _element(_element(r, "rPr"), "sz", val="22")
    entries["word/document.xml"] = _xml_bytes(document)

    settings = ET.fromstring(entries["word/settings.xml"])
    _element(settings, "updateFields", val="true")
    entries["word/settings.xml"] = _xml_bytes(settings)
    footer = ET.Element(f"{{{W}}}ftr")
    p = ET.SubElement(footer, f"{{{W}}}p")
    _element(_element(p, "pPr"), "jc", val="center")
    field = ET.SubElement(p, f"{{{W}}}fldSimple", {f"{{{W}}}instr": "PAGE"})
    r = ET.SubElement(field, f"{{{W}}}r")
    _element(_element(r, "rPr"), "rFonts", ascii="Times New Roman", hAnsi="Times New Roman")
    ET.SubElement(r, f"{{{W}}}t").text = "1"
    entries["word/footer1.xml"] = _xml_bytes(footer)
    relationships = ET.fromstring(entries["word/_rels/document.xml.rels"])
    ET.SubElement(relationships, f"{{{REL}}}Relationship", {
        "Id": "rIdGraduationFooter", "Type": f"{R}/footer", "Target": "footer1.xml",
    })
    entries["word/_rels/document.xml.rels"] = _xml_bytes(relationships)
    content_types = ET.fromstring(entries["[Content_Types].xml"])
    if not any(node.get("PartName") == "/word/footer1.xml" for node in content_types):
        ET.SubElement(content_types, f"{{{CT}}}Override", {
            "PartName": "/word/footer1.xml",
            "ContentType": "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml",
        })
    entries["[Content_Types].xml"] = _xml_bytes(content_types)
    with ZipFile(path, "w", ZIP_DEFLATED) as archive:
        for name, content in entries.items():
            archive.writestr(name, content)


def _file_info(path: Path, root: Path | None = None) -> dict[str, Any]:
    result: dict[str, Any] = {
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "size_bytes": path.stat().st_size,
    }
    if root is not None:
        result["path"] = path.relative_to(root).as_posix()
    return result


def build_graduation_documents(
    *, project_root: Path | str = REPOSITORY,
    manuscript: Path | str = "docs/thesis/manuscript.md",
    slides: Path | str = "docs/defense/slides.md",
    output_dir: Path | str = "docs/submission",
    pandoc: Path | str | None = None,
    pdf: bool = False,
) -> Path:
    """Build authored sources; publish files only after every requested build passes.

    All paths are relative to project_root unless absolute. Inputs, assets and
    outputs must stay inside it. Returns the artifact manifest path.
    """
    root = Path(project_root).resolve()
    if not root.is_dir():
        raise ValueError(f"Project root is missing: {root}")
    manuscript_path = _source(root, manuscript, "Manuscript")
    slides_path = _source(root, slides, "Slides")
    css = _source(root, "docs/thesis/print.css", "Print stylesheet")
    output = _within(root, output_dir, "Output directory")
    if output == root or (output.exists() and not output.is_dir()):
        raise ValueError("Output directory must be a directory within the project, below its root")
    artifact_names = ["thesis.docx", "thesis.html", "defense.pptx"] + (["thesis.pdf"] if pdf else [])
    for name in [*artifact_names, "document_manifest.json"]:
        _within(root, output / name, "Output artifact")
    executable, version = _pandoc_executable(pandoc, root)
    assets: set[Path] = set()
    manuscript_ast = _document_ast(root, manuscript_path, executable, assets)
    slides_ast = _document_ast(root, slides_path, executable, assets)
    node = shutil.which("node") if pdf else None
    pdf_helper = REPOSITORY / "frontend/scripts/render_graduation_pdf.mjs"
    if pdf and (node is None or not pdf_helper.is_file()):
        raise ValueError("PDF requires Node.js and frontend/scripts/render_graduation_pdf.mjs")

    # Keep staging inside the project for the PDF helper's file access boundary.
    with tempfile.TemporaryDirectory(prefix=".graduation-build-", dir=root) as temporary:
        staging = Path(temporary)
        header = staging / "print-style.html"
        header.write_text("<style>\n" + css.read_text(encoding="utf-8") + "\n</style>\n", encoding="utf-8")
        manuscript_json = json.dumps(manuscript_ast, ensure_ascii=False)
        common = [executable, "--from=json", "--standalone", "--metadata=lang:vi"]
        _run([*common, "--to=docx", "--toc", "--toc-depth=3", "--metadata=toc-title:Mục lục", "--output", str(staging / "thesis.docx")], root, content=manuscript_json)
        _format_docx(staging / "thesis.docx")
        html_ast = {**manuscript_ast, "meta": dict(manuscript_ast["meta"])}
        first_heading = next((block["c"][2] for block in manuscript_ast["blocks"] if block["t"] == "Header"), [])
        fallback_title = {"t": "MetaInlines", "c": first_heading} if first_heading else {"t": "MetaString", "c": "Luận văn tốt nghiệp"}
        html_ast["meta"].setdefault("pagetitle", manuscript_ast["meta"].get("title") or fallback_title)
        embed_flag = "--embed-resources" if re.search(r"\bpandoc\s+(?:[3-9]|\d{2,})\.", version) else "--self-contained"
        _run([*common, "--to=html5", "--toc", "--toc-depth=3", "--metadata=toc-title:Mục lục", "--section-divs", embed_flag, "--mathml", "--include-in-header", str(header), "--output", str(staging / "thesis.html")], root, content=json.dumps(html_ast, ensure_ascii=False))
        # Pandoc 2.x's default template contains an obsolete IE-only CDN script
        # inside a conditional comment, even with --self-contained.
        html_path = staging / "thesis.html"
        html_path.write_text(re.sub(r"<!--\[if.*?<!\[endif\]-->", "", html_path.read_text(encoding="utf-8"), flags=re.DOTALL), encoding="utf-8")
        _run([*common, "--to=pptx", "--slide-level=2", "--output", str(staging / "defense.pptx")], root, content=json.dumps(slides_ast, ensure_ascii=False))
        format_defense_presentation(staging / "defense.pptx")
        if pdf:
            _run([str(node), str(pdf_helper), "--project-root", str(root), "--html", str(staging / "thesis.html"), "--output", str(staging / "thesis.pdf")], root)
        for name, required in [("thesis.docx", "word/document.xml"), ("defense.pptx", "ppt/presentation.xml")]:
            with ZipFile(staging / name) as archive:
                if archive.testzip() is not None or required not in archive.namelist():
                    raise ValueError(f"Invalid document archive: {name}")
        if pdf and not (staging / "thesis.pdf").read_bytes().startswith(b"%PDF-"):
            raise ValueError("PDF exporter did not produce a real PDF")
        manifest = {
            "schema_version": 1,
            "built_at_utc": datetime.now(timezone.utc).isoformat(),
            "sources": {
                "manuscript": _file_info(manuscript_path, root),
                "slides": _file_info(slides_path, root),
                "print_stylesheet": _file_info(css, root),
            },
            "assets": [_file_info(asset, root) for asset in sorted(assets)],
            "toolchain": {"pandoc": version, "pdf": "Playwright Chromium" if pdf else None},
            "artifacts": {name: _file_info(staging / name) for name in artifact_names},
            "format_notes": [
                "DOCX: A4, Times New Roman 13pt body, 1.5 line spacing; left 3cm, right 2cm, top/bottom 2.5cm.",
                "DOCX contains a real TOC field. Word/LibreOffice must update fields to calculate final page numbers.",
                "PPTX: 16:9 ink/teal theme, Vietnamese Arial, editable text/tables/architecture overview; original media and speaker notes retained.",
                "PDF is printed from HTML; its page breaks may differ from DOCX.",
                "Institution and personal details are taken only from authored sources.",
            ],
        }
        manifest_name = "document_manifest.json"
        (staging / manifest_name).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        output.mkdir(parents=True, exist_ok=True)
        for name in [*artifact_names, manifest_name]:
            os.replace(staging / name, output / name)
    return output / "document_manifest.json"
