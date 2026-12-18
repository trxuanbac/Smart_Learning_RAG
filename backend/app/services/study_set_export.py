"""Write a study set as a Word (.docx) file without extra dependencies.

A .docx file is a zip of WordprocessingML parts; this writes the few parts a
plain document needs. The student copy lists questions and options only; the
lecturer copy adds the answer, the explanation and the cited page."""

from __future__ import annotations

import io
import re
import zipfile
from xml.sax.saxutils import escape

from app.schemas.learning import StudyItem

LETTERS = "ABCD"
# Characters XML 1.0 forbids; text copied from PDFs sometimes carries them.
_INVALID_XML = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")
LEVEL_LABELS = {"remember": "Ghi nhớ", "understand": "Hiểu", "apply": "Vận dụng"}

_CONTENT_TYPES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>"""
_ROOT_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>"""
_DOC_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>"""


def _run(text: str, *, bold: bool = False, italic: bool = False, size: int = 26) -> str:
    props = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>'
    props += "<w:b/>" if bold else ""
    props += "<w:i/>" if italic else ""
    props += f'<w:sz w:val="{size}"/><w:szCs w:val="{size}"/>'
    return f'<w:r><w:rPr>{props}</w:rPr><w:t xml:space="preserve">{escape(_INVALID_XML.sub("", text))}</w:t></w:r>'


def _paragraph(*runs: str, indent: int = 0, after: int = 80, center: bool = False, keep: bool = False) -> str:
    props = f'<w:spacing w:after="{after}"/>'
    props += f'<w:ind w:left="{indent}"/>' if indent else ""
    props += '<w:jc w:val="center"/>' if center else ""
    props += "<w:keepNext/>" if keep else ""
    return f"<w:p><w:pPr>{props}</w:pPr>{''.join(runs)}</w:p>"


def build_docx(
    *,
    title: str,
    subject: str,
    items: list[StudyItem],
    with_answers: bool,
    description: str | None = None,
    time_limit_minutes: int | None = None,
) -> bytes:
    body = [_paragraph(_run(title, bold=True, size=32), center=True, after=60)]
    meta = subject + (f" · Thời gian: {time_limit_minutes} phút" if time_limit_minutes else "")
    meta += " · Bản có đáp án" if with_answers else ""
    body.append(_paragraph(_run(meta, italic=True, size=22), center=True, after=120))
    if description:
        body.append(_paragraph(_run(description, size=24), after=160))
    if not with_answers:
        body.append(_paragraph(_run("Họ và tên: ................................................   Lớp: ....................", size=24), after=240))
    for number, item in enumerate(items, start=1):
        label = f"Câu {number}. "
        body.append(_paragraph(_run(label, bold=True), _run(item.question, bold=True), after=60, keep=True))
        for index, option in enumerate(item.options):
            marked = with_answers and index == item.correct_index
            body.append(
                _paragraph(_run(f"{LETTERS[index]}. {option}", bold=marked), indent=360, after=20, keep=index < 3 or with_answers)
            )
        if with_answers:
            answer = f"Đáp án: {LETTERS[item.correct_index]}"
            if item.level:
                answer += f" · Mức độ: {LEVEL_LABELS.get(item.level, item.level)}"
            body.append(_paragraph(_run(answer, bold=True, size=24), indent=360, after=20))
            if item.explanation:
                body.append(_paragraph(_run(f"Giải thích: {item.explanation}", size=24), indent=360, after=20))
            body.append(
                _paragraph(
                    _run(f"Nguồn: {item.source.document_name}, trang {item.source.page_number}", italic=True, size=22),
                    indent=360,
                    after=20,
                )
            )
        body.append(_paragraph(after=120))
    if with_answers:
        key = "  ".join(f"{n}{LETTERS[item.correct_index]}" for n, item in enumerate(items, start=1))
        body.append(_paragraph(_run("Bảng đáp án", bold=True, size=26), after=60))
        body.append(_paragraph(_run(key, size=24)))
    section = (
        '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
        '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/>'
        "</w:sectPr>"
    )
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{''.join(body)}{section}</w:body></w:document>"
    )
    core = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/">'
        f"<dc:title>{escape(title)}</dc:title><dc:subject>{escape(subject)}</dc:subject>"
        "</cp:coreProperties>"
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", _CONTENT_TYPES)
        archive.writestr("_rels/.rels", _ROOT_RELS)
        archive.writestr("word/_rels/document.xml.rels", _DOC_RELS)
        archive.writestr("word/document.xml", document)
        archive.writestr("docProps/core.xml", core)
    return buffer.getvalue()
