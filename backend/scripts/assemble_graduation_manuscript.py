"""Assemble authored thesis chapters and local figures into one Pandoc source."""

from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[2]
PARTS = (
    "front_matter.md",
    "chapters/01_introduction.md",
    "chapters/02_background.md",
    "chapters/03_design.md",
    "chapters/04_implementation.md",
    "chapters/05_experiments.md",
    "chapters/06_conclusion.md",
    "references.md",
    "appendices.md",
)
DIAGRAMS = (
    ("Hình 2.1. Nguyên lý RAG", "hinh-2-1-rag-concept.png"),
    ("Hình 3.1. Kiến trúc hệ thống", "hinh-3-1-system-architecture.png"),
    ("Hình 3.2. Tám bảng nghiệp vụ", "hinh-3-2-database-erd.png"),
    ("Hình 3.3. Trình tự hỏi đáp và tóm tắt", "hinh-3-3-question-answer-sequence.png"),
)


def assemble() -> Path:
    """Fail before writing if a chapter or rendered diagram is unavailable."""
    thesis = ROOT / "docs/thesis"
    sections: list[str] = []
    for name in PARTS:
        source = thesis / name
        content = source.read_text(encoding="utf-8").strip()
        if not content:
            raise ValueError(f"Empty thesis part: {name}")
        sections.append(content)
    text = "\n\n".join(sections) + "\n"
    pattern = r"^```mermaid\n.*?^```\n\n\*([^\n]+)\*"
    if len(re.findall(pattern, text, re.M | re.S)) != len(DIAGRAMS):
        raise ValueError("The four chapter diagram fences must match the rendered figure mapping")
    for caption, filename in DIAGRAMS:
        if not (thesis / "figures" / filename).is_file():
            raise ValueError(f"Render the thesis figure first: {filename}")
    images = iter(DIAGRAMS)

    def image(match: re.Match[str]) -> str:
        _, filename = next(images)
        # Use the authored caption once, as the exported figure caption.
        caption = match.group(1)
        return f"![{caption}](docs/thesis/figures/{filename})"

    text = re.sub(pattern, image, text, flags=re.M | re.S)
    title = (
        '---\ntitle: "Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG"\n'
        'subtitle: "Luận văn đồ án tốt nghiệp — bản thảo theo cấu trúc sáu chương"\n'
        'lang: vi\n---\n\n'
    )
    output = thesis / "manuscript.md"
    output.write_text(title + text, encoding="utf-8")
    return output


def main() -> None:
    """Assemble without changing chapter sources, research data or results."""
    print(f"Manuscript: {assemble().relative_to(ROOT)}")


if __name__ == "__main__":
    main()
