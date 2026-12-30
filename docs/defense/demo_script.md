# Kịch bản demo bảo vệ Đồ án tốt nghiệp — Smart Learning RAG

Tài liệu này hướng dẫn trình tự trình diễn trực tiếp ứng dụng **Smart Learning RAG** (*Xây dựng hệ thống hỏi đáp tài liệu học tập*, SV: Trần Xuân Bắc — GVHD: ThS. Phạm Văn Tiệp) trước Hội đồng bảo vệ, khớp 100% với bản thảo Luận văn (Chương 1–4), Slide bảo vệ (`defense.pptx`) và kết quả thực nghiệm Study V2 đã đóng băng.

---

## 1. Chuẩn bị trước giờ bảo vệ (3 phút kiểm tra kỹ thuật)

- **Khởi chạy dịch vụ cục bộ** (không reset DB hoặc sửa `.env` trong lúc bảo vệ):
  - PostgreSQL 18 (Docker cổng `127.0.0.1:55432`) ở trạng thái `Healthy`, đã chạy `alembic upgrade head`.
  - Backend FastAPI: `http://127.0.0.1:8000/health` trả `200 OK` (128 endpoint dưới `/api/v1`).
  - Frontend React 19 / Vite: mở tại `http://127.0.0.1:5173` (hoặc `http://localhost:5173` nếu minh họa đăng nhập Google).
- **Tài khoản minh họa cho 3 vai trò** (dùng thanh chuyển nhanh ở bản Dev hoặc 3 hồ sơ trình duyệt tách biệt; tuyệt đối không chiếu mật khẩu, JWT hay khóa API lên màn hình):
  1. **Sinh viên (`STUDENT`)**: có sẵn môn *Máy chủ mạng (MCM)* với 2 giáo trình PDF `READY`, hội thoại hỏi đáp và bộ ôn tập được giao.
  2. **Giảng viên (`LECTURER`)**: phụ trách môn *Máy chủ mạng*, quản lý nhóm lớp, ngân hàng câu hỏi và bộ ôn tập.
  3. **Quản trị viên (`ADMIN`)**: quản lý người dùng, phân quyền lớp học phần (`SUBJECT RBAC`), nhật ký thao tác và không gian Nghiên cứu RAG.
- **Tệp dự phòng ngoại tuyến**: mở sẵn `docs/submission/thesis.pdf`, `docs/RESEARCH_RESULTS.md` và một tệp mẫu `Mau-cau-hoi.xlsx` (3–5 câu hỏi có số trang nguồn hợp lệ) để demo nhập Excel nhanh.

---

## 2. Kịch bản chính (8–10 phút — Đi trọn luồng 3 vai trò & Thực nghiệm V2)

| Thời lượng | Vai trò & Màn hình | Thao tác trực tiếp | Điểm nhấn kỹ thuật & nghiệp vụ cần nói |
| --- | --- | --- | --- |
| **00:00–01:15** | **Sinh viên** (`/student`, `/student/subjects`) | Giới thiệu trang Tổng quan dạng sổ tay học tập, chuông bài tập mới (`AssignmentBell`), mở **Ngành học / Môn học** (cuốn sách 3D mở danh mục tài liệu). | Phân quyền 3 vai trò mở rộng tới đăng ký lớp học phần (`SUBJECT RBAC`); chỉ tài liệu `READY` thuộc phạm vi được phép mới đưa vào truy xuất. |
| **01:15–03:15** | **Sinh viên** (`/student/conversations/...`) | Mở hội thoại môn *Máy chủ mạng*: bấm bộ chọn **Nguồn môn học** (`ChatSourcePicker`) để hỏi gộp toàn bộ giáo trình hoặc chọn lọc tập tài liệu; xem tiến trình 4 bước thời gian thực; bấm chip trích dẫn mở **Split-Screen** đối chiếu đúng trang PDF / đoạn Word có tô sáng; lưu 1 nguồn vào **Sổ tay trích dẫn** rồi bấm **Xuất đề cương (`.md`)**. | Lõi RAG hai giai đoạn: Heading-aware Chunking + `Vector + BM25 (RRF)` + `HybridAcademicReranker`. Backend xác thực `source:chunk_id` qua CommonMark AST, không tin số trang do LLM tự viết. |
| **03:15–04:45** | **Sinh viên** (`/student/study`) | Mở **Góc ôn tập**: xem **Hộp thẻ hẹn ôn 3D** (lịch cách quãng Leitner 1–3–7 ngày); mở một bộ đề bấm giờ có gắn nhãn **Đảo đề** (thứ tự câu & 4 phương án A–D đã xáo trộn riêng cho sinh viên) hoặc lật **Thẻ nhớ 3D** và mở trang nguồn đối chiếu. | Chống nhìn bài khi kiểm tra trực tuyến: giao diện xáo trộn thứ tự câu và đáp án A–D nhưng ánh xạ chuẩn về chỉ số gốc khi nộp; server tự chấm lại từ đáp án lưu trên DB. |
| **04:45–07:00** | **Giảng viên** (`/lecturer/question-bank`, `/lecturer/study-sets`) | Chuyển sang Giảng viên: mở **Ngân hàng câu hỏi** → tải/nhập nhanh tệp `.xlsx` và thử **AI viết lại câu này**; mở **Bàn soạn đề Studio** (chọn mức độ Bloom, hẹn giờ mở `opens_at`, giới hạn lượt làm, bật đảo đề); sang **Bộ ôn tập** giao bản sao cho nhóm lớp, mở **Kết quả** xem câu dưới 50% và bấm **Xuất Excel (`.xlsx`)** / **Xuất Word (`.docx`)**. | Toàn bộ ngân hàng câu hỏi, lịch sử phiên bản, thùng rác và thống kê lớp được xây trên đúng cấu trúc chuẩn hóa **15 bảng SQL** (8 bảng nghiệp vụ lõi + 7 bảng học tập). Thống kê ẩn danh hoàn toàn (ngưỡng ≥ 3 người học mới hiện nội dung câu hỏi). |
| **07:00–08:30** | **Quản trị viên** (`/admin/documents`, `/admin/subjects`) | Chuyển sang Admin: mở **Tài liệu** minh họa thanh tiến trình 6 bước (`LOADING → OCR → CLEANING → CHUNKING → EMBEDDING → STORING`) và đổi nhanh Môn học / Phạm vi chia sẻ không cần nhúng lại vector (`PATCH /api/v1/documents/{id}`); mở hộp thoại **Phân quyền lớp học phần** và **Nhật ký thao tác**. | Thao tác đổi phạm vi chỉ cập nhật metadata PostgreSQL, giữ nguyên vector 384 chiều trong Chroma; nhật ký kiểm toán không bao giờ ghi tài liệu riêng tư (`PRIVATE`) của người học. |
| **08:30–10:00** | **Quản trị viên** (`/admin/research`) | Mở **Nghiên cứu RAG** và bảng kết quả đối chứng **Holdout V2** (30 câu đóng băng: 24 câu trong phạm vi, 6 câu ngoài phạm vi OOS). | Truy xuất `Hybrid + Reranker` nâng `Hit@5` từ `22/24` lên **`24/24 (100%)`**, `Hit@1` từ `19/24` lên **`23/24 (95,83%)`**, `MRR@5 = 0,9667`. Sinh câu trả lời Gemini khớp đúng trang nguồn **`23/24`**, từ chối đúng **`6/6 (100%)`** câu ngoài phạm vi. |

---

## 3. Kịch bản rút gọn (5 phút — Khi Hội đồng giới hạn thời gian ngắn)

1. **00:00–01:45 — Hỏi đáp đa tài liệu & Đối chiếu nguồn Split-Screen (Sinh viên)**: Mở hội thoại môn học có nhiều giáo trình → hỏi 1 câu chuyên môn → bấm trích dẫn mở đúng trang PDF tô sáng đoạn bằng chứng → thử 1 câu ngoài phạm vi để thấy hệ thống từ chối trung thực.
2. **01:45–03:30 — Ngân hàng câu hỏi, Đảo đề bấm giờ & Xuất Excel kết quả (Giảng viên)**: Mở Ngân hàng câu hỏi / Bàn soạn đề (mức độ Bloom, kiểm chứng nguồn 1 chạm, đảo đề) → mở trang Kết quả bộ ôn tập chỉ ra phương án nhiễu lớp chọn sai nhiều nhất → xuất báo cáo `.xlsx`.
3. **03:30–05:00 — Phân quyền SUBJECT RBAC & Kết quả thực nghiệm Holdout V2 (Admin)**: Chiếu hộp thoại phân quyền lớp học phần + bảng số liệu thực đo Holdout V2 (`Hit@5 = 24/24`, `Hit@1 = 23/24`, `OOS = 6/6`) và kiểm chứng phần mềm (`70/70` hợp đồng kiến trúc `CORRECT`).

---

## 4. Nguyên tắc trung thực học thuật & Xử lý tình huống dự phòng

- **Phân biệt rõ kiểm thử phần mềm và đánh giá học thuật**: Hơn 2.000 bài kiểm thử Backend (Pytest), ~600 bài kiểm thử Frontend (Vitest) và kịch bản E2E Playwright chứng minh tính đúng đắn kỹ thuật, phân quyền và ràng buộc trích dẫn; chất lượng truy xuất và sinh câu trả lời học thuật được đo riêng trên tập kiểm định đóng băng ở Chương 4.
- **Báo cáo trung thực về phiếu chấm thủ công**: Các chỉ số truy xuất (`Hit@K`, `MRR@5`), khớp tài liệu/trang nguồn (`23/24`) và từ chối câu ngoài phạm vi (`6/6`) là phép đo tự động xác định trên dữ liệu đóng băng có mã băm SHA-256; ba cột chấm ngữ nghĩa thủ công (`correctness_score`, `faithfulness_score`, `citation_score`) trong `answer_evaluation.csv` được giữ minh bạch cho người chấm chuyên môn độc lập, không tự điền điểm giả.
- **Dự phòng khi mạng ngoài / API LLM gián đoạn**: Toàn bộ luồng đăng nhập 3 vai trò, phân quyền lớp học phần, xem PDF/Word gốc, lịch sử hội thoại có nguồn đã lưu, làm bài trắc nghiệm 3D bấm giờ, nhập/xuất Excel – Word và đọc kết quả snapshot nghiên cứu đều hoạt động cục bộ 100% không cần mạng ngoài. Nếu API Gemini gặp giới hạn quota tức thời, trình bày rõ cơ chế rollback an toàn của `ChatService` và tiếp tục trên hội thoại thật đã lưu.

### Hai lệnh CLI chỉ đọc để chứng minh tính toàn vẹn tập câu hỏi đóng băng (khi Hội đồng yêu cầu)

```bash
backend/.venv/bin/python backend/scripts/validate_evaluation_dataset.py \
  backend/data/research/evaluation/questions_holdout_v2.csv --require-non-empty
```

```bash
backend/.venv/bin/python backend/scripts/audit_project_contract.py
```
