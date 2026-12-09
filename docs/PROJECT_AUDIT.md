# Audit hệ thống smart-learning-rag

> Báo cáo baseline ngày 01/11 được giữ để đối chiếu. Trạng thái sau triển khai và nghiệm thu ngày 09/11 ở [IMPLEMENTATION_STATUS](IMPLEMENTATION_STATUS.md) và [TEST_REPORT](TEST_REPORT.md).

Ngày: 01/11/2026. Phạm vi: đọc mã triển khai hiện có, cấu hình không chứa secret, test và artifact lịch sử. Hoàn tất khảo sát trước khi sửa nghiệp vụ. Không có migration, reset DB, gọi Gemini hoặc gửi email trong audit.

## Quy ước trạng thái

COMPLETED: chức năng hiện có kèm bằng chứng kiểm thử; PARTIAL: triển khai còn giới hạn; MISSING: chưa có; BROKEN: lỗi tái hiện đã xác định ở ứng dụng; UNVERIFIED: chưa đủ kiểm chứng môi trường/thực tế. Trạng thái phần mềm không chứng nhận kết quả học thuật.

| Hạng mục | Trạng thái | Source và kết luận |
| --- | --- | --- |
| FastAPI, API v1, validation/errors/logging | COMPLETED | `backend/app/main.py`, `api/v1/__init__.py`, `core/config.py`, `core/error_handlers.py`; prefix /api/v1 |
| React/TypeScript, route theo vai trò | COMPLETED | `frontend/src/routes/{AppRoutes,guards}.tsx`, `contexts/AuthContext.tsx`; kiểm quyền backend vẫn bắt buộc |
| Tám bảng nghiệp vụ | COMPLETED | `backend/app/models/`, Alembic; users, majors, subjects, documents, document_chunks, conversations, messages, message_sources |
| Email/password và Google | COMPLETED | `services/auth_service.py`, `api/v1/auth.py`, `core/google_identity.py`; xác minh Google thực tế riêng với unit fixture |
| Logout phía server, email verification, login lockout | MISSING | Logout hiện xóa token phía client; đổi/reset mật khẩu đã dùng token_version |
| Forgot/reset password | PARTIAL | `services/password_recovery*.py`, `auth_service.py`; token hash, hạn dùng, một lần; SMTP thật chưa cấu hình |
| Upload nhiều PDF/DOC/DOCX, quyền/chống trùng/hạn mức | COMPLETED | `services/document_service.py`, `document_integrity.py`, `usage_service.py`; frontend queue gửi tuần tự |
| Xử lý nền có phục hồi | COMPLETED | `services/document_processing.py`, DB trạng thái/cột stage; một coordinator dùng chung storage |
| PDF/OCR | PARTIAL | `rag/document_loader.py`, `ocr_processor.py`; PyMuPDF giữ trang; Tesseract vie+eng; chưa hiểu sơ đồ/công thức/bảng phức tạp |
| Word trích xuất | PARTIAL | `rag/word_document_loader.py`, `word_image_ocr.py`; XML paragraph/table-row thứ tự gốc, DOC qua LibreOffice; chưa có sidecar heading/table/offset đầy đủ |
| Chunk/embedding/Chroma | COMPLETED | `rag/chunker.py`, `embeddings/sentence_transformer.py`, `vectorstores/chroma.py`; ký tự, metadata nguồn, normalize vector, collection document_chunks |
| Vector/BM25/hybrid | PARTIAL | `rag/retriever.py`, `lexical.py`; RRF k=60, NFC/casefold Unicode, lọc document IDs; chưa có nhánh BM25 độc lập trong benchmark chính, chưa có reranker |
| Gemini và streaming | COMPLETED | `rag/llms/gemini_provider.py`; native HTTP, timeout/retry/rate-limit handling; chưa lưu token usage/durable AI request logs |
| Grounded prompts/citation validation | PARTIAL | `rag/prompt_builder.py`, `rag/service.py`, `rag/citations.py`; whitelist chunk ID và sửa citation giới hạn; chưa chứng minh entailment từng claim |
| Evaluation dữ liệu/run/manual score | PARTIAL | `evaluation/generation_evaluator.py`, `services/research_service.py`, `research_reviews.py`; CSV8cột, run frozen, rubric0–2; chưa có judge JSON, claim review, lịch sử score theo reviewer/Kappa |
| Chất lượng sinh/OOS trên corpus thật | UNVERIFIED | Artifact hiện có chỉ hoàn tất retrieval; generation/OOS hoãn; không quy điểm chưa đo thành0 |
| PDF/Word Viewer header chung | COMPLETED | `components/document-viewer/`, PdfDocumentViewer, NativeWordPageViewer; 468unit/103browser của mốc trước và baselineunit mới |
| Search/CtrlF/reading progress | MISSING | Viewer chưa có full-document search và lưu vị trí theo user/document/version |
| Word physical-page mapping | PARTIAL | Bản xem LibreOffice PNG có trang riêng; RAG vẫn SEGMENT. Không ánh xạ giả paragraph→page; không bảo đảm trùng Microsoft Word |
| Feedback | PARTIAL | `services/answer_feedback_service.py`, các cột messages.feedback_*; chủ hội thoại sửa/gỡ; chưa có dashboard xử lý/tổng hợp chất lượng |
| Admin/operations | PARTIAL | AdminDashboard đếm dữ liệu thật; `operations/request_metrics.py` HTTP RAM theo route; chưa có token/error/feedback-quality dashboard |
| Deployment/backup | PARTIAL | Compose/Caddy/Nginx/backup-restore có code; chưa public hostname; Office worker chưa là OS/network sandbox |
| UAT độc lập | UNVERIFIED | Có phiếu chuẩn bị, chưa có người tham gia/kết quả thật |

## Pipeline thực tế

| Bước | Source | Input → Output | Lỗi/log/test |
| --- | --- | --- | --- |
| Upload/authorization | services/document_service.py, api/v1/documents.py | UploadFile + actor/scope → documents + original bytes | MIME/size/integrity/role validation; tests/business/test_documents.py, test_direct_word_upload.py |
| Extract/OCR | rag/document_loader.py, word_document_loader.py, ocr_processor.py | original → list[DocumentPage] | DocumentLoadError, bounded worker; tests/rag/test_document_loader.py, test_word_document_loader.py |
| Normalize/chunk | rag/text_cleaner.py, chunker.py | DocumentPage → DocumentChunk | deterministic boundaries, unique IDs, logging; corresponding rag tests |
| Embed/index | rag/indexing_service.py, embeddings/, vectorstores/ | chunks → normalized vectors + Chroma + document_chunks | custom errors, partial cleanup, processing status; integration tests |
| Retrieve | rag/retriever.py, lexical.py | question/scoped IDs → RetrievedChunk | query validation, cosine threshold, RRF dedup, no LLM; test_hybrid_retrieval.py |
| Rerank | chưa có | không có nhánh reranker | MISSING; không mô tả RRF là cross-encoder reranking |
| Context/generate | rag/service.py, prompt_builder.py, llms/gemini_provider.py | question + untrusted context → answer | language, limits, safe provider errors, retries/streaming; tests/rag/test_gemini_provider.py |
| Citations/persist | rag/citations.py, services/chat_service.py | answer + scoped whitelist → messages/message_sources | backend checks trusted IDs/permission, rejects invalid links; business chat/citation tests |
| Feedback | services/answer_feedback_service.py | actor + ASSISTANT message → feedback columns | checks owner/source access, no answer mutation; test_answer_feedback.py |

## Cấu hình hiệu lực đã kiểm tra an toàn

Development; Gemini model `gemini-3.5-flash-lite`; embedding `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`; Gemini key/Google cấu hình có mặt nhưng không in giá trị. SMTP chưa cấu hình. Hybrid=false, OCR=true, require_citations=true, citation repair=1, TopK=5, cosine threshold=0.3. Model có cấu hình không đồng nghĩa đã xác minh quota/khả dụng hôm nay.

## Baseline chạy trong đợt audit

- Frontend:468/468tests,63files đạt; TypeScript/build đạt, còn cảnh báo mainchunk>500kB.
- Backend sandbox:1687passed,5failed,6skipped; lỗi tập trung5case cần LibreOffice/font/runtime. Kiểm tra lại ngoài sandbox:6/6case runtime liên quan đạt trong13,32s;5case lỗi sandbox đều được bao phủ. Không thay kết quả fullsuite sandbox bằng một sốpassgộp.
- Docker rehearsal/daemon tùy chọn chưa được xác minh trong môi trường hiện tại.
- Baseline source và230PNG lịch sử đã sao lưu riêng;155tệp dữ liệu nghiên cứu/uploads/.env có hash bảo vệ trong thư mục tạm riêng.

Bản đồ kiến trúc: [ARCHITECTURE_OVERVIEW](ARCHITECTURE_OVERVIEW.md). Khoảng trống: [TECHNICAL_GAPS](TECHNICAL_GAPS.md). Đây là hiện trạng trước triển khai; kết quả từng phase ghi trong IMPLEMENTATION_STATUS.
