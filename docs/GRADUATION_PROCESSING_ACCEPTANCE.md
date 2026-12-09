# Nghiệm thu xử lý nền và phục hồi — 22–23/10/2026

Đây là bằng chứng phần mềm của đợt hoàn thiện sau OCR/streaming/hybrid. Không có lượt gọi Gemini/OpenAI hoặc số đo nghiên cứu chất lượng mới. Tên miền, class, enum, tám bảng, prefix `/api/v1` và collection `document_chunks` giữ nguyên.

## Hành vi hiện tại

- POST `/api/v1/documents` vẫn trả 201. Khi bật worker, PDF được lưu bền trước, response là UPLOADED/QUEUED; request không chờ nạp model hay indexing.
- Worker cục bộ đọc hàng đợi từ chính bảng documents, dùng session riêng và lock trên storage. Các bước thực: CLEANUP, LOADING, OCR nếu bật, CLEANING, CHUNKING, EMBEDDING, STORING, READY hoặc FAILED. Không có phần trăm giả.
- Migration `67ad48c12ef0` thêm processing_stage, processing_error và processing_attempts; READY cũ giữ nguyên, không reindex. Pipeline index_pdf và domain schema giữ nguyên; callback tiến độ là keyword constructor tùy chọn.
- POST `/api/v1/documents/{id}/retry` trả 200, chỉ chủ tài liệu hoặc ADMIN được thử lại FAILED. Các trạng thái khác trả 409. Không tự động thử lại FAILED hoặc lập lại chỉ mục READY.
- Khởi động lại khôi phục UPLOADED/PROCESSING từ PDF gốc, dọn vector/chunk ghi dở trước khi làm lại. Lock ngăn worker trùng và xóa/retry khi đang xử lý. Trước xóa vector, lưu PROCESSING; PDF được giữ đến khi SQL xóa commit để không để READY trỏ tới vector đã mất.
- Giao diện tự cập nhật các ID đang xử lý, giữ bộ lọc và dữ liệu khi lỗi tạm thời, tối đa bốn request cùng lúc, bỏ tài liệu không còn quyền/đã xóa và dừng polling khi ẩn tab, rời trang hoặc đã kết thúc. Retry và hỏi đáp tuân thủ quyền/trạng thái.

Cấu hình: DOCUMENT_PROCESSING_ENABLED tự bật ngoài APP_ENV=test nếu chưa chỉ định; đặt false để dùng chế độ đồng bộ tương thích. DOCUMENT_PROCESSING_POLL_SECONDS mặc định 1 giây trong Settings (Compose 2 giây), DOCUMENT_PROCESSING_SHUTDOWN_SECONDS mặc định 30 giây. Worker dùng một coordinator cục bộ và shared local storage; không có bảo đảm đa host hoặc transaction chung SQL/PDF/Chroma.

## Kiểm chứng

Ngày 23/10: 1.055 kiểm thử backend đạt, 603 cảnh báo deprecation từ thư viện; 110 kiểm thử frontend/16 file đạt; TypeScript/Vite build đạt. Bộ fixture E2E hiện tại đạt 28, hai ca harness backend tùy chọn bỏ qua. Ruff, dependency và 63/63 mục hợp đồng đạt. Kiểm thử có hồi quy cho session, restart, SQL outage, BaseException tại ranh giới xóa, partial-vector cleanup, archive độc hại, stale polling và timeout/cancel.

HTTP thật trên local và project Docker cô lập xác nhận upload QUEUED rồi READY, PDF tải về đúng byte, retry READY trả 409, PDF lỗi FAILED, thử lại tăng attempts và dọn các PDF tổng hợp sau kiểm tra. Docker dùng model BoW fixture sáu chiều, local dùng đúng model multilingual hiện có; không dùng các câu hỏi nghiên cứu hoặc gọi LLM. Tốc độ upload đơn lẻ là quan sát vận hành, không phải benchmark chất lượng hay tải.

Proxy trước sửa dùng chung 60 request/phút cho toàn API, khiến 30 GET với bốn client có 10 response 429. Sau sửa, cùng lượt kiểm tra có 30/30 response 200. GET/HEAD/OPTIONS dùng ngân sách 10 request/giây, burst 40; các thao tác ghi giữ 60 request/phút, burst 20. Đây vẫn là giới hạn theo IP, không phải quota theo người dùng hoặc khả năng phục vụ số tài liệu không giới hạn.

Smoke Docker gồm 50 GET danh sách đã xác thực, mười client worker được điều tiết tối đa khoảng 6,7 request/giây: tất cả response 200. Đây là smoke đọc metadata trên một máy, không đo chat/generation, tải cực đại hoặc độ sẵn sàng production. Bộ Docker ba container được build/chạy thật, gồm PostgreSQL18, backend Python3.12 và frontend Nginx. Favicon trong container được đối chiếu với SVG của web.

Docker còn được dừng rồi khởi động lại với một tài liệu PROCESSING tổng hợp có một chunk SQL và vector ghi dở. Worker phục hồi thành READY, attempts tăng từ 1 lên 2; chunk dở bị xóa, tập chunk ID SQL/Chroma khớp và tài liệu thử đã được dọn. Đây là kiểm tra restart trên trạng thái chuẩn bị có kiểm soát, không phải ghi nhận một sự cố production.

## Sao lưu và tài nguyên

[Công cụ backup/restore](BACKUP_RESTORE.md) đã tạo archive riêng tư 39.463.240 byte khi các writer dừng. Restore vào database/thư mục trống riêng: tám bảng khớp số dòng, hai PDF khớp hash, file_path được chuyển sang nơi mới. Ngày 23/10 kiểm tra đủ 97 filesystem payload trước khi mở Chroma; Chroma khôi phục truy vấn được 115 chunk, dimension 384. Việc mở Chroma có thể cập nhật SQLite, vì vậy hash file được đối chiếu trước khi khởi động client phục hồi.

Cache local bị thiếu file model.safetensors trong lúc nghiệm thu. Chỉ tài nguyên này được tải lại từ đúng revision e8f8c211226b894fcb81acc59f3b34ba3efd5f42 và xác minh 470.641.600 byte, SHA-256 eaa086f0ffee582aeb45b36e34cdd1fe2d6de2bef61f8a559a1bbc9bd955917b; chín file fingerprint khác không đổi. Không đổi model, không reindex tài liệu gốc và không hồi tố fingerprint thành bằng chứng model đã dùng tại benchmark cũ.

Log, cấu hình không bí mật, hash mã và kết quả thực nằm trong [hồ sơ kiểm chứng](research/processing_reliability_verification.json). Backup, database khôi phục, PDF tổng hợp và model weights nằm trong backend/data, không đưa vào ZIP nguồn. [Checkpoint mã trước thay đổi](submission/source-before-processing-upgrade-2026-10-22.zip) phục vụ đối chiếu, không phải runtime độc lập.

Phần generation/OOS, duyệt nhãn độc lập và định dạng theo mẫu trường vẫn cần hoàn tất riêng. Các kết quả V1/V2 và protocol gốc không được sửa bởi đợt hoàn thiện này.
