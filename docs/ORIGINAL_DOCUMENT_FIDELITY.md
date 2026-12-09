# Giữ nguyên tài liệu tải lên

Yêu cầu của chủ dự án: **“tải lên như nào giữ nguyên như vậy, không đổi”**. PDF, DOC và DOCX được lưu/tải lại bằng tên, định dạng và byte gốc. Luồng tài liệu Word không chuyển sang PDF, không sửa nội dung, bảng, hình hoặc bố cục trong tệp.

## Cách sử dụng

Trong nguồn tham chiếu của hội thoại, mở nguồn Word để thấy **Tệp Word gốc** và **Tải Word gốc**. Từ31/10/2026, **Chi tiết tài liệu → Nội dung gốc** của ADMIN dùng [bản xem từng trang từ LibreOffice](NATIVE_WORD_PREVIEW.md) cho DOC/DOCX, không tạo PDF. Bản HTML/text cũ chỉ mở sau lựa chọn chủ động khi lỗi. Tải xuống rồi mở tệp trong ứng dụng soạn thảo để đối chiếu bố cục đầy đủ. Số trang bản xem do LibreOffice tính, **chưa được xác nhận trùng Microsoft Word**. Không coi một đoạn trích hoặc khối HTML là một trang nguồn.

Mục **Văn bản trích xuất dùng cho tìm kiếm** đóng mặc định, chỉ tải khi người dùng mở. Đây là phần text đã trích xuất để tìm nguồn, không phải bản sao bố cục đầy đủ; bảng/hình/header/footer/công thức có thể không thể hiện đầy đủ. Lỗi phần trích xuất có thể thử lại riêng và không khóa chức năng tải bản gốc. Mã đoạn chỉ dùng định vị phần text; không tự đổi thành Trang.

PDF tiếp tục hiển thị từ byte gốc bằng trình xem PDF. `page_number` là vị trí trang vật lý, bắt đầu từ1; bỏ trang không có text khỏi chỉ mục không làm dồn lại số các trang còn lại. OCR và cleaning phục vụ tìm kiếm, không ghi lại vào PDF gốc.

## Bảo vệ nguyên bản

Upload mới ghi SHA256 nội dung cùng kích thước. Trước tải xuống hoặc đọc Word, server kiểm quyền, đường dẫn trong kho, kích thước và checksum đã có. Tệp không khớp trả409, không tự sửa hoặc công bố là nguyên bản đã kiểm chứng. Bản ghi cũ thiếu checksum chỉ kiểm được kích thước khi đọc; không tự bổ sung digest hoặc tuyên bố đã xác thực từ lúc upload. Worker kiểm nguồn trước khi xóa dữ liệu cũ/lập chỉ mục và kiểm lại trước hoàn tất. Tệp thay đổi trước xử lý bị đánh dấu `FAILED`, giữ dữ liệu cũ để khôi phục; thay đổi trong xử lý làm dữ liệu mới bị dọn và không trở thành `READY`.

Tải trùng chỉ dùng lại khi **cùng tên gốc, cùng nội dung/MIME, người tải và phạm vi**. Cùng nội dung nhưng tên khác được lưu thành tài liệu riêng để giữ đúng tên mới, có tính quota như upload mới. Tên tệp chỉ loại phần đường dẫn do trình duyệt gửi, không tự đổi tên học liệu thành tên khác.

`GET /api/v1/documents/{id}/file` vẫn trả tệp gốc có xác thực và không cache. Word `/content` thêm metadata `fidelity: EXTRACTED_TEXT`, `physical_page_numbers_available: false`; các schema RAG, enum, tám bảng và API prefix giữ nguyên. Không migration, chuyển đổi tài liệu cũ, reindex tự động hoặc gọi Gemini trong thay đổi này.

## Giới hạn cần phân biệt

Giữ nguyên byte của tệp không đồng nghĩa trình duyệt đã hiển thị Word giống hoàn toàn ứng dụng gốc. Hệ thống giữ bản gốc và cung cấp bản xem PNG từng trang được dàn cục bộ bằng LibreOffice; **chưa xác minh khớp từng trang với Microsoft Word**. Không đánh dấu khả năng khớp Word là hoàn tất hoặc thay thế bằng số đoạn, số ký tự, số khối HTML, metadata số trang tổng hay ngắt trang lưu từ lần dàn trang trước. Trạng thái nghiên cứu/nhãn/điểm đã có tiếp tục giữ nguyên.

## Kiểm chứng kỹ thuật

[Bản ghi kiểm chứng](verification/original-fidelity-2026-10-26/verification.json): 1.642 backend, 350 frontend và 112 kiểm thử trình duyệt đạt; build/typecheck, Ruff, Prettier và 63/63 PROJECT CONTRACT đạt. Hai ca browser harness và một ca Docker backup tùy chọn bỏ qua. Các ca giữ byte/tên, phát hiện thay đổi trước/sau indexing, tải gốc độc lập với lỗi trích xuất và giữ số trang PDF đều được kiểm tra. Không dùng các con số này làm điểm nghiên cứu hoặc chứng nhận đúng trang Word.
