# Tải nhiều tài liệu và hỏi đáp trực tiếp trên Word

## Dùng trên web

Mở **Tài liệu** hoặc **Tài liệu cá nhân**, chọn **Tải tài liệu lên** rồi chọn nhiều `.pdf`, `.doc`, `.docx`. Có thể thêm/bỏ tệp trước khi gửi; mỗi đợt tối đa 20 tệp. Chọn phạm vi chia sẻ/môn học rồi bấm **Lưu … tài liệu**. Mỗi tệp được gửi riêng, tuần tự và vẫn tuân thủ quyền ADMIN, LECTURER, STUDENT.

Kết quả hiển thị theo từng tệp, thư viện cập nhật sau mỗi lần lưu. **Đã lưu** chưa đồng nghĩa `READY`; đợi xử lý xong trước khi hỏi đáp. Thử lại chỉ gửi tệp bị từ chối, không gửi lại tệp đã lưu. Khi mất phản hồi hoặc lỗi máy chủ khiến chưa biết tệp đã lưu hay chưa, hàng ghi **Chưa xác nhận** và đợt dừng trước tệp tiếp theo. Làm mới/kiểm tra thư viện trước khi chọn lại để tránh trùng; những hàng này không được tự động thử lại. Phạm vi được khóa khi đang gửi, đã có tệp được lưu hoặc chưa xác nhận. Đóng biểu mẫu để bắt đầu đợt khác.

## Giữ nguyên Word và đọc nội dung trực tiếp

**DOC/DOCX được lưu nguyên tên, định dạng và byte gốc; không chuyển sang PDF.** Ví dụ `Giáo trình.docx` vẫn là `Giáo trình.docx` khi tải xuống. Dung lượng tài khoản tính theo tệp gốc thực lưu; giới hạn mặc định 20 MB mỗi tệp (`MAX_UPLOAD_SIZE_MB`).

- DOCX: đọc XML trong tệp gốc theo thứ tự đoạn văn, hàng bảng; không cần LibreOffice.
- DOC: đọc văn bản qua LibreOffice cục bộ, chỉ tạo văn bản UTF-8 tạm để trích xuất, không tạo PDF. Tệp gốc không bị ghi lại.
- Văn bản được chuẩn hóa, chia đoạn, embedding và truy xuất qua các thành phần RAG hiện có. Chọn tiếng Việt/English cho câu trả lời như trước.

Bấm nguồn để mở trình đọc Word dạng văn bản, xem **Đoạn N** đang được dẫn và tải tệp gốc. Đây là bản xem văn bản, không phải trình biên tập Word hay bản tái hiện bố cục Microsoft Word. Word không có số trang vật lý ổn định khi chỉ trích xuất nội dung; các trích dẫn dùng số đoạn logic, bao gồm hàng bảng, bắt đầu từ 1. PDF vẫn dùng **Trang N** thật.

Tóm tắt toàn tài liệu hoặc chọn **Từ vị trí / Đến vị trí**: với PDF là số trang, với Word là số đoạn trong trình đọc nguồn. Lệnh mới là `Tóm tắt tài liệu từ vị trí 2 đến vị trí 5.`. Với phạm vi nhiều tài liệu, cùng giới hạn áp dụng riêng cho từng tài liệu; chú thích phạm vi phân biệt trang PDF và đoạn Word.

Parser ưu tiên văn bản thân tài liệu và bảng; chưa nhận dạng chữ trong ảnh nhúng hoặc bảo đảm mọi công thức, đối tượng, chú thích/định dạng đặc biệt. Tải tệp gốc để đối chiếu các phần đó. Tệp hỏng, có mật khẩu hoặc thành phần không được hỗ trợ được báo lỗi rõ ràng. Tài liệu đã lưu nhưng trích xuất/index lỗi có trạng thái `FAILED`, giữ tệp gốc để tải xuống hoặc thử xử lý lại.

**Tệp từng được bản cũ chuyển thành PDF cần tải lại bản DOC/DOCX gốc.** Không thể phục hồi byte Word từ PDF đã lưu. Hệ thống không tự đổi tên, xóa hoặc lập lại chỉ mục các PDF cũ.

## Cấu hình và API

```dotenv
WORD_DOCUMENTS_ENABLED=true
LIBREOFFICE_BINARY=
WORD_CONVERSION_TIMEOUT_SECONDS=60
```

`WORD_DOCUMENTS_ENABLED` bật/tắt nhận Word. `WORD_CONVERSION_ENABLED` cũ được giữ để tương thích cấu hình cũ, không điều khiển luồng upload mới và không kích hoạt chuyển PDF. `LIBREOFFICE_BINARY` và timeout chỉ cần cho DOC cũ: tìm trong PATH, bản portable `backend/data/tools/LibreOffice.app/Contents/MacOS/soffice` hoặc `/Applications`. Có thể cài từ [LibreOffice chính thức](https://www.libreoffice.org/download/download-libreoffice/). Máy hiện tại đã có runtime; app không được đóng gói trong ZIP nguồn. Dockerfile có LibreOffice Writer cho DOC và các Compose truyền cấu hình mới, cần build lại image khi triển khai bản này.

Giữ `POST /api/v1/documents` với một `file` mỗi request; `file_name`, `mime_type`, `file_size` phản ánh nguyên bản PDF/DOC/DOCX. `GET /api/v1/documents/{id}/file` trả đúng tệp gốc cùng quyền truy cập. Bổ sung `GET /api/v1/documents/{id}/content` cho Word READY, trả nội dung JSON không cache:

```json
{
  "document_id": "UUID",
  "document_name": "Giáo trình.docx",
  "location_type": "SEGMENT",
  "segments": [{"segment_number": 1, "text": "Nội dung đoạn gốc"}]
}
```

Domain schema `DocumentPage`, `DocumentChunk`, `RetrievedChunk` giữ nguyên. Trong Word, trường nội bộ `page_number` chứa vị trí đoạn; response nguồn tin nhắn có thêm `location_type: SEGMENT` để phân biệt với `PAGE`. `DocumentIndexingService.index_pdf` và `PDFDocumentLoader.load` vẫn chỉ xử lý PDF. Entry point bổ sung `index_document` chọn PDF hoặc Word và chia sẻ pipeline phía sau. Giữ nguyên tám bảng và enum. Đợt hoàn thiện mới bổ sung migration cho hash chống trùng, snapshot nguồn Word và phản hồi; xem [hướng dẫn cập nhật](GRADUATION_COMPLETION.md).

Nghiên cứu hiện đánh giá bằng tài liệu + trang PDF vật lý; Word không được đưa vào giao thức đó bằng cách giả số trang. Danh sách nguồn nghiên cứu giữ PDF-only và từ chối Word với giải thích rõ. Bộ Word có [quy trình đánh giá bổ sung theo đoạn](SUPPLEMENTAL_EVALUATION.md); chưa có nhãn thật hoặc điểm nghiên cứu mới.

## Kiểm chứng

Kiểm thử đọc DOC/DOCX thật kiểm tra Unicode, bảng, nguyên vẹn tệp gốc và không tạo PDF trong luồng mới. Kiểm thử API/index/quyền/tải xuống/hạn mức dùng dữ liệu cô lập; QA/tóm tắt dùng LLM giả lập. Ảnh giao diện dùng fixture tổng hợp. Mốc đọc Word trực tiếp này không gọi Gemini thật, không sửa dữ liệu/điểm nghiên cứu hoặc dựng lại luận văn/slide. Đợt hoàn thiện sau đó cập nhật tài liệu học thuật theo chức năng hiện tại, giữ số đo cũ. Xem [bằng chứng mốc đọc Word](verification/direct-word-2026-10-26/verification.json).

## Giữ nguyên bản tải lên

[Quy tắc hiện tại](ORIGINAL_DOCUMENT_FIDELITY.md): giữ nguyên byte/tên/định dạng; Word không chuyển PDF. Nguồn Word ưu tiên tải tệp gốc, phần trích xuất đóng mặc định và chỉ tải theo yêu cầu. Chưa xác minh trang vật lý Word trong web. Tải lại cùng tên và nội dung trong cùng scope mới được dùng lại; khác tên lưu riêng và tính quota. Checksum/kích thước không khớp sẽ bị chặn, không tự sửa tài liệu.
