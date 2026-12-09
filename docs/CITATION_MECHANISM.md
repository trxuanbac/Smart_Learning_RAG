# Cơ chế trích dẫn và kiểm chứng nguồn

Cập nhật: **2026-11-04**. Nguồn thật bắt đầu từ [RetrievedChunk](../backend/app/rag/schemas.py), không từ tên file/số trang do LLM tự viết.

```mermaid
flowchart TD
  Scope[ChatService kiểm owner và allowed document IDs] --> Retrieve[Retriever trả chunk IDs và locator thật]
  Retrieve --> Context[Context selection có giới hạn]
  Context --> Prompt[Prompt chứa trusted IDs + untrusted source text]
  Prompt --> LLM[Provider sinh Markdown source:chunk_id]
  LLM --> Validate[Parse link / kiểm ID thuộc context / answer policy]
  Validate -->|hợp lệ| Persist[SQL message + message_sources]
  Validate -->|bịa / policy không đạt| Reject[Từ chối commit hoặc xử lý theo policy]
  Persist --> Client[Safe Markdown đối chiếu source backend]
  Client --> PDF[PDF.js: trang thật + evidence highlight khi xác định được]
  Client --> Word[Word: SEGMENT / exact extracted text]
```

## Backend và các mức bằng chứng

[answer_generation](../backend/app/rag/answer_generation.py), [answer_policy](../backend/app/rag/answer_policy.py) và [ChatService](../backend/app/services/chat_service.py) giới hạn nguồn được lưu theo kết quả retrieval và policy. Backend dùng CommonMark để đọc citation, không coi ảnh/code là citation. Metadata source/document/locator lấy từ backend; nhãn liên kết của LLM không có quyền sửa locator.

`CITED` mô tả citation cấu trúc hợp lệ; `RETRIEVED_ONLY` mô tả nguồn được lấy nhưng chưa đủ citation rõ; `NO_SOURCES` là không có nguồn. `RAG_REQUIRE_CITATIONS=false` giữ fallback QA tương thích, không được mô tả toàn hệ thống luôn bắt buộc citation. Tóm tắt có quy tắc nguồn/phạm vi riêng. Similarity cao hoặc citation tồn tại chưa chứng minh từng claim được hỗ trợ; semantic review nằm ở [AI_EVALUATION](AI_EVALUATION.md).

`message_sources.document_chunk_id` có thể NULL khi chunk đã bị xóa; source text cũng có thể không còn. UI cần báo không có evidence để đối chiếu, không tái tạo text bằng AI. Hội thoại chỉ chủ sở hữu truy cập; việc ADMIN được xem aggregate không cấp quyền đọc hội thoại người khác.

## Locator và viewer

PDF dùng `PAGE`, số trang vật lý từ file gốc; highlight evidence chỉ khi thuật toán xác định vị trí đủ rõ, có trạng thái không khớp/đa nghĩa. Search PDF.js đọc text ở các trang, literal Unicode, next/previous và highlight; trang scan, lỗi đọc hoặc vượt giới hạn được công bố. Tối đa 1.000 trang / 4.000.000 ký tự / 1.000 kết quả cho search, không phải lời hứa tìm toàn bộ mọi PDF.

Word dùng `SEGMENT`; paragraph/table/row/heading anchors thuộc extracted structure. Native Word PNG được dựng bằng LibreOffice chưa có mapping segment-to-page đáng tin cậy. Search trả snippet đã highlight và mã đoạn, **không tự nhảy tới một số trang ảnh suy đoán**. File gốc được tải nguyên định dạng.

Reading progress chỉ lưu khi opt-in, theo user/document/file version/locator kind trên thiết bị. Reader mở mặc định 100%; Resume là thao tác rõ ràng. Mở citation luôn ưu tiên target citation; saved position không thay target đó. Ctrl/Cmd+F chỉ thuộc reader đang focus; Escape đóng tool trước dialog.

## Nguồn nghiên cứu frozen

[ResearchSourceEvidence](../frontend/src/components/research/ResearchSourceEvidence.tsx) dùng loader của run, không đọc PDF live để thay thế snapshot. Với frozen Word chưa có trusted full-text endpoint, UI báo chưa có văn bản đầy đủ đã xác minh. [useSourcePreview](../frontend/src/hooks/useSourcePreview.ts) không fallback sang live Word content khi loader frozen bị thiếu. Kiểm hash của snapshot không phải chứng nhận answer correctness.

Bằng chứng viewer mới: [thư mục ảnh synthetic](verification/master-upgrade-2026-11-04/viewer), [browser spec](../frontend/e2e/document-search-progress.spec.ts); không ghi đè ảnh hoặc kết quả nghiên cứu lịch sử.
