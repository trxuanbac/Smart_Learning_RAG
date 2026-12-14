"""Exercise real Pandoc packages; all authored inputs live in pytest temp dirs."""

import base64
from collections.abc import Callable
from pathlib import Path
import shutil
import subprocess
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
N = {
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
}


def _formatter() -> Callable[[Path | str], None]:
    implementation = REPOSITORY / "backend/app/evaluation/defense_presentation.py"
    assert implementation.is_file(), "Native defense PowerPoint formatter is missing"
    from app.evaluation.defense_presentation import format_defense_presentation

    return format_defense_presentation


@pytest.fixture
def pandoc_deck(tmp_path: Path) -> Path:
    if PANDOC is None:
        pytest.skip("Pandoc is required for actual presentation conversion")
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII="
    )
    (tmp_path / "hinh-2-1-system-architecture.png").write_bytes(png)
    (tmp_path / "other.png").write_bytes(png)
    source = tmp_path / "slides.md"
    source.write_text(
        "---\ntitle: Hệ thống hỏi đáp trên học liệu\nsubtitle: Ứng dụng LLM và RAG\nlang: vi\n---\n\n"
        "## Mục tiêu\n\n- Tìm tài liệu tiếng Việt.\n- Giữ trang nguồn để đối chiếu.\n\n"
        "::: notes\nGhi chú gốc: chưa chấm nội dung độc lập.\n:::\n\n"
        "## Kiến trúc hệ thống\n\n![Sơ đồ chi tiết](hinh-2-1-system-architecture.png)\n\n"
        "## Kết quả truy xuất — cấu hình cố định\n\n"
        "| Chỉ số | Phát triển | Kiểm định |\n|---|---:|---:|\n"
        "| Hit@1 | 1/3 | 2/4 |\n| Hit@3 | 2/3 | 3/4 |\n| Hit@5 | 2/3 | 3/4 |\n"
        "| MRR@5 | 0,6667 | 0,7500 |\n\n"
        "## Một ảnh khác\n\n![Ảnh nguyên vẹn](other.png)\n",
        encoding="utf-8",
    )
    output = tmp_path / "defense.pptx"
    subprocess.run(
        [PANDOC, str(source), "--to=pptx", "--slide-level=2", "--output", str(output)],
        cwd=tmp_path, capture_output=True, text=True, check=True,
    )
    return output


def _entries(path: Path) -> dict[str, bytes]:
    with ZipFile(path) as archive:
        assert archive.testzip() is None
        return {name: archive.read(name) for name in archive.namelist()}


def test_widescreen_layout_keeps_all_shape_bounds_and_unique_ids(pandoc_deck: Path) -> None:
    _formatter()(pandoc_deck)
    entries = _entries(pandoc_deck)
    presentation = ET.fromstring(entries["ppt/presentation.xml"])
    size = presentation.find("p:sldSz", N)
    assert size is not None
    assert (size.get("cx"), size.get("cy"), size.get("type")) == ("12192000", "6858000", "screen16x9")
    for name, data in entries.items():
        if not name.endswith(".xml") or not name.startswith(("ppt/slides/slide", "ppt/slideMasters/slideMaster", "ppt/slideLayouts/slideLayout")):
            continue
        xml = ET.fromstring(data)
        for transform in xml.findall(".//a:xfrm", N) + xml.findall(".//p:xfrm", N):
            offset, extent = transform.find("a:off", N), transform.find("a:ext", N)
            if offset is None or extent is None:
                continue
            x, y, w, h = (int(offset.get("x")), int(offset.get("y")), int(extent.get("cx")), int(extent.get("cy")))
            assert x >= 0 and y >= 0 and x + w <= 12192000 and y + h <= 6858000, (name, x, y, w, h)
        if name.startswith("ppt/slides/"):
            identities = [node.get("id") for node in xml.findall(".//p:cNvPr", N)]
            assert len(identities) == len(set(identities)), name
            assert any(node.get("name") == "Defense slide number" for node in xml.findall(".//p:cNvPr", N))


def test_native_formatting_preserves_notes_media_relationships_and_numeric_evidence(pandoc_deck: Path) -> None:
    before = _entries(pandoc_deck)
    _formatter()(pandoc_deck)
    after = _entries(pandoc_deck)
    assert before.keys() == after.keys()
    for name, data in before.items():
        if name.startswith(("ppt/media/", "ppt/notesSlides/")) or name.endswith(".rels"):
            assert after[name] == data, name
    architecture = ET.fromstring(after["ppt/slides/slide3.xml"])
    architecture_text = "".join(architecture.itertext())
    assert all(label in architecture_text for label in ("React", "FastAPI", "Lõi RAG", "LLM", "PostgreSQL", "Chroma", "PDF", "Word"))
    assert not architecture.findall(".//p:pic", N)
    numeric_slide = ET.fromstring(after["ppt/slides/slide4.xml"])
    before_table = ET.fromstring(before["ppt/slides/slide4.xml"]).find(".//a:tbl", N)
    after_table = numeric_slide.find(".//a:tbl", N)
    assert [t.text for t in after_table.findall(".//a:t", N)] == [t.text for t in before_table.findall(".//a:t", N)]
    assert "3/4" in "".join(numeric_slide.itertext())
    assert "22/24" not in "".join(numeric_slide.itertext()), "Callouts must derive from the authored table"
    original_image = ET.fromstring(before["ppt/slides/slide5.xml"]).find(".//p:pic//a:xfrm/a:ext", N)
    formatted_image = ET.fromstring(after["ppt/slides/slide5.xml"]).find(".//p:pic//a:xfrm/a:ext", N)
    original_ratio = int(original_image.get("cx")) / int(original_image.get("cy"))
    assert abs(int(formatted_image.get("cx")) / int(formatted_image.get("cy")) - original_ratio) < 0.00001


def test_vietnamese_theme_and_readable_native_text(pandoc_deck: Path) -> None:
    _formatter()(pandoc_deck)
    entries = _entries(pandoc_deck)
    theme = ET.fromstring(entries["ppt/theme/theme1.xml"])
    assert theme.find("a:themeElements/a:clrScheme/a:accent1/a:srgbClr", N).get("val") == "087F8C"
    for family in ("majorFont", "minorFont"):
        root = theme.find(f"a:themeElements/a:fontScheme/a:{family}", N)
        assert root.find("a:latin", N).get("typeface") == "Arial"
        assert root.find("a:font[@script='Viet']", N).get("typeface") == "Arial"
    body = ET.fromstring(entries["ppt/slides/slide2.xml"])
    content = next(shape for shape in body.findall("p:cSld/p:spTree/p:sp", N) if "Tìm tài liệu" in "".join(shape.itertext()))
    assert all(int(run.get("sz")) >= 2200 and run.get("lang") == "vi-VN" for run in content.findall(".//a:rPr", N))
    footer = "".join(body.itertext())
    assert "02 / 05" in footer


def test_comparison_bars_use_authored_counts_and_leave_unmeasured_cutoff_blank(pandoc_deck: Path) -> None:
    root = pandoc_deck.parent
    (root / "hit_at_k_comparison.png").write_bytes((root / "other.png").read_bytes())
    source = root / "slides.md"
    source.write_text(
        source.read_text(encoding="utf-8")
        + "\n## So sánh cấu hình\n\n"
        "| Cấu hình | Hit@1 | Hit@3 | Hit@5 |\n|---|---:|---:|---:|\n"
        "| exp_001 · K3 | 1/4 | 2/4 | — |\n"
        "| exp_002 · K5 | 2/4 | 3/4 | 4/4 |\n"
        "| exp_003 · K5 | 1/4 | 3/4 | 4/4 |\n"
        "| exp_004 · K5 | 1/4 | 2/4 | 3/4 |\n",
        encoding="utf-8",
    )
    subprocess.run([PANDOC, str(source), "--to=pptx", "--slide-level=2", "--output", str(pandoc_deck)], cwd=root, capture_output=True, check=True)
    before = _entries(pandoc_deck)
    _formatter()(pandoc_deck)
    after = _entries(pandoc_deck)
    slide = ET.fromstring(after["ppt/slides/slide6.xml"])
    assert not slide.findall(".//p:pic", N), "Dense raster chart should become native editable bars"
    assert not slide.findall(".//a:tbl", N)
    bars = {
        shape.find("p:nvSpPr/p:cNvPr", N).get("name"): shape.find("p:spPr/a:xfrm/a:ext", N)
        for shape in slide.findall("p:cSld/p:spTree/p:sp", N)
        if shape.find("p:nvSpPr/p:cNvPr", N).get("name", "").startswith("Defense comparison bar ")
    }
    assert len(bars) == 11
    assert not any("exp_001" in name and "Hit@5" in name for name in bars)
    h1 = int(bars["Defense comparison bar exp_001 · K3 Hit@1"].get("cy"))
    h2 = int(bars["Defense comparison bar exp_001 · K3 Hit@3"].get("cy"))
    assert abs(h1 / h2 - 0.5) < 0.00001
    assert "4/4" in "".join(slide.itertext()) and "0/4" not in "".join(slide.itertext())
    for name in before:
        if name.startswith("ppt/media/"):
            assert before[name] == after[name]
