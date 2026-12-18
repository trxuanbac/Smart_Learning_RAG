"""Render the four thesis diagram concepts as local, publication-ready assets.

Run from the repository root with ``backend/.venv/bin/python
backend/scripts/render_thesis_figures.py``.  No network, model, database, Mermaid
runtime, or Graphviz executable is used.  The authored layouts deliberately keep
the labels readable at the thesis's 160 mm text width.  These are explanatory
diagrams of the checked-in implementation, not measured research results.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
import os
from pathlib import Path

os.environ.setdefault("MPLCONFIGDIR", "/tmp/smart-learning-rag-matplotlib")

import matplotlib

matplotlib.use("Agg")
from matplotlib import pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Rectangle


REPOSITORY = Path(__file__).resolve().parents[2]
INK = "#172B3A"
LINE = "#466273"
MUTED = "#4F6572"
BLUE = "#EAF1F7"
TEAL = "#EBF4F0"
GREY = "#F3F5F6"
WHITE = "#FFFFFF"


@dataclass(frozen=True)
class FigureSpec:
    stem: str
    number: str
    caption: str
    chapter: str
    mermaid_fence: int
    renderer: str


SPECS = (
    FigureSpec(
        "hinh-1-1-rag-concept",
        "1.1",
        "Luồng RAG ở mức khái niệm; bước xác thực nghiệp vụ được mô tả tại Chương 2.",
        "docs/thesis/chapters/01_overview_theory.md",
        1,
        "concept",
    ),
    FigureSpec(
        "hinh-2-1-system-architecture",
        "2.1",
        "Kiến trúc thành phần và trách nhiệm lưu trữ.",
        "docs/thesis/chapters/02_analysis_design.md",
        1,
        "architecture",
    ),
    FigureSpec(
        "hinh-2-2-database-erd",
        "2.2",
        "Quan hệ giữa tám bảng nghiệp vụ lõi; không biểu diễn vector như một cột SQL.",
        "docs/thesis/chapters/02_analysis_design.md",
        2,
        "erd",
    ),
    FigureSpec(
        "hinh-2-3-question-answer-sequence",
        "2.3",
        "Trình tự hỏi đáp; lỗi provider hoặc nguồn không hợp lệ làm lượt lưu bị hủy.",
        "docs/thesis/chapters/02_analysis_design.md",
        3,
        "sequence",
    ),
    FigureSpec(
        "hinh-2-4-learning-tables",
        "2.4",
        "Bảy bảng học tập theo vai trò và khóa ngoại tới bảng lõi.",
        "docs/thesis/chapters/02_analysis_design.md",
        4,
        "learning_tables",
    ),
)


class Diagram:
    """Small drawing vocabulary; fixed dimensions make export reproducible."""

    def __init__(self, height: float, extent: tuple[float, float]) -> None:
        self.figure, self.ax = plt.subplots(figsize=(6.5, height))
        self.figure.subplots_adjust(left=0, right=1, bottom=0, top=1)
        self.ax.set(xlim=(0, extent[0]), ylim=(0, extent[1]))
        self.ax.set_axis_off()
        self.figure.patch.set_facecolor(WHITE)

    def text(self, x: float, y: float, label: str, size: float = 9,
             *, weight: str = "normal", color: str = INK,
             align: str = "center", background: bool = False) -> None:
        self.ax.text(
            x, y, label, fontsize=size, color=color, ha=align, va="center",
            fontweight=weight, linespacing=1.35, zorder=6,
            bbox={"facecolor": WHITE, "edgecolor": "none", "pad": 1.5}
            if background else None,
        )

    def box(self, x: float, y: float, width: float, height: float,
            label: str, *, color: str = BLUE, size: float = 9,
            weight: str = "normal") -> None:
        self.ax.add_patch(FancyBboxPatch(
            (x, y), width, height,
            boxstyle="round,pad=0.012,rounding_size=0.07",
            facecolor=color, edgecolor=LINE, linewidth=0.9, zorder=3,
        ))
        self.text(x + width / 2, y + height / 2, label, size, weight=weight)

    def arrow(self, points: list[tuple[float, float]], *, dashed: bool = False,
              color: str = LINE, width: float = 1) -> None:
        for start, end in zip(points[:-2], points[1:-1], strict=True):
            self.ax.add_line(Line2D(
                (start[0], end[0]), (start[1], end[1]), color=color,
                linewidth=width, linestyle="--" if dashed else "-", zorder=2,
            ))
        self.ax.add_patch(FancyArrowPatch(
            points[-2], points[-1], arrowstyle="-|>", mutation_scale=8,
            linewidth=width, color=color,
            linestyle="--" if dashed else "-", shrinkA=0, shrinkB=1,
            zorder=2,
        ))

    def note(self, x: float, y: float, width: float, height: float,
             label: str, *, size: float = 8.3, color: str = GREY) -> None:
        self.ax.add_patch(Rectangle(
            (x, y), width, height, facecolor=color,
            edgecolor="#B5C2CA", linewidth=0.7, zorder=4,
        ))
        self.text(x + width / 2, y + height / 2, label, size)


def concept() -> Diagram:
    diagram = Diagram(5.0, (10, 8.1))
    diagram.text(0.22, 7.72, "A. CHUẨN BỊ CHỈ MỤC", 10, weight="bold", align="left")
    x_positions = (0.2, 2.15, 4.1, 6.05, 8.0)
    labels = (
        "PDF / Word gốc", "Đọc trang / đoạn\nOCR tùy chọn", "Làm sạch\nvà chia đoạn",
        "Embedding\ntài liệu", "Chỉ mục\nvector",
    )
    for x, label in zip(x_positions, labels, strict=True):
        diagram.box(x, 5.95, 1.8, 1.12, label, color=TEAL)
    for start, end in zip(x_positions[:-1], x_positions[1:], strict=True):
        diagram.arrow([(start + 1.8, 6.51), (end, 6.51)])
    diagram.text(4.95, 5.53, "Giữ document_id, chunk_id và vị trí: trang PDF hoặc đoạn Word.", 8.5, color=MUTED)

    diagram.text(0.22, 4.75, "B. HỎI ĐÁP TRONG PHẠM VI ĐƯỢC PHÉP", 10, weight="bold", align="left")
    labels = (
        "Câu hỏi\nđã chọn phạm vi", "Embedding\ncâu hỏi", "Truy xuất\nđoạn liên quan",
        "Chọn ngữ cảnh\nvà tạo prompt", "LLM\nđã có",
    )
    for x, label in zip(x_positions, labels, strict=True):
        diagram.box(x, 2.66, 1.8, 1.22, label)
    for start, end in zip(x_positions[:-1], x_positions[1:], strict=True):
        diagram.arrow([(start + 1.8, 3.27), (end, 3.27)])
    diagram.arrow([(8.9, 5.95), (8.9, 4.2), (5.0, 4.2), (5.0, 3.88)])
    diagram.box(6.05, 0.7, 3.75, 1.12, "Kiểm tra nguồn\nCâu trả lời + nguồn thật", color=TEAL)
    diagram.arrow([(8.9, 2.66), (8.9, 1.82)])
    diagram.note(0.2, 0.7, 5.35, 1.12,
                 "Không đủ bằng chứng: trả thông báo giới hạn.\nTóm tắt toàn tài liệu có luồng ngữ cảnh riêng (Chương 3).")
    return diagram


def architecture() -> Diagram:
    diagram = Diagram(8.0, (10, 13.4))
    diagram.box(3.0, 11.95, 4.0, 1.08, "Trình duyệt\nReact · TypeScript", size=9.5)
    diagram.box(3.0, 10.14, 4.0, 1.12, "FastAPI · /api/v1\nRouter · JWT · người dùng hiện tại", size=9)
    diagram.arrow([(5.0, 11.95), (5.0, 11.26)])
    diagram.text(5.16, 11.61, "REST / Bearer JWT", 8.1, background=True)
    diagram.box(3.0, 8.20, 4.0, 1.22,
                "Business services\nQuyền · phạm vi · hạn mức · transaction", size=8.7)
    diagram.arrow([(5.0, 10.14), (5.0, 9.42)])

    diagram.box(0.24, 6.18, 2.45, 1.35,
                "PostgreSQL\n8 bảng lõi\n+ 7 bảng học tập", color=TEAL)
    diagram.box(7.31, 6.18, 2.45, 1.35,
                "Kho tệp gốc\nUUID.pdf / doc / docx", color=TEAL)
    diagram.box(3.0, 6.02, 4.0, 1.69,
                "Lõi RAG\nRAGService · DocumentIndexingService\nDocumentSummaryService\nRAGPromptBuilder",
                size=8.3)
    diagram.arrow([(5.0, 8.20), (5.0, 7.71)])
    diagram.text(5.1, 7.97, "phạm vi hợp lệ", 8.0, background=True)
    diagram.arrow([(3.0, 8.80), (1.47, 8.80), (1.47, 7.53)])
    diagram.text(1.45, 8.11, "Repositories\nSQLAlchemy 2", 8.1, background=True)
    diagram.arrow([(7.0, 8.80), (8.54, 8.80), (8.54, 7.53)])
    diagram.text(8.54, 8.11, "Đọc / ghi tệp gốc", 8.1, background=True)

    diagram.box(0.24, 3.99, 2.75, 1.37,
                "EmbeddingProvider\nSentenceTransformer\nđa ngôn ngữ", size=8.5)
    diagram.box(3.62, 3.99, 2.75, 1.37,
                "VectorStore\nChromaVectorStore", size=8.5)
    diagram.box(7.01, 3.99, 2.75, 1.37,
                "LLMProvider\nGeminiLLMProvider\nhoặc OpenAILLMProvider", size=8.2)
    diagram.arrow([(3.8, 6.02), (3.8, 5.68), (1.62, 5.68), (1.62, 5.36)])
    diagram.arrow([(5.0, 6.02), (5.0, 5.36)])
    diagram.arrow([(6.2, 6.02), (6.2, 5.68), (8.38, 5.68), (8.38, 5.36)])
    diagram.box(3.62, 2.20, 2.75, 1.15,
                "Chroma ứng dụng\ndocument_chunks\nVector · text · metadata", color=TEAL, size=8.2)
    diagram.box(7.01, 2.20, 2.75, 1.15,
                "API nhà cung cấp\nGemini hoặc OpenAI", color=GREY, size=8.5)
    diagram.arrow([(5.0, 3.99), (5.0, 3.35)])
    diagram.arrow([(8.38, 3.99), (8.38, 3.35)])
    diagram.text(1.6, 3.03, "Dependency qua interface;\nkhông ghép quyền vào lõi RAG.", 8.1, color=MUTED)

    diagram.box(0.24, 0.30, 2.75, 1.18,
                "ResearchService\nChỉ ADMIN · jobs · duyệt nhãn", color=GREY, size=8.2)
    diagram.box(3.62, 0.30, 6.14, 1.18,
                "Snapshot và artifacts nghiên cứu\nPDF · nhãn · hash · cấu hình · chỉ mục Chroma riêng",
                color=GREY, size=8.5)
    diagram.arrow([(3.0, 10.70), (0.10, 10.70), (0.10, 0.89), (0.24, 0.89)])
    diagram.text(1.47, 10.91, "API nghiên cứu", 8.1, background=True)
    diagram.arrow([(2.99, 0.89), (3.62, 0.89)])
    diagram.text(5.0, 1.83, "Nghiên cứu dùng lõi chung với dữ liệu và chỉ mục tách riêng.", 8.1, color=MUTED)
    return diagram


def entity(diagram: Diagram, x: float, y: float, width: float, height: float,
           name: str, fields: list[str]) -> None:
    diagram.ax.add_patch(Rectangle(
        (x, y), width, height, facecolor=WHITE, edgecolor=LINE,
        linewidth=0.9, zorder=3,
    ))
    header = 0.44
    diagram.ax.add_patch(Rectangle(
        (x, y + height - header), width, header,
        facecolor=BLUE, edgecolor=LINE, linewidth=0.7, zorder=4,
    ))
    diagram.text(x + width / 2, y + height - header / 2, name, 9, weight="bold")
    line_height = (height - header - 0.18) / len(fields)
    for index, label in enumerate(fields):
        diagram.text(x + 0.13, y + height - header - 0.12 - (index + 0.5) * line_height,
                     label, 8.2, align="left")


def erd() -> Diagram:
    diagram = Diagram(8.0, (11.4, 14.75))
    entity(diagram, 4.6, 12.16, 3.2, 2.10, "users",
           ["id  PK", "email  UK", "role · is_active"])
    entity(diagram, 1.45, 8.0, 3.2, 3.10, "documents",
           ["id  PK", "uploader_id  FK", "subject_id  FK?", "file_name",
            "stored_file_name  UK", "visibility · processing_status", "content_sha256", "word_source_segments (JSON)"])
    entity(diagram, 7.75, 8.0, 3.2, 3.10, "conversations",
           ["id  PK", "user_id  FK", "subject_id  FK?", "document_id  FK?", "scope · title"])
    entity(diagram, 4.75, 5.31, 2.90, 2.32, "subjects",
           ["id  PK", "major_id  FK", "code · name", "UK (major_id, code)"])
    entity(diagram, 4.75, 2.59, 2.90, 1.86, "majors",
           ["id  PK", "code  UK", "name"])
    entity(diagram, 0.15, 4.36, 3.32, 2.76, "document_chunks",
           ["id  PK", "document_id  FK", "chunk_id  UK", "page_number · chunk_index",
            "text · vector_id?"])
    entity(diagram, 1.45, 0.70, 3.20, 2.85, "message_sources",
           ["id  PK", "message_id  FK", "document_id  FK", "document_chunk_id  FK?",
            "page_number · score"])
    entity(diagram, 7.75, 0.70, 3.20, 2.85, "messages",
           ["id  PK", "conversation_id  FK", "role · content", "feedback_rating / reason", "feedback_note / updated_at"])

    # Every arrow points from the referencing table (FK) to its parent (PK).
    # Routed outside the entities: none of the relationships obscures a field.
    diagram.arrow([(3.05, 11.10), (5.03, 12.16)])
    diagram.arrow([(9.35, 11.10), (7.37, 12.16)])
    diagram.arrow([(7.75, 9.60), (4.65, 9.60)])
    diagram.arrow([(4.65, 8.52), (5.15, 7.63)])
    diagram.arrow([(7.75, 8.52), (7.25, 7.63)])
    diagram.arrow([(6.20, 5.31), (6.20, 4.45)])
    diagram.arrow([(1.81, 7.12), (2.25, 8.0)])
    diagram.arrow([(2.25, 3.55), (1.81, 4.36)])
    diagram.arrow([(4.20, 3.55), (4.20, 8.0)])
    diagram.arrow([(9.35, 3.55), (9.35, 8.0)])
    diagram.arrow([(4.65, 1.80), (7.75, 1.80)])
    diagram.text(6.20, 9.89, "scope theo tài liệu", 8.1, background=True)
    diagram.text(9.55, 5.68, "lịch sử\nhội thoại", 8.1, background=True)
    diagram.text(6.20, 2.08, "nguồn của message", 8.1, background=True)
    diagram.text(5.70, 0.24,
                 "Mũi tên: FK → PK.  ? = nullable.  PK: UUID.  Các cột thời gian được lược bớt.", 8.0)
    return diagram


def learning_tables() -> Diagram:
    """Role-feature tables; each foreign key names its core parent table."""
    diagram = Diagram(11.3, (11.4, 19.6))
    diagram.text(0.3, 19.2, "Bảng lõi được tham chiếu (Hình 2.2)", 9, weight="bold", align="left")
    for x, name in ((0.3, "users"), (3.15, "subjects"), (6.0, "conversations"), (8.85, "message_sources")):
        diagram.note(x, 17.85, 2.3, 0.9, name, size=9)
    entity(diagram, 0.3, 13.2, 5.3, 4.0, "study_sets",
           ["id  PK", "subject_id → subjects", "created_by → users ?", "class_group_id → class_groups ?",
            "title · description · published", "items (JSON: câu, mức độ, nguồn trang)",
            "time_limit_minutes ? · due_at ?"])
    entity(diagram, 5.8, 13.2, 5.3, 4.0, "study_attempts",
           ["id  PK", "user_id → users", "study_set_id → study_sets ?", "conversation_id → conversations ?",
            "subject_id → subjects ?", "mode · correct_count / total_count",
            "review_items · answers (JSON)", "duration_seconds ? · late"])
    entity(diagram, 0.3, 8.9, 5.3, 3.8, "saved_citations",
           ["id  PK", "user_id → users", "message_source_id → message_sources",
            "conversation_id · message_id · document_id", "page_number · question · excerpt · note",
            "UK (user_id, message_source_id)"])
    entity(diagram, 5.8, 8.9, 5.3, 3.8, "audit_events",
           ["id  PK", "actor_id → users ?", "actor_name · actor_role", "action  (index)",
            "target_type · target_id", "summary · details (JSON)"])
    entity(diagram, 0.3, 5.25, 5.3, 3.1, "pinned_questions",
           ["id  PK", "subject_id → subjects", "created_by → users ?", "text · position"])
    entity(diagram, 5.8, 5.25, 5.3, 3.1, "class_groups",
           ["id  PK", "subject_id → subjects", "created_by → users ?", "name · UK (subject_id, name)"])
    entity(diagram, 0.3, 1.65, 5.3, 3.1, "class_group_members",
           ["id  PK", "group_id → class_groups", "user_id → users", "UK (group_id, user_id)"])
    diagram.note(5.8, 1.65, 5.3, 3.1,
                 "Chỉ thêm bảng và cột nullable, không đổi bảng lõi\n(migration 1c7e4b92d5a0, 7d2e9a41c3b8).\n\nXóa bộ ôn tập: lượt luyện giữ lại.\nXóa nhóm: bộ ôn tập về cả môn.\n\nThống kê lớp, kết quả từng câu và lịch ôn\nlại tính khi đọc, không lưu bảng riêng.",
                 size=8.1)
    diagram.text(5.70, 0.6,
                 "→ = khóa ngoại tới bảng.  ? = nullable.  PK: UUID.  Cột thời gian được lược bớt.", 8.0)
    return diagram


def sequence() -> Diagram:
    diagram = Diagram(8.0, (12, 20.15))
    centers = (1.0, 3.0, 5.0, 7.0, 9.0, 11.0)
    labels = ("Người dùng /\ngiao diện", "ChatService", "RAGService", "Retriever /\nChroma", "LLMProvider", "PostgreSQL")
    for x, label in zip(centers, labels, strict=True):
        diagram.box(x - 0.88, 18.95, 1.76, 0.96, label, size=8.2)
        diagram.ax.add_line(Line2D(
            (x, x), (1.05, 18.95), linewidth=0.65,
            color="#ADBCC5", linestyle=(0, (4, 4)), zorder=1,
        ))

    def call(source: int, target: int, y: float, label: str,
             *, reply: bool = False, size: float = 8.1) -> None:
        start, end = centers[source], centers[target]
        diagram.arrow([(start, y), (end, y)], dashed=reply)
        lines = label.count("\n") + 1
        diagram.text((start + end) / 2, y + 0.31 + (lines - 1) * 0.18,
                     label, size, background=True)

    call(0, 1, 17.98, "POST message\nkèm Bearer")
    call(1, 5, 17.10, "Khóa hội thoại; kiểm tra chủ sở hữu và phạm vi")
    call(1, 5, 16.30, "Flush USER; chưa commit")
    call(1, 2, 15.30, "ask(question,\ndocument_ids)")

    diagram.ax.add_patch(Rectangle(
        (4.13, 8.35), 3.75, 6.70, facecolor=WHITE,
        edgecolor=LINE, linewidth=0.8, zorder=0,
    ))
    diagram.text(4.24, 14.77, "alt  CÂU HỎI CỤ THỂ (QA)", 8.3, weight="bold", align="left", background=True)
    call(2, 3, 13.80, "Ứng viên ≤ 60\nlọc threshold")
    call(3, 2, 12.85, "Chunks +\ncosine score", reply=True)
    diagram.note(4.30, 11.91, 3.41, 0.78,
                 "select_qa_context; giảm trùng\nContext QA ≤ 20.000 ký tự", size=8.1)
    diagram.ax.add_line(Line2D((4.13, 7.88), (11.65, 11.65), color=LINE,
                              linewidth=0.7, linestyle="--", zorder=1))
    diagram.text(4.24, 11.35, "else  TÓM TẮT TOÀN PHẠM VI", 8.3, weight="bold", align="left", background=True)
    call(2, 3, 10.35, "Tối đa 1.001\nthreshold=None")
    call(3, 2, 9.35, "Chunks trong\nphạm vi", reply=True)
    diagram.note(4.30, 8.50, 3.41, 0.64,
                 "DocumentSummaryService\nSắp trang; kiểm tra giới hạn", size=8.0)
    diagram.note(8.12, 9.06, 3.62, 2.21,
                 "Mới: ≤ 200.000 ký tự toàn phạm vi,\n≤ 1.000 chunks; ≤ 30 nguồn.\n≤ 40.000 ký tự: một lượt;\ndài hơn: ≤ 20 nhóm + tổng hợp.\nSnapshot V1 giữ giới hạn cũ.", size=8.0)

    diagram.note(4.13, 7.05, 7.61, 0.90,
                 "Không có context → thông báo chuẩn, sources=[]; không gọi LLM.\nCó context hợp lệ → tiếp tục sinh và kiểm tra bên dưới.", size=8.1)
    call(2, 4, 6.45, "Prompt: câu hỏi hiện tại + bằng chứng")
    call(4, 2, 5.65, "Văn bản trả lời", reply=True)
    diagram.note(4.13, 4.35, 5.66, 0.96,
                 "Đối chiếu source:chunk_id với context thật.\nTóm tắt phải có citation cho mỗi tài liệu.", size=8.2)
    call(2, 1, 3.80, "answer + sources", reply=True)
    call(1, 5, 2.75, "Kiểm tra lại tài liệu; lưu ASSISTANT + message_sources; commit")
    call(1, 0, 1.90, "ChatResponse", reply=True)
    diagram.note(0.14, 0.22, 11.60, 1.09,
                 "Lỗi provider / nguồn không hợp lệ → rollback cả lượt trao đổi.\nLLMProvider dùng Gemini hoặc OpenAI; UI mở nguồn PDF/Word qua API có xác thực.", size=8.2)
    return diagram


def render(output_directory: Path, dpi: int = 360) -> list[dict[str, object]]:
    """Write stable PNG/SVG pairs and a machine-readable insertion map."""
    if dpi < 300:
        raise ValueError("Thesis PNG export requires at least 300 dpi")
    output_directory.mkdir(parents=True, exist_ok=True)
    plt.rcParams.update({
        "font.family": "DejaVu Sans",
        "font.size": 9,
        "svg.fonttype": "path",
        "svg.hashsalt": "smart-learning-rag-thesis-figures-v1",
        "axes.unicode_minus": False,
    })
    manifest: list[dict[str, object]] = []
    for spec in SPECS:
        diagram = globals()[spec.renderer]()
        title = f"Hình {spec.number}. {spec.caption}"
        png = output_directory / f"{spec.stem}.png"
        svg = output_directory / f"{spec.stem}.svg"
        diagram.figure.savefig(
            png, dpi=dpi, facecolor=WHITE,
            metadata={"Title": title, "Software": "render_thesis_figures.py"},
        )
        diagram.figure.savefig(
            svg, facecolor=WHITE,
            metadata={"Title": title, "Description": title,
                      "Date": None, "Creator": "render_thesis_figures.py"},
        )
        width, height = diagram.figure.get_size_inches()
        manifest.append({
            "figure": spec.number, "caption": spec.caption,
            "chapter": spec.chapter, "mermaid_fence": spec.mermaid_fence,
            "png": png.name, "svg": svg.name,
            "width_inches": float(width), "height_inches": float(height),
            "png_width_pixels": round(width * dpi),
            "png_height_pixels": round(height * dpi), "dpi": dpi,
            "minimum_font_points": min(text.get_fontsize() for text in diagram.ax.texts),
        })
        plt.close(diagram.figure)
    (output_directory / "manifest.json").write_text(
        json.dumps({"generator": "backend/scripts/render_thesis_figures.py",
                    "figures": manifest}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-directory", type=Path,
                        default=REPOSITORY / "docs/thesis/figures")
    parser.add_argument("--dpi", type=int, default=360)
    arguments = parser.parse_args()
    for entry in render(arguments.output_directory, arguments.dpi):
        print(f"Hình {entry['figure']}: {entry['png']} + {entry['svg']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
