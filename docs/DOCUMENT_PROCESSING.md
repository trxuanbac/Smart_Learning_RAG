# Xử lý PDF và Word

Cập nhật: **2026-11-04**. Nguồn: [DocumentService](../backend/app/services/document_service.py), [worker](../backend/app/services/document_processing.py), [indexing](../backend/app/rag/indexing_service.py).

## Luồng upload và indexing

```mermaid
flowchart TD
  Upload[PDF / DOC / DOCX upload] --> Authorize[Kiểm quyền + kích thước + loại tệp]
  Authorize --> Original[Lưu byte gốc và SHA-256]
  Original --> Queue[documents: UPLOADED / QUEUED]
  Queue --> Worker[Worker cục bộ hoặc chế độ đồng bộ]
  Worker --> Format{Định dạng}
  Format -->|PDF| PDF[PyMuPDF / PAGE gốc / OCR tùy chọn]
  Format -->|Word| Word[Đọc Word gốc / SEGMENT / structure cùng lượt đọc]
  PDF --> Clean[Clean whitespace]
  Word --> Clean
  Clean --> Chunk[Chunk không vượt trang hoặc đoạn]
  Chunk --> Embed[Embedding cùng model và dimension]
  Embed --> Store[Chroma + metadata SQL]
  Store --> Ready[READY]
  Worker -->|lỗi| Failed[FAILED / lỗi đã giới hạn]
  Failed -->|uploader hoặc ADMIN retry| Queue
```

`index_pdf` giữ interface cũ; `index_document` chọn loader PDF/Word và dùng chung clean/chunk/embed/store. `IndexingResult.page_count` đếm locator có text sau cleaning; với Word là số đoạn đóng góp, không phải số trang Word. Background processing mặc định bật ngoài test; FAILED chỉ retry tường minh.

PDF giữ số trang từ 1, trang không có text không bị đánh lại số. OCR là thành phần tùy chọn, có thể sai dấu/số/bảng. PDF.js search trong trình duyệt tìm lớp text của file; nội dung OCR riêng của backend chưa tự trở thành text layer của file PDF gốc. Viewer báo trang không có text thay vì khẳng định đã tìm cả nội dung ảnh.

## Word gốc và structure

[WordDocumentLoader](../backend/app/rag/word_document_loader.py) đọc DOCX XML theo thứ tự nội dung và DOC qua công cụ text cục bộ. RAG **không chuyển Word sang PDF**. Byte, tên, MIME và dung lượng gốc được giữ. Snapshot `word_source_segments` cố định text tại indexing, tránh việc đổi OCR/settings làm dịch citation cũ.

[WordStructureSidecar](../backend/app/rag/word_structure_schemas.py) phiên bản `word-structure-v1` được tạo cùng lượt trích xuất, ghim `source_sha256`, segment/paragraph anchor, heading path, table/row/cell, numbering, offsets và content hash. Offset là ký tự của văn bản trích xuất, không phải DOCX byte offset; physical `page_number` luôn null. Header/footer là auxiliary parts, không tự nhập vào evidence thân tài liệu. DOC legacy chỉ có khả năng structure được extractor xác nhận; không bịa heading hoặc grid.

[Content endpoint](../backend/app/api/v1/documents.py) yêu cầu quyền và READY, xác minh file gốc và structure/snapshot trước trả `/documents/{id}/content`; DTO có SHA-256 và optional structure. Legacy không có structure giữ NULL, không tự backfill/reindex. Sai hash hoặc snapshot không nhất quán trả lỗi.

## Viewer và fidelity

Word preview dùng LibreOffice tạo ảnh PNG có manifest/version; đây là bản dựng, chưa xác minh giống Microsoft Word. Original Word vẫn là file tải xuống. Search native Word dùng toàn bộ authorized extracted segments và snippet; không biến SEGMENT thành số trang PNG phỏng đoán. Bản xem HTML gần đúng chỉ mở khi người dùng chọn sau lỗi native preview.

Chưa có số đo extraction/citation accuracy trên nghiên cứu Word mới: **CHƯA CÓ DỮ LIỆU**. Unit/integration fixtures kiểm tra tính đúng của cơ chế; không thay thế đo trên tài liệu thực. Xem [CITATION_MECHANISM](CITATION_MECHANISM.md), [OCR_SETUP](OCR_SETUP.md), [WORD_PREVIEW_FIDELITY_DIAGNOSIS](WORD_PREVIEW_FIDELITY_DIAGNOSIS.md).
