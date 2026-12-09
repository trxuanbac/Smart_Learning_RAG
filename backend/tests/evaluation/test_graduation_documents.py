"""Real document builds use temporary prose, never official research fixtures."""

from pathlib import Path
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from zipfile import ZipFile

import pytest


REPOSITORY = Path(__file__).resolve().parents[3]
PANDOC = (
    shutil.which("pandoc")
    or ("/opt/anaconda3/bin/pandoc" if Path("/opt/anaconda3/bin/pandoc").is_file() else None)
    or (
        str(next((REPOSITORY / "backend/.runtime/pandoc").rglob("bin/pandoc")))
        if (REPOSITORY / "backend/.runtime/pandoc").is_dir()
        and next((REPOSITORY / "backend/.runtime/pandoc").rglob("bin/pandoc"), None) is not None
        else None
    )
)
W = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
A = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}


def _builder():
    # A missing implementation is an explicit failing assertion during RED.
    implementation = REPOSITORY / "backend/app/evaluation/graduation_documents.py"
    assert implementation.is_file(), "The real graduation document builder is missing"
    from app.evaluation.graduation_documents import build_graduation_documents

    return build_graduation_documents


@pytest.fixture
def document_project(tmp_path: Path) -> Path:
    root = tmp_path / "project"
    (root / "docs/thesis").mkdir(parents=True)
    (root / "docs/defense").mkdir()
    (root / "docs/figures").mkdir()
    # A 1x1 PNG only tests resource packaging, not research findings.
    (root / "docs/figures/pixel.png").write_bytes(base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII="
    ))
    (root / "docs/thesis/manuscript.md").write_text(
        "---\ntitle: Kiểm thử tài liệu tiếng Việt\nlang: vi\n---\n\n"
        "# Chương 1. Giới thiệu\n\nNội dung thử nghiệm có dấu tiếng Việt [1].\n\n"
        "## 1.1. Bảng và hình\n\n"
        "| Thành phần | Mô tả |\n|---|---|\n| Truy xuất | Tài liệu học tập |\n\n"
        "![Hình kiểm tra đóng gói](docs/figures/pixel.png)\n\n"
        "# Tài liệu tham khảo\n\n[1] [Nguồn kiểm thử](https://example.org/reference).\n",
        encoding="utf-8",
    )
    (root / "docs/defense/slides.md").write_text(
        "---\ntitle: Bảo vệ đồ án\nlang: vi\n---\n\n"
        "## Mục tiêu\n\n- Nội dung có dấu tiếng Việt\n\n"
        "::: notes\nGhi chú người trình bày.\n:::\n\n"
        "## Phương pháp\n\n![Ảnh đóng gói](../figures/pixel.png)\n",
        encoding="utf-8",
    )
    shutil.copyfile(REPOSITORY / "docs/thesis/print.css", root / "docs/thesis/print.css") if (REPOSITORY / "docs/thesis/print.css").exists() else (root / "docs/thesis/print.css").write_text("body { font-family: serif; }", encoding="utf-8")
    return root


@pytest.mark.skipif(PANDOC is None, reason="Pandoc is required for actual DOCX/PPTX integration")
def test_real_build_embeds_vietnamese_images_toc_and_print_layout(document_project: Path) -> None:
    manifest_path = _builder()(project_root=document_project, pandoc=PANDOC)
    output = document_project / "docs/submission"
    assert manifest_path == output / "document_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert set(manifest["artifacts"]) == {"thesis.docx", "thesis.html", "defense.pptx"}
    for name, information in manifest["artifacts"].items():
        content = (output / name).read_bytes()
        assert information["sha256"] == hashlib.sha256(content).hexdigest()
        assert information["size_bytes"] == len(content)

    with ZipFile(output / "thesis.docx") as document:
        xml = ET.fromstring(document.read("word/document.xml"))
        text = "".join(xml.itertext())
        assert "Chương 1. Giới thiệu" in text
        assert "tiếng Việt [1]" in text
        assert "Truy xuất" in text
        assert any("TOC" in node.text for node in xml.findall(".//w:instrText", W) if node.text)
        page = xml.find(".//w:sectPr/w:pgSz", W)
        margins = xml.find(".//w:sectPr/w:pgMar", W)
        assert page.attrib[f"{{{W['w']}}}w"] == "11906"
        assert page.attrib[f"{{{W['w']}}}h"] == "16838"
        assert margins.attrib[f"{{{W['w']}}}left"] == "1701"
        assert margins.attrib[f"{{{W['w']}}}right"] == "1134"
        styles = ET.fromstring(document.read("word/styles.xml"))
        defaults = styles.find("w:docDefaults/w:rPrDefault/w:rPr", W)
        assert defaults.find("w:rFonts", W).attrib[f"{{{W['w']}}}ascii"] == "Times New Roman"
        assert defaults.find("w:sz", W).attrib[f"{{{W['w']}}}val"] == "26"
        assert styles.find("w:docDefaults/w:pPrDefault/w:pPr/w:spacing", W).attrib[f"{{{W['w']}}}line"] == "360"
        assert any(name.startswith("word/media/") for name in document.namelist())
        assert "PAGE" in document.read("word/footer1.xml").decode()
        table = xml.find(".//w:tbl", W)
        assert table is not None
        for row in table.findall("w:tr", W):
            assert row[0].tag == f"{{{W['w']}}}trPr"
        for run in table.findall(".//w:r", W):
            assert run[0].tag == f"{{{W['w']}}}rPr"

    with ZipFile(output / "defense.pptx") as deck:
        presentation = ET.fromstring(deck.read("ppt/presentation.xml"))
        slide_size = presentation.find("{http://schemas.openxmlformats.org/presentationml/2006/main}sldSz")
        assert (slide_size.get("cx"), slide_size.get("cy")) == ("12192000", "6858000")
        assert "Smart Learning Defense" in deck.read("ppt/theme/theme1.xml").decode()
        slides = [name for name in deck.namelist() if name.startswith("ppt/slides/slide") and name.endswith(".xml")]
        assert len(slides) == 3  # Title and two authored slides.
        slide_text = " ".join("".join(ET.fromstring(deck.read(name)).itertext()) for name in slides)
        assert "Mục tiêu" in slide_text and "Phương pháp" in slide_text
        assert "tiếng Việt" in slide_text
        notes = [name for name in deck.namelist() if name.startswith("ppt/notesSlides/notesSlide") and name.endswith(".xml")]
        assert any("Ghi chú người trình bày" in "".join(ET.fromstring(deck.read(name)).itertext()) for name in notes)
        assert any(name.startswith("ppt/media/") for name in deck.namelist())

    html = (output / "thesis.html").read_text(encoding="utf-8")
    assert "Nội dung thử nghiệm" in html
    assert "data:image/png;base64," in html
    assert 'href="https://example.org/reference"' in html
    assert "<style" in html and 'id="TOC"' in html
    assert manifest["sources"]["manuscript"]["path"] == "docs/thesis/manuscript.md"
    assert manifest["assets"][0]["path"] == "docs/figures/pixel.png"


@pytest.mark.parametrize("which", ["input", "output", "image"])
def test_rejects_paths_outside_project_without_writing_outputs(document_project: Path, tmp_path: Path, which: str) -> None:
    if which == "image" and PANDOC is None:
        pytest.skip("Pandoc is required to parse image references for path validation")
    external = tmp_path / "outside.md"
    external.write_text("# Nội dung ngoài dự án", encoding="utf-8")
    arguments = {"project_root": document_project, "pandoc": PANDOC}
    if which == "input":
        arguments["manuscript"] = external
    elif which == "output":
        arguments["output_dir"] = tmp_path / "outside-output"
    else:
        (document_project / "docs/thesis/manuscript.md").write_text(
            "# Tài liệu\n\n![Không cho phép](../../../outside.png)", encoding="utf-8"
        )
    with pytest.raises(ValueError, match="outside|within|project"):
        _builder()(**arguments)
    assert not (document_project / "docs/submission").exists()


@pytest.mark.parametrize("source", ["missing", "empty"])
def test_missing_or_empty_sources_fail_without_placeholder_files(document_project: Path, source: str) -> None:
    path = document_project / "docs/defense/slides.md"
    path.unlink() if source == "missing" else path.write_text("\n ", encoding="utf-8")
    with pytest.raises(ValueError, match="missing|empty|not found"):
        _builder()(project_root=document_project, pandoc=PANDOC)
    assert not (document_project / "docs/submission").exists()


def test_missing_pandoc_reports_dependency_without_placeholder_files(document_project: Path) -> None:
    with pytest.raises(ValueError, match="Pandoc|pandoc"):
        _builder()(project_root=document_project, pandoc=document_project / "missing-pandoc")
    assert not (document_project / "docs/submission").exists()


@pytest.mark.skipif(PANDOC is None, reason="Pandoc is required for image validation")
def test_remote_images_are_rejected_before_network_or_output(document_project: Path) -> None:
    (document_project / "docs/thesis/manuscript.md").write_text(
        "# Văn bản\n\n![Từ xa](https://example.org/secret.png)", encoding="utf-8"
    )
    with pytest.raises(ValueError, match="[Rr]emote|[Ll]ocal"):
        _builder()(project_root=document_project, pandoc=PANDOC)
    assert not (document_project / "docs/submission").exists()


@pytest.mark.skipif(PANDOC is None, reason="Pandoc is required for real conversion")
def test_markdown_without_yaml_metadata_builds_without_inventing_identity(document_project: Path) -> None:
    (document_project / "docs/thesis/manuscript.md").write_text(
        "# Nội dung học tập\n\nTài liệu có dấu tiếng Việt.", encoding="utf-8"
    )
    (document_project / "docs/defense/slides.md").write_text(
        "## Mục tiêu\n\nNội dung trình bày.", encoding="utf-8"
    )
    _builder()(project_root=document_project, pandoc=PANDOC)
    html = (document_project / "docs/submission/thesis.html").read_text(encoding="utf-8")
    assert "Nội dung học tập" in html
    assert "<title>" in html


def test_cli_missing_inputs_returns_error_without_outputs(tmp_path: Path) -> None:
    script = REPOSITORY / "backend/scripts/build_graduation_documents.py"
    assert script.is_file(), "Graduation export CLI is missing"
    result = subprocess.run(
        [sys.executable, str(script), "--project-root", str(tmp_path)],
        capture_output=True, text=True, check=False,
    )
    assert result.returncode == 1
    assert "Error:" in result.stderr
    assert not (tmp_path / "docs/submission").exists()


@pytest.mark.skipif(PANDOC is None or shutil.which("node") is None, reason="PDF requires local document tools")
def test_pdf_contains_real_vietnamese_text_and_a4_pages(document_project: Path) -> None:
    import pymupdf

    _builder()(project_root=document_project, pandoc=PANDOC, pdf=True)
    output = document_project / "docs/submission"
    with pymupdf.open(output / "thesis.pdf") as document:
        assert len(document) >= 3  # Title, contents, and chapter content.
        assert abs(document[0].rect.width - 595.28) < 1
        assert abs(document[0].rect.height - 841.89) < 1
        text = " ".join(page.get_text() for page in document)
        assert "Nội dung thử nghiệm" in text
        assert "Truy xuất" in text
    manifest = json.loads((output / "document_manifest.json").read_text(encoding="utf-8"))
    assert manifest["artifacts"]["thesis.pdf"]["sha256"] == hashlib.sha256((output / "thesis.pdf").read_bytes()).hexdigest()


@pytest.mark.skipif(shutil.which("node") is None, reason="PDF helper requires Node.js")
def test_pdf_helper_rejects_remote_resources_without_writing_a_pdf(tmp_path: Path) -> None:
    source = tmp_path / "network.html"
    source.write_text('<html><body><img src="https://example.org/private.png"></body></html>', encoding="utf-8")
    output = tmp_path / "not-created.pdf"
    helper = REPOSITORY / "frontend/scripts/render_graduation_pdf.mjs"
    assert helper.is_file(), "Offline PDF renderer is missing"
    result = subprocess.run(
        [shutil.which("node"), str(helper), "--project-root", str(tmp_path), "--html", str(source), "--output", str(output)],
        capture_output=True, text=True, check=False,
    )
    assert result.returncode == 1
    assert "external resource" in result.stderr.lower()
    assert not output.exists()


@pytest.mark.skipif(shutil.which("node") is None, reason="PDF helper requires Node.js")
@pytest.mark.parametrize("target_exists", [True, False])
def test_pdf_helper_rejects_output_symlink_before_launching_browser(tmp_path: Path, target_exists: bool) -> None:
    root = tmp_path / "project"
    root.mkdir()
    source = root / "input.html"
    source.write_text("<!doctype html><html><body>Temporary fixture</body></html>", encoding="utf-8")
    outside = tmp_path / "outside.pdf"
    if target_exists:
        outside.write_bytes(b"PRIVATE_OUTSIDE_FIXTURE")
    output = root / "output.pdf"
    output.symlink_to(outside)
    helper = REPOSITORY / "frontend/scripts/render_graduation_pdf.mjs"
    result = subprocess.run(
        [shutil.which("node"), str(helper), "--project-root", str(root), "--html", str(source), "--output", str(output)],
        env={**os.environ, "PLAYWRIGHT_BROWSERS_PATH": str(tmp_path / "missing-browsers")},
        capture_output=True, text=True, check=False,
    )
    assert result.returncode == 1
    assert "PDF output symlinks are not allowed" in result.stderr
    if target_exists:
        assert outside.read_bytes() == b"PRIVATE_OUTSIDE_FIXTURE"
    else:
        assert not outside.exists()
