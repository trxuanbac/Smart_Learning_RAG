# Hình kiến trúc cho luận văn

Năm hình dưới đây thay thế đúng năm khối Mermaid trong Chương 1–2. Mỗi hình có bản PNG 360 dpi để chèn vào Word và bản SVG vector để xuất bản. Nền trắng, font DejaVu Sans hỗ trợ tiếng Việt; SVG chuyển chữ thành đường vector để không phụ thuộc font trên máy đọc. Hình được thiết kế ở chiều rộng 6,5 inch (165,1 mm), gần chiều rộng 160 mm của bản in.

| Hình | Nguồn trong chương | PNG | SVG |
| --- | --- | --- | --- |
| 1.1 — Luồng RAG ở mức khái niệm | `chapters/01_overview_theory.md`, Mermaid thứ 1 | [PNG](figures/hinh-1-1-rag-concept.png) | [SVG](figures/hinh-1-1-rag-concept.svg) |
| 2.1 — Kiến trúc thành phần và trách nhiệm lưu trữ | `chapters/02_analysis_design.md`, Mermaid thứ 1 | [PNG](figures/hinh-2-1-system-architecture.png) | [SVG](figures/hinh-2-1-system-architecture.svg) |
| 2.2 — Quan hệ giữa tám bảng nghiệp vụ lõi | `chapters/02_analysis_design.md`, Mermaid thứ 2 | [PNG](figures/hinh-2-2-database-erd.png) | [SVG](figures/hinh-2-2-database-erd.svg) |
| 2.3 — Trình tự hỏi đáp | `chapters/02_analysis_design.md`, Mermaid thứ 3 | [PNG](figures/hinh-2-3-question-answer-sequence.png) | [SVG](figures/hinh-2-3-question-answer-sequence.svg) |
| 2.4 — Bảy bảng học tập theo vai trò | `chapters/02_analysis_design.md`, Mermaid thứ 4 | [PNG](figures/hinh-2-4-learning-tables.png) | [SVG](figures/hinh-2-4-learning-tables.svg) |

Giữ chú thích Hình 1.1 và Hình 2.1–2.4 đang có trong chương khi chèn hình. Dùng PNG cho DOCX và PDF qua HTML; bản SVG dành cho nhu cầu phóng lớn hoặc dàn trang vector. [manifest.json](figures/manifest.json) ghi ánh xạ chương, số thứ tự khối Mermaid, chú thích, kích thước và cỡ chữ nhỏ nhất.

Tạo lại từ thư mục gốc repository:

```sh
MPLCONFIGDIR=/tmp/smart-learning-rag-matplotlib \
  backend/.venv/bin/python backend/scripts/render_thesis_figures.py
```

Script chỉ cần Matplotlib đã có trong virtualenv, không gọi mạng, database, model, Mermaid hay Graphviz. Có thể đổi thư mục xuất bằng `--output-directory` và độ phân giải bằng `--dpi` (tối thiểu 300). Mặc định Hình 2.1 có kích thước 2340 × 1800 px; ba hình Chương 3 có kích thước 2340 × 2880 px. Mỗi lần chạy cùng phiên bản Matplotlib tạo lại cùng bytes PNG/SVG; metadata SVG không ghi thời điểm chạy.

Nội dung được đối chiếu với `backend/app/models`, `app/rag/service.py`, `summary_service.py`, `retriever.py`, `indexing_service.py` và các sơ đồ trong `docs/report_assets`. ERD biểu diễn mũi tên từ FK tới PK; dấu `?` nhận diện FK nullable. Các cột thời gian và một số thuộc tính không quyết định quan hệ được lược bớt; `vector_id` là định danh liên hệ, embedding vẫn ở Chroma. Trình tự hỏi đáp thể hiện riêng luồng QA và tóm tắt toàn phạm vi, ngưỡng truy xuất, giới hạn trước LLM, kiểm tra trích dẫn và transaction lưu lịch sử. Hình không chứa kết quả thực nghiệm hoặc chỉ số chất lượng giả định.
