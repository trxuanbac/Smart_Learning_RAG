# Đọc tài liệu và trả lời bằng tiếng Việt hoặc English

Ứng dụng đọc văn bản PDF tiếng Anh và tiếng Việt, đồng thời cho phép chọn ngôn ngữ của câu trả lời. Nguồn PDF không cần dịch trước. Cấu hình embedding hiện tại là `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`; không đổi model hoặc lập lại chỉ mục trong nâng cấp này.

## Sử dụng trên web

1. Tải PDF trong phạm vi được phép và chờ trạng thái `READY`.
2. Mở hội thoại theo PDF hoặc môn học.
3. Chọn **Ngôn ngữ trả lời → Tiếng Việt / English** phía trên ô nhập; mặc định là tiếng Việt.
4. Nhập câu hỏi bằng tiếng Việt hoặc tiếng Anh, rồi gửi. Có thể hỏi “What is a primary key?” và chọn tiếng Việt để yêu cầu giải thích bằng tiếng Việt từ tài liệu tiếng Anh.
5. Nút **Tóm tắt tài liệu** và thao tác tóm tắt theo trang cũng dùng lựa chọn hiện tại.

Thay đổi lựa chọn chỉ áp dụng cho lượt gửi tiếp theo, không tự gửi câu hỏi hay dịch lại lịch sử. Muốn có một câu trả lời khác bằng tiếng Việt, chọn **Tiếng Việt** rồi gửi lại câu hỏi. Lượt gửi đó dùng hạn mức và API như một câu hỏi thông thường. Lựa chọn bị khóa khi đang xử lý hoặc đối chiếu lịch sử; được đặt lại về tiếng Việt khi mở một hội thoại khác hoặc tải lại trang.

Tên PDF, đoạn trích và số trang giữ nguyên từ nguồn, kể cả khi câu trả lời được diễn đạt bằng ngôn ngữ khác. Giao diện và các thông báo thao tác vẫn bằng tiếng Việt. Khi cần tóm tắt toàn bộ phạm vi, dùng nút tóm tắt hoặc bộ chọn trang; câu tự do như “Summarize this document in English” chưa thuộc bộ lệnh tóm tắt có giới hạn và có thể đi qua luồng hỏi đáp thông thường.

## API và RAG core

Endpoint hiện có `POST /api/v1/conversations/{conversation_id}/messages` nhận thêm trường tùy chọn, cho cả JSON và streaming qua header `Accept: text/event-stream`:

```json
{
  "content": "What is a primary key?",
  "answer_language": "en"
}
```

`answer_language` chỉ nhận `vi` hoặc `en`. Bỏ trường này giữ mặc định `vi`; giá trị khác trả HTTP 422 trước khi tạo tin nhắn. Không có thay đổi bảng hoặc migration. `RAGService.ask()`/`stream()` và `DocumentSummaryService.summarize()` nhận cùng tham số dạng keyword. Câu hỏi gốc và văn bản nguồn không được dịch hoặc sửa trước khi lưu/truy xuất.

Ngôn ngữ được truyền vào prompt hệ thống, hướng dẫn phục hồi trích dẫn, thông báo thiếu thông tin và các bước tóm tắt dài. Liên kết `source:chunk_id` vẫn được kiểm tra với đúng context và quyền truy cập. Kiểm tra trích dẫn xác nhận danh tính nguồn, không chứng minh từng khẳng định là đúng.

## Giới hạn và kiểm chứng

PDF scan cần OCR được bật và có tài nguyên `vie+eng` theo [OCR_SETUP](OCR_SETUP.md). Việc bật cấu hình không tự xử lý lại PDF cũ; ảnh, bảng và sơ đồ vẫn cần kiểm chứng. Khả năng tìm đúng đoạn khi hỏi chéo ngôn ngữ phụ thuộc embedding và nội dung; chưa có benchmark chéo ngôn ngữ mới trong luận văn.

Kiểm thử sử dụng provider và tài liệu cô lập để xác nhận luồng ngôn ngữ, JSON/SSE, từ chối, tóm tắt và bảo toàn nguồn. Ảnh giao diện dùng fixture tổng hợp. **Không gọi Gemini thật hoặc tạo số liệu nghiên cứu mới** trong đợt này. Xem [bằng chứng kiểm tra](verification/answer-language-2026-10-25/verification.json).
