# Smart Learning RAG

**Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG**

- **Trường:** Trường Đại học Đại Nam — Khoa Công nghệ thông tin
- **Ngành:** Hệ thống thông tin
- **Sinh viên thực hiện:** Trần Xuân Bắc (`1771020068` — Lớp `CNTT 17-05`)
- **Hợp đồng kiến trúc:** Tuân thủ `63/63` mục kiểm định trong [PROJECT CONTRACT](docs/PROJECT_CONTRACT.md)

---

## 1. Giới thiệu tổng quan

**Smart Learning RAG** là hệ thống quản lý học liệu, hỏi đáp có trích dẫn nguồn, tóm tắt tài liệu dài và ôn tập chủ động (Trắc nghiệm & Flashcards) dành cho môi trường đại học. Hệ thống kết hợp truy xuất lai hai giai đoạn (**Dense Vector + BM25 Reciprocal Rank Fusion + Academic Reranker**) với mô hình ngôn ngữ lớn (**Google Gemini / OpenAI**) để đảm bảo mọi câu trả lời học thuật đều bám sát giáo trình được phép truy cập, kèm liên kết mở trực tiếp đúng **trang PDF** hoặc **đoạn Word** ngay bên cạnh khung hội thoại.

## 2. Tính năng nổi bật theo vai trò

| Vai trò | Nhóm chức năng chính |
| --- | --- |
| **Sinh viên (`STUDENT`)** | Đăng ký lớp học phần (`SUBJECT RBAC`), tải học liệu cá nhân (`PRIVATE`), hỏi đáp song ngữ Việt/Anh có streaming token trực tiếp, tóm tắt tài liệu dài theo nhóm trang, đối chiếu nguồn Split-Screen có kéo giãn tỷ lệ, tự tạo **Đề trắc nghiệm 4 đáp án & Flashcards 3D** gắn nguồn để tự ôn tập. |
| **Giảng viên (`LECTURER`)** | Toàn bộ chức năng học tập, chia sẻ giáo trình/slide chính thức theo học phần được phân công (`SUBJECT`), quản lý đóng/mở tự đăng ký của lớp học phần phụ trách. |
| **Quản trị viên (`ADMIN`)** | Quản trị người dùng, ngành học, môn học, phân công giảng viên phụ trách & chính sách kiểm soát lớp học phần, giám sát hàng đợi xử lý nền/telemetry, vận hành **Không gian Nghiên cứu RAG** (`/admin/research`) với snapshot, duyệt nhãn theo revision/SHA-256 và đối chứng thực nghiệm. |

### Trải nghiệm giao diện & Tối ưu hóa lõi
- **Không gian đối chiếu bằng chứng song song (Resizable Split-Screen Workspace):** Đọc câu trả lời, bảng so sánh Markdown và lật trực tiếp trang PDF hoặc đoạn/trang xem trước Word với thanh chuyển nguồn nhanh và đồng hồ độ tương đồng cosine.
- **Ôn tập chủ động có căn cứ (Grounded Active Learning Studio):** Sinh câu hỏi trắc nghiệm khách quan và thẻ ghi nhớ 3D lật mặt trực tiếp từ các `chunk_id` có thật của phạm vi hội thoại; tự động kiểm tra whitelist nguồn trước khi trả về giao diện.
- **Điều hướng & Song ngữ trực tiếp:** Hỗ trợ giao diện **Sáng / Tối (Light & Dark Mode)** toàn hệ thống, thanh chuyển nhanh ngôn ngữ trả lời **`Tiếng Việt` / `English`** duy nhất ngay trên Topbar (áp dụng thống nhất cho Hỏi đáp, Tóm tắt và Phòng ôn tập), cùng thanh chuyển nhanh 3 vai trò Demo trong môi trường `development`.
- **Lõi RAG mượt và chính xác:** Heading-aware Chunking gắn ngữ cảnh `[Đề mục: Chương > Mục]`, bộ nhớ đệm LRU cho embedding câu hỏi, bộ nhớ đệm chỉ mục từ vựng BM25 theo phiên bản thư mục Chroma, kết nối HTTP tái sử dụng cho Gemini và cơ chế tự phục hồi trích dẫn 1 lượt có kiểm soát.

---

## 3. Kiến trúc hệ thống

```mermaid
flowchart LR
    UI["React 19 + TypeScript + Tailwind v4"] --> API["FastAPI (/api/v1 + JWT/OAuth)"]
    API --> BIZ["Business Services & Subject RBAC"]
    BIZ --> PG[("PostgreSQL 18 (8 bảng lõi + 7 bảng học tập)")]
    BIZ --> IDX["DocumentIndexingService"]
    IDX --> PARSE["PDF / Word Loader + OCR tùy chọn + Heading Context"]
    PARSE --> CHROMA[("ChromaDB (document_chunks)")]
    BIZ --> RAG["RAGService + StudyQuizService"]
    RAG --> RET["Hybrid Retriever (Vector + BM25 RRF) + Reranker"]
    RET --> CHROMA
    RAG --> LLM["LLMProvider (Gemini / OpenAI)"]
```

- **Backend:** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, PostgreSQL 18, PyMuPDF, `sentence-transformers` (`paraphrase-multilingual-MiniLM-L12-v2`, 384 chiều), ChromaDB, Argon2id/JWT. Điều phối trực tiếp qua interface sạch, không phụ thuộc LangChain.
- **Frontend:** React 19, TypeScript, Vite 7 (tách chunk vendor tối ưu tải trang), Tailwind CSS v4, Radix UI Dialog, PDF.js, Lucide Icons.

---

## 4. Cài đặt và chạy (Local Development)

### Yêu cầu
| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| [uv](https://docs.astral.sh/uv/) | 0.13+ | Tự tải Python 3.12 và cài thư viện theo `backend/requirements-dev.lock` |
| Node.js / npm | 24 (xem `.nvmrc`) | |
| Docker Desktop | 29+ | Chạy PostgreSQL 18 qua `docker-compose.dev.yml` |
| GNU Make | có sẵn trên macOS/Linux | `make help` liệt kê mọi lệnh |

Cài uv nếu chưa có: `curl -LsSf https://astral.sh/uv/install.sh | sh` (cài vào `~/.local/bin`; Makefile tự tìm ở đó).

### Lần đầu
```bash
make setup   # tạo .env, cài backend/.venv + node_modules, bật git hooks, chạy PostgreSQL, migrate
make seed    # tạo tài khoản demo admin/lecturer/student@example.com
make dev     # backend :8000 + frontend :5173, Ctrl+C dừng cả hai
```

- `make setup` tạo `backend/.env` từ `.env.example` với `JWT_SECRET_KEY` và `DEV_SEED_PASSWORD` ngẫu nhiên (mode 600) và **không bao giờ ghi đè** tệp đã có. Mật khẩu tài khoản demo là giá trị `DEV_SEED_PASSWORD` trong tệp này.
- Muốn có câu trả lời từ LLM: điền `GEMINI_API_KEY` (hoặc `LLM_PROVIDER=openai` + `OPENAI_API_KEY`) vào `backend/.env`, xem [GEMINI_SETUP](docs/GEMINI_SETUP.md). Truy xuất tài liệu vẫn chạy khi chưa có key.
- PostgreSQL chạy trong Docker ở `127.0.0.1:55432`, dữ liệu nằm trong volume `smart-learning-rag-dev_dev_postgres_data`. `make db-down` dừng nhưng giữ dữ liệu; `make db-shell` mở psql.

### Địa chỉ
| | URL |
|---|---|
| Giao diện | http://localhost:5173 (dùng `localhost`, không dùng `127.0.0.1`, khi đăng nhập Google) |
| API health | http://127.0.0.1:8000/health |
| Swagger | http://127.0.0.1:8000/api/v1/docs |

---

## 5. Kiểm thử và chất lượng mã

```bash
make check            # lint (ruff, ESLint, Prettier) + typecheck + audit hợp đồng 63 mục + unit test
make test-backend-db  # test nghiệp vụ trên PostgreSQL thật (DB smart_learning_rag_test)
make e2e-install      # một lần: tải Chromium cho Playwright
make test-e2e         # toàn bộ E2E với backend test riêng ở :8123 (Vite kiểm thử ở :5183, có thể đổi bằng E2E_PORT)
make format           # tự sửa lint và định dạng
```

CI (`.github/workflows/ci.yml`) chạy lại các kiểm tra trên mỗi lần push; CD (`cd.yml`) build image lên GHCR sau khi CI xanh trên `main` và có thể tự triển khai lên VPS, xem [DEPLOYMENT_GUIDE](docs/DEPLOYMENT_GUIDE.md#tự-động-triển-khai-cd).

Git hook `pre-commit` (bật bởi `make setup`) chặn commit tệp `.env`/khóa bí mật và chạy ruff, Prettier, ESLint trên tệp đã stage. Sau khi sửa `backend/requirements*.txt`, chạy `make lock` rồi `make backend-install`.

Kết quả kiểm chứng ngày 14/12/2026: backend 1982 passed / 1 skipped; business trên PostgreSQL 647 passed; frontend Vitest 555 passed; Playwright E2E 214 passed.

---

## 6. Tóm tắt kết quả thực nghiệm (Chương 4)

Thực nghiệm nghiên cứu trường hợp trên corpus 2 giáo trình/slide PDF môn Máy chủ mạng (`117` trang vật lý, `104` trang có lớp văn bản, `115` đoạn với cấu hình cố định `500/100/Top-K=5`), gồm bộ phát triển `15` câu (`12` trong phạm vi, `3` ngoài phạm vi) và bộ kiểm định `30` câu (`24` trong phạm vi, `6` ngoài phạm vi):

- **Đối chứng truy xuất V2 (`Vector` vs `BM25` vs `Hybrid RRF` vs `Hybrid + Reranker` trên bộ kiểm định V2 — 24 câu trong phạm vi):**
  - `Vector` thuần (Cosine): `Hit@1 = 79,17%` (`19/24`), `Hit@3 = 87,50%` (`21/24`), `Hit@5 = 91,67%` (`22/24`), `MRR@5 = 0,8438`.
  - `Hybrid` (`Vector + BM25 + RRF`): `Hit@1 = 83,33%` (`20/24`), `Hit@3 = 95,83%` (`23/24`), **`Hit@5 = 100,00%` (`24/24`)**, `MRR@5 = 0,8972` — khôi phục toàn bộ các trang nguồn chuẩn từng bị lọt ngoài Top 5 ở truy xuất vector thuần.
  - **`Hybrid + Reranker` (`HybridAcademicReranker`):** **`Hit@1 = 95,83%` (`23/24`)**, `Hit@3 = 95,83%` (`23/24`), **`Hit@5 = 100,00%` (`24/24`)**, **`MRR@5 = 0,9667`**.

Mục lục toàn bộ tài liệu: [docs/README.md](docs/README.md).

Chi tiết số liệu, giới hạn học thuật và quy trình tái lập được trình bày đầy đủ tại:
- [Kết quả nghiên cứu tổng hợp](docs/RESEARCH_RESULTS.md)
- [Thực nghiệm đối chứng Vector, BM25 và Hybrid](docs/HYBRID_SEARCH_EXPERIMENT.md)
- [Hướng dẫn xuất khóa luận, slide bảo vệ và gói mã nguồn](docs/GRADUATION_DELIVERY.md)
