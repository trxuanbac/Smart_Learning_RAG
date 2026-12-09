"""Apply an editable, widescreen defense design to a Pandoc PPTX, offline.

Only presentation XML, layouts and the theme change. Media, relationships and
speaker notes stay byte-for-byte intact. The graduation architecture overview is
redrawn with native shapes; its detailed source image remains inside the file.
"""

from copy import deepcopy
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile


A = "http://schemas.openxmlformats.org/drawingml/2006/main"
P = "http://schemas.openxmlformats.org/presentationml/2006/main"
N = {"a": A, "p": P}
EMU = 914400
WIDTH, HEIGHT = 12192000, 6858000
INK, TEAL, PAPER, MUTED = "102C36", "087F8C", "F6F9F8", "567079"
PALE, WHITE, LINE = "E3F1EF", "FFFFFF", "DCE7E5"
ET.register_namespace("a", A)
ET.register_namespace("p", P)


def _child(parent: ET.Element, namespace: str, tag: str, **attrs: str) -> ET.Element:
    node = parent.find(f"{{{namespace}}}{tag}")
    if node is None:
        node = ET.SubElement(parent, f"{{{namespace}}}{tag}")
    node.attrib.update(attrs)
    return node


def _bytes(node: ET.Element) -> bytes:
    return ET.tostring(node, encoding="utf-8", xml_declaration=True)


def _fill(parent: ET.Element, color: str) -> None:
    for node in list(parent):
        if node.tag in {f"{{{A}}}{tag}" for tag in ("solidFill", "noFill", "gradFill", "pattFill", "blipFill", "grpFill")}:
            parent.remove(node)
    _child(_child(parent, A, "solidFill"), A, "srgbClr", val=color)


def _transform(shape: ET.Element, x: float, y: float, w: float, h: float) -> None:
    namespace = P if shape.tag == f"{{{P}}}graphicFrame" else A
    owner = shape if namespace == P else _child(shape, P, "spPr")
    transform = owner.find(f"{{{namespace}}}xfrm")
    if transform is None:
        transform = ET.Element(f"{{{namespace}}}xfrm")
        # spPr xfrm precedes geometry; graphicFrame xfrm precedes graphic.
        index = 1 if namespace == P else 0
        owner.insert(index, transform)
    _child(transform, A, "off", x=str(round(x * EMU)), y=str(round(y * EMU)))
    _child(transform, A, "ext", cx=str(round(w * EMU)), cy=str(round(h * EMU)))


def _font(properties: ET.Element, size: int, color: str, bold: bool = False) -> None:
    properties.attrib.update(sz=str(size), lang="vi-VN", b="1" if bold else "0")
    _fill(properties, color)
    # Font elements follow fill/effect properties in DrawingML's schema.
    for tag in ("latin", "ea", "cs"):
        existing = properties.find(f"{{{A}}}{tag}")
        if existing is not None:
            properties.remove(existing)
        ET.SubElement(properties, f"{{{A}}}{tag}", {"typeface": "Arial"})


def _text_style(body: ET.Element, size: int, color: str, *, bold: bool = False, align: str = "l") -> None:
    body_properties = _child(body, A, "bodyPr")
    body_properties.attrib.update(lIns="0", rIns="0", tIns="0", bIns="0", wrap="square", anchor="t")
    # Fixed native geometry and explicit font sizes avoid viewer-dependent
    # shrinking. The author's short paragraphs fit within the allocated rows.
    for node in list(body_properties):
        if node.tag in {f"{{{A}}}{tag}" for tag in ("normAutofit", "spAutoFit", "noAutofit")}:
            body_properties.remove(node)
    ET.SubElement(body_properties, f"{{{A}}}noAutofit")
    for paragraph in body.findall("a:p", N):
        properties = paragraph.find("a:pPr", N)
        if properties is None:
            properties = ET.Element(f"{{{A}}}pPr")
            paragraph.insert(0, properties)
        properties.attrib.update(algn=align, marL="0", indent="0", lvl="0")
        for child in list(properties):
            if child.tag.rsplit("}", 1)[-1] in {"lnSpc", "spcBef", "spcAft", "buClr", "buClrTx", "buSzTx", "buSzPct", "buFont", "buChar", "buNone", "buAutoNum", "buBlip", "defRPr"}:
                properties.remove(child)
        _child(_child(properties, A, "lnSpc"), A, "spcPct", val="115000")
        _child(_child(properties, A, "spcBef"), A, "spcPts", val="0")
        _child(_child(properties, A, "spcAft"), A, "spcPts", val="0")
        _child(properties, A, "buNone")
        _font(_child(properties, A, "defRPr"), size, color, bold)
        for run in paragraph.findall("a:r", N) + paragraph.findall("a:fld", N):
            run_properties = run.find("a:rPr", N)
            if run_properties is None:
                run_properties = ET.Element(f"{{{A}}}rPr")
                run.insert(0, run_properties)
            _font(run_properties, size, color, bold or run_properties.get("b") == "1")
        _font(_child(paragraph, A, "endParaRPr"), size, color, bold)


def _shape(tree: ET.Element, name: str, x: float, y: float, w: float, h: float, *, fill: str | None = None) -> ET.Element:
    shape = ET.SubElement(tree, f"{{{P}}}sp")
    identity = ET.SubElement(shape, f"{{{P}}}nvSpPr")
    ET.SubElement(identity, f"{{{P}}}cNvPr", {"id": "0", "name": name})
    ET.SubElement(identity, f"{{{P}}}cNvSpPr", {"txBox": "1"})
    ET.SubElement(identity, f"{{{P}}}nvPr")
    _transform(shape, x, y, w, h)
    properties = _child(shape, P, "spPr")
    ET.SubElement(_child(properties, A, "prstGeom", prst="rect"), f"{{{A}}}avLst")
    if fill:
        _fill(properties, fill)
    else:
        _child(properties, A, "noFill")
    _child(_child(properties, A, "ln"), A, "noFill")
    return shape


def _label(tree: ET.Element, name: str, text: str, x: float, y: float, w: float, h: float, size: int, color: str = INK, *, bold: bool = False, align: str = "l") -> ET.Element:
    shape = _shape(tree, name, x, y, w, h)
    body = ET.SubElement(shape, f"{{{P}}}txBody")
    ET.SubElement(body, f"{{{A}}}bodyPr")
    ET.SubElement(body, f"{{{A}}}lstStyle")
    for text_line in text.split("\n"):
        paragraph = ET.SubElement(body, f"{{{A}}}p")
        run = ET.SubElement(paragraph, f"{{{A}}}r")
        ET.SubElement(run, f"{{{A}}}t").text = text_line
    _text_style(body, size, color, bold=bold, align=align)
    return shape


def _line(tree: ET.Element, x1: float, y1: float, x2: float, y2: float) -> None:
    connector = ET.SubElement(tree, f"{{{P}}}cxnSp")
    identity = ET.SubElement(connector, f"{{{P}}}nvCxnSpPr")
    ET.SubElement(identity, f"{{{P}}}cNvPr", {"id": "0", "name": "Defense architecture connector"})
    ET.SubElement(identity, f"{{{P}}}cNvCxnSpPr")
    ET.SubElement(identity, f"{{{P}}}nvPr")
    _transform(connector, min(x1, x2), min(y1, y2), abs(x2 - x1), abs(y2 - y1))
    transform = connector.find("p:spPr/a:xfrm", N)
    if x2 < x1:
        transform.set("flipH", "1")
    if y2 < y1:
        transform.set("flipV", "1")
    properties = connector.find("p:spPr", N)
    ET.SubElement(_child(properties, A, "prstGeom", prst="line"), f"{{{A}}}avLst")
    line = _child(properties, A, "ln", w="19050")
    _fill(line, TEAL)
    _child(line, A, "tailEnd", type="triangle", w="sm", len="sm")


def _architecture(tree: ET.Element) -> bool:
    pictures = tree.findall("p:pic", N)
    if not any("hinh-3-1-system-architecture" in pic.find("p:nvPicPr/p:cNvPr", N).get("descr", "") for pic in pictures):
        return False
    # Only this known, dense portrait diagram is substituted. Unrelated authored
    # images continue to be embedded and shown with their original aspect ratio.
    for shape in list(tree):
        if shape.tag == f"{{{P}}}pic" or (shape.tag == f"{{{P}}}sp" and shape.find("p:nvSpPr/p:nvPr/p:ph", N) is None):
            tree.remove(shape)
    positions = [0.75, 3.85, 6.95, 10.05]
    for left, right in zip(positions, positions[1:]):
        _line(tree, left + 2.55, 2.82, right - 0.06, 2.82)
    _line(tree, 5.125, 3.5, 2.025, 4.6)
    _line(tree, 5.125, 3.5, 5.125, 4.6)
    _line(tree, 8.225, 3.5, 8.225, 4.6)
    for x, heading, detail in zip(positions, ("React", "FastAPI", "Lõi RAG", "LLM"), ("TypeScript", "JWT · quyền", "Truy xuất", "Gemini · OpenAI")):
        _shape(tree, "Defense architecture component", x, 2.15, 2.55, 1.35, fill=INK if heading == "Lõi RAG" else PALE)
        color = WHITE if heading == "Lõi RAG" else INK
        _label(tree, "Defense architecture heading", heading, x + 0.12, 2.38, 2.31, 0.44, 2800, color, bold=True, align="ctr")
        _label(tree, "Defense architecture detail", detail, x + 0.08, 2.95, 2.39, 0.4, 2200, color, align="ctr")
    for x, heading, detail in zip(positions[:3], ("Kho tài liệu", "PostgreSQL", "Chroma"), ("PDF / Word gốc", "Nghiệp vụ", "Vector · text")):
        _shape(tree, "Defense architecture storage", x, 4.6, 2.55, 1.18, fill=WHITE)
        _label(tree, "Defense architecture storage heading", heading, x + 0.1, 4.78, 2.35, 0.4, 2400, bold=True, align="ctr")
        _label(tree, "Defense architecture storage detail", detail, x + 0.08, 5.25, 2.39, 0.4, 2200, MUTED, align="ctr")
    _label(tree, "Defense source trace", "Nguồn kiểm tra:\nUUID · trang / đoạn", 10.05, 4.75, 2.55, 0.9, 2200, TEAL, align="ctr")
    _label(tree, "Defense architecture scope", "API /api/v1 · Kiểm tra quyền trước khi đưa tài liệu vào RAG", 0.75, 6.2, 11.85, 0.4, 2000, MUTED)
    return True


def _table(frame: ET.Element, tree: ET.Element) -> None:
    table = frame.find(".//a:tbl", N)
    if table is None:
        return
    rows = table.findall("a:tr", N)
    values = [["".join(cell.find("a:txBody", N).itertext()) for cell in row.findall("a:tc", N)] for row in rows]
    evidence = next((row[-1] for row in values[1:] if row and row[0] == "Hit@5" and values[0][-1] == "Kiểm định"), None)
    width = 7.9 if evidence else 11.85
    _transform(frame, 0.75, 2.15, width, 3.8)
    columns = table.findall("a:tblGrid/a:gridCol", N)
    for column in columns:
        column.set("w", str(round(width * EMU / len(columns))))
    for row_index, row in enumerate(rows):
        row.set("h", str(round(3.8 * EMU / len(rows))))
        for cell_index, cell in enumerate(row.findall("a:tc", N)):
            properties = _child(cell, A, "tcPr", marL="164592", marR="164592", marT="91440", marB="91440", anchor="ctr")
            _fill(properties, INK if row_index == 0 else WHITE if row_index % 2 else PALE)
            _text_style(cell.find("a:txBody", N), 2200 if row_index == 0 else 2600, WHITE if row_index == 0 else TEAL if cell_index == len(columns) - 1 else INK, bold=row_index == 0 or cell_index == len(columns) - 1, align="l" if cell_index == 0 else "r")
    if evidence:
        _shape(tree, "Defense evidence panel", 9.12, 2.15, 3.48, 3.8, fill=PALE)
        _label(tree, "Defense evidence value", evidence, 9.3, 2.55, 3.12, 1.05, 6400, TEAL, bold=True, align="ctr")
        _label(tree, "Defense evidence metric", "Hit@5 · Kiểm định", 9.3, 3.9, 3.12, 0.5, 2200, INK, bold=True, align="ctr")
        _label(tree, "Defense evidence definition", "Đúng UUID\nvà trang nguồn", 9.3, 4.65, 3.12, 0.95, 2200, MUTED, align="ctr")


def _comparison(tree: ET.Element) -> None:
    """Render the authored count table; missing cutoff values create no bar."""
    frames = tree.findall("p:graphicFrame", N)
    frame = next((item for item in frames if item.find(".//a:tbl", N) is not None), None)
    if frame is None:
        return
    table = frame.find(".//a:tbl", N)
    values = [["".join(t.text or "" for t in cell.findall(".//a:t", N)) for cell in row.findall("a:tc", N)] for row in table.findall("a:tr", N)]
    if not values or values[0] != ["Cấu hình", "Hit@1", "Hit@3", "Hit@5"]:
        return
    if not 2 <= len(values) - 1 <= 4:
        raise ValueError("Comparison chart requires an authored four-column count table")
    parsed: list[list[tuple[str, float | None]]] = []
    for row in values[1:]:
        if len(row) != 4:
            raise ValueError("Comparison chart count table has an incomplete row")
        metrics = []
        for value in row[1:]:
            if value.strip() in {"", "—", "Chưa đo"}:
                metrics.append((value, None))
                continue
            fraction = re.fullmatch(r"(\d+)/(\d+)", value)
            if fraction is None:
                raise ValueError("Comparison chart values must be measured numerator/denominator counts")
            numerator, denominator = map(int, fraction.groups())
            if denominator <= 0 or not 0 <= numerator <= denominator:
                raise ValueError("Comparison chart counts are outside their denominator")
            metrics.append((value, numerator / denominator))
        parsed.append(metrics)
    for shape in list(tree):
        if shape is frame or shape.tag == f"{{{P}}}pic" or (shape.tag == f"{{{P}}}sp" and shape.find("p:nvSpPr/p:nvPr/p:ph", N) is None):
            tree.remove(shape)
    colors = [TEAL, "395F79", "A4BCB0"]
    for index, (metric, color) in enumerate(zip(values[0][1:], colors)):
        x = 1.4 + index * 2.3
        _shape(tree, "Defense comparison legend swatch", x, 1.95, 0.2, 0.2, fill=color)
        _label(tree, "Defense comparison legend", metric, x + 0.32, 1.86, 1.75, 0.4, 2200, INK)
    _label(tree, "Defense comparison missing policy", "Ô trống: chưa đo", 9.1, 1.9, 3.5, 0.4, 2000, MUTED, align="r")
    baseline, maximum = 6.0, 3.15
    for fraction, text in ((0, "0%"), (0.5, "50%"), (1, "100%")):
        y = baseline - maximum * fraction
        _shape(tree, "Defense comparison grid", 1.35, y, 11.25, 0.012, fill=LINE)
        _label(tree, "Defense comparison axis", text, 0.5, y - 0.16, 0.7, 0.35, 1800, MUTED, align="r")
    group_width = 11.25 / len(parsed)
    for group, (row, metrics) in enumerate(zip(values[1:], parsed)):
        left = 1.35 + group * group_width + (group_width - 2.64) / 2
        for metric_index, ((count, fraction), color) in enumerate(zip(metrics, colors)):
            x = left + metric_index * 0.9
            if fraction is None:
                _label(tree, "Defense comparison unmeasured cutoff", "Chưa\nđo", x - 0.05, baseline - 0.75, 0.88, 0.7, 2000, MUTED, align="ctr")
                continue
            height = maximum * fraction
            _shape(tree, f"Defense comparison bar {row[0]} {values[0][metric_index + 1]}", x, baseline - height, 0.78, height, fill=color)
            _label(tree, "Defense comparison measured count", count, x - 0.05, baseline - height - 0.43, 0.88, 0.4, 2200, INK, bold=True, align="ctr")
        _label(tree, "Defense comparison configuration", row[0], left - 0.02, baseline + 0.18, 2.7, 0.42, 2200, INK, align="ctr")


def _rows(shape: ET.Element, tree: ET.Element, color: str) -> None:
    body = shape.find("p:txBody", N)
    paragraphs = [paragraph for paragraph in body.findall("a:p", N) if "".join(paragraph.itertext()).strip()]
    if not 2 <= len(paragraphs) <= 4:
        _transform(shape, 0.82, 2.05, 11.75, 4.55)
        _text_style(body, 2600, color)
        return
    tree.remove(shape)
    step = 1.12 if len(paragraphs) == 4 else 1.35
    for index, paragraph in enumerate(paragraphs):
        y = 2.05 + index * step
        _label(tree, "Defense point number", f"{index + 1:02d}", 0.78, y + 0.07, 0.48, 0.35, 1500, TEAL, bold=True)
        row = _shape(tree, "Defense content row", 1.42, y, 11.12, 1.06)
        row_body = ET.SubElement(row, f"{{{P}}}txBody")
        ET.SubElement(row_body, f"{{{A}}}bodyPr")
        ET.SubElement(row_body, f"{{{A}}}lstStyle")
        row_body.append(deepcopy(paragraph))
        _text_style(row_body, 2600, color)


def _slide(root: ET.Element, index: int, total: int) -> None:
    common = root.find("p:cSld", N)
    tree = common.find("p:spTree", N)
    shapes = tree.findall("p:sp", N)
    title = next((shape for shape in shapes if (placeholder := shape.find("p:nvSpPr/p:nvPr/p:ph", N)) is not None and placeholder.get("type") in {"title", "ctrTitle"}), None)
    cover = title is not None and title.find("p:nvSpPr/p:nvPr/p:ph", N).get("type") == "ctrTitle"
    closing = title is not None and "".join(title.find("p:txBody", N).itertext()) == "Kết luận"
    dark = cover or closing
    background = common.find("p:bg", N)
    if background is not None:
        common.remove(background)
    background = ET.Element(f"{{{P}}}bg")
    _fill(_child(background, P, "bgPr"), INK if dark else PAPER)
    common.insert(0, background)
    foreground = WHITE if dark else INK
    if title is not None:
        _transform(title, 0.8, 1.8 if cover else 0.88, 8.55 if cover else 11.8, 2.15 if cover else 0.95)
        _text_style(title.find("p:txBody", N), 4000 if cover else 3200, foreground, bold=True)
    replaced_architecture = _architecture(tree)
    _comparison(tree)
    for shape in shapes:
        if shape is title or shape not in tree:
            continue
        body = shape.find("p:txBody", N)
        if body is None:
            continue
        placeholder = shape.find("p:nvSpPr/p:nvPr/p:ph", N)
        if placeholder is not None and placeholder.get("type") == "subTitle":
            _transform(shape, 0.85, 4.5, 8.25, 1.0)
            _text_style(body, 2300, "BFDAD8")
        elif placeholder is not None and not replaced_architecture:
            _rows(shape, tree, foreground)
        elif not replaced_architecture:
            _transform(shape, 0.8, 6.35, 11.8, 0.42)
            _text_style(body, 1800, MUTED, align="ctr")
    for picture in tree.findall("p:pic", N):
        old = picture.find("p:spPr/a:xfrm/a:ext", N)
        w, h = int(old.get("cx")), int(old.get("cy"))
        scale = min(11.8 * EMU / w, 4.55 * EMU / h)
        width, height = w * scale / EMU, h * scale / EMU
        _transform(picture, (WIDTH / EMU - width) / 2, 1.73 + (4.55 - height) / 2, width, height)
    for frame in tree.findall("p:graphicFrame", N):
        _table(frame, tree)
    if cover:
        for y, heading, detail in ((2.0, "PDF", "Tài liệu học tập"), (3.5, "RAG", "Ngữ cảnh nguồn"), (5.0, "QA", "Hỏi đáp có căn cứ")):
            _shape(tree, "Defense cover stage", 10.0, y, 2.58, 1.1, fill="19414A")
            _label(tree, "Defense cover stage heading", heading, 10.18, y + 0.08, 2.22, 0.48, 2800, WHITE, bold=True)
            _label(tree, "Defense cover stage detail", detail, 10.18, y + 0.64, 2.22, 0.38, 1500, "BFDAD8")
    _label(tree, "Defense running header", "BẢO VỆ ĐỒ ÁN TỐT NGHIỆP" if cover else "SMART LEARNING / RAG", 0.82, 0.33, 10.5, 0.28, 1300, "81C8C5" if dark else TEAL, bold=True)
    _shape(tree, "Defense header rule", 0.82, 0.72, 0.7, 0.035, fill=TEAL)
    _shape(tree, "Defense footer rule", 0.82, 6.96, 11.78, 0.012, fill="2A4D55" if dark else LINE)
    _label(tree, "Defense footer", "SMART LEARNING · TÀI LIỆU VÀ NGUỒN CÓ THỂ ĐỐI CHIẾU", 0.82, 7.1, 10.5, 0.24, 1050, "A3C5C5" if dark else MUTED)
    _label(tree, "Defense slide number", f"{index:02d} / {total:02d}", 11.45, 7.07, 1.15, 0.28, 1200, "A3C5C5" if dark else MUTED, align="r")
    # Pandoc 2.x can reuse picture/caption IDs; Office shape IDs must be unique
    # within a slide, especially once additional native shapes are added.
    for identity, node in enumerate(root.findall(".//p:cNvPr", N), start=1):
        node.set("id", str(identity))


def format_defense_presentation(path: Path | str) -> None:
    """Format one freshly converted Pandoc presentation without external tools."""
    path = Path(path)
    with ZipFile(path) as archive:
        entries = {name: archive.read(name) for name in archive.namelist()}
    presentation = ET.fromstring(entries["ppt/presentation.xml"])
    size = presentation.find("p:sldSz", N)
    scale = WIDTH / int(size.get("cx"))
    size.attrib.update(cx=str(WIDTH), cy=str(HEIGHT), type="screen16x9")
    for properties in presentation.findall(".//a:defRPr", N):
        properties.set("lang", "vi-VN")
    entries["ppt/presentation.xml"] = _bytes(presentation)
    for name in entries:
        if re.fullmatch(r"ppt/(?:slideMasters/slideMaster|slideLayouts/slideLayout)\d+\.xml", name):
            xml = ET.fromstring(entries[name])
            for transform in xml.findall(".//a:xfrm", N):
                for tag, attribute in (("off", "x"), ("ext", "cx"), ("chOff", "x"), ("chExt", "cx")):
                    element = transform.find(f"a:{tag}", N)
                    if element is not None:
                        element.set(attribute, str(round(int(element.get(attribute)) * scale)))
            entries[name] = _bytes(xml)
        elif re.fullmatch(r"ppt/theme/theme\d+\.xml", name):
            theme = ET.fromstring(entries[name])
            theme.set("name", "Smart Learning Defense")
            scheme = theme.find("a:themeElements/a:clrScheme", N)
            scheme.set("name", "Ink and teal")
            colors = dict(dk1=INK, lt1=WHITE, dk2=MUTED, lt2=PAPER, accent1=TEAL, accent2="386A80", accent3="6DAA92", accent4="BC925A", accent5="87BDBC", accent6="687C89", hlink=TEAL, folHlink="386A80")
            for tag, color in colors.items():
                node = scheme.find(f"a:{tag}", N)
                node.clear()
                ET.SubElement(node, f"{{{A}}}srgbClr", {"val": color})
            for family in theme.findall("a:themeElements/a:fontScheme/*", N):
                for node in family:
                    if node.tag in {f"{{{A}}}{tag}" for tag in ("latin", "ea", "cs")} or node.get("script") == "Viet":
                        node.set("typeface", "Arial")
            entries[name] = _bytes(theme)
    slides = sorted((name for name in entries if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)), key=lambda name: int(re.search(r"(\d+)\.xml$", name).group(1)))
    for index, name in enumerate(slides, start=1):
        slide = ET.fromstring(entries[name])
        _slide(slide, index, len(slides))
        entries[name] = _bytes(slide)
    with ZipFile(path, "w", ZIP_DEFLATED) as archive:
        for name, data in entries.items():
            archive.writestr(name, data)
