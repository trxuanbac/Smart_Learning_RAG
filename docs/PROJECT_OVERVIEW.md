# Tổng quan đề tài

Cập nhật: **2026-11-04**. Tài liệu mô tả source hiện tại theo [yêu cầu nâng cấp](MASTER_UPGRADE_REQUEST.md), không chứng nhận triển khai public hoặc kết quả nghiên cứu mới.

## Mục tiêu và phạm vi

Smart Learning RAG hỗ trợ người học tải tài liệu, hỏi đáp có căn cứ, đọc nguồn trích dẫn và phản hồi câu trả lời. Hệ thống giữ nguyên PDF/DOC/DOCX gốc; nguồn PDF dùng số trang thật, nguồn Word dùng mã đoạn trích xuất. Người dùng chọn câu trả lời tiếng Việt hoặc tiếng Anh. Nguồn thiếu thông tin được xử lý bằng chính sách từ chối; độ tương đồng và việc có citation không tự chứng minh câu trả lời đúng.

Ứng dụng gồm React 19/TypeScript/Vite, FastAPI/Python 3.12, PostgreSQL/SQLAlchemy, Chroma và model embedding SentenceTransformer. Provider sinh câu trả lời được chọn qua cấu hình Gemini/OpenAI. Các dependency cụ thể được ghép ở [RAG dependencies](../backend/app/api/rag_dependencies.py), [provider factory](../backend/app/rag/llms/factory.py) và [frontend package](../frontend/package.json).

## Người dùng và chức năng

| Vai trò  | Chức năng theo quyền thực tế                                                                                                       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| STUDENT  | Tải tài liệu PRIVATE, đọc tài liệu được phép, quản lý hội thoại của mình, hỏi đáp, phản hồi và tài khoản                           |
| LECTURER | Chức năng người dùng; tải tài liệu PRIVATE/SUBJECT                                                                                 |
| ADMIN    | Quản lý tài khoản/danh mục/tài liệu, nghiên cứu và duyệt chất lượng; không được đọc hội thoại riêng của người khác chỉ vì là ADMIN |

```mermaid
flowchart LR
  Learner[STUDENT / LECTURER] --> Upload[Tải và quản lý tài liệu theo quyền]
  Learner --> Read[Đọc / tìm trong nguồn / tiếp tục đọc]
  Learner --> Ask[Hỏi đáp VI / EN và xem citation]
  Learner --> Feedback[Phản hồi câu trả lời của mình]
  Learner --> Account[Tài khoản và khôi phục mật khẩu]
  Admin[ADMIN] --> Catalog[Quản trị người dùng / môn học / tài liệu]
  Admin --> Research[Dataset / lượt chạy / bản chụp nguồn]
  Admin --> Review[Duyệt chất lượng độc lập với generation]
```

## Tình trạng nghiệm thu

Search PDF toàn text trong giới hạn an toàn, Word theo đoạn, nhớ vị trí cục bộ có opt-in, quality sidecar, công cụ vector/BM25/hybrid V2 và bảo mật phiên đã có code. Viewer được kiểm tra bằng **85 targeted Vitest tests và 7 synthetic Playwright tests** ngày 2026-11-04. Kết quả toàn dự án cần lấy từ [TEST_REPORT](TEST_REPORT.md) và [IMPLEMENTATION_STATUS](IMPLEMENTATION_STATUS.md), không cộng các đợt chạy lại thành một full suite mới.

**CHƯA CÓ DỮ LIỆU** cho mức cải thiện chất lượng của đợt nâng cấp, so sánh hybrid mới trên corpus nghiên cứu thực và UAT có người tham gia. Generation/judge thật chưa chạy trong đợt này; SMTP nhận thư thật chưa kiểm chứng. Xem [giới hạn](KNOWN_LIMITATIONS.md).

## Bộ tài liệu bảo vệ

- Thiết kế: [kiến trúc](SYSTEM_ARCHITECTURE.md), [database](DATABASE_DESIGN.md), [RAG](RAG_PIPELINE.md), [xử lý tài liệu](DOCUMENT_PROCESSING.md), [citation](CITATION_MECHANISM.md).
- Đánh giá: [retrieval comparison](HYBRID_SEARCH_EXPERIMENT.md), [AI evaluation](AI_EVALUATION.md), [UAT](UAT_REPORT.md), [test report](TEST_REPORT.md).
- Vận hành: [security](SECURITY_REVIEW.md), [deployment](DEPLOYMENT_GUIDE.md), [known limitations](KNOWN_LIMITATIONS.md).
