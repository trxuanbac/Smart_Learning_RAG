# Nâng cấp không gian học tập — 24/10/2026

Đợt này bổ sung chức năng phần mềm theo PROJECT CONTRACT, giữ nguyên các interface RAG, schema CSV, tám bảng và dữ liệu học liệu. Không triển khai public, không gửi email thật và không chạy Gemini/OpenAI hoặc thực nghiệm mới.

| Phần | Cách sử dụng và giới hạn |
| --- | --- |
| Tài khoản | Mở **Tài khoản** để sửa họ tên, xem Google/mật khẩu, đổi mật khẩu và thu hồi phiên. SMTP chưa có nên quên mật khẩu hiển thị chưa cấu hình. Xem [cấu hình khôi phục](ACCOUNT_RECOVERY_SETUP.md). |
| Lịch sử | Tìm tên hội thoại, lọc phạm vi, chuyển trang; menu từng hội thoại cho đổi tên hoặc xuất Markdown/JSON. Máy chủ kiểm tra chủ sở hữu cho cả đọc, đổi tên và xuất. Bản xuất là dữ liệu cá nhân, người dùng tự quản lý. |
| Thư viện | Tìm tài liệu trên server, kết hợp bộ lọc và phân trang. Tổng số là số tài liệu được phép xem sau lọc, không phải độ dài trang đang tải. Tiến độ upload/retry vẫn được theo dõi khi tài liệu ra khỏi trang hiện tại. |
| Đối chiếu PDF | Bấm trích dẫn hoặc **Xem nguồn**: máy tính mở khung bên phải, điện thoại mở hộp đọc. Có số trang vật lý, chuyển trang và phóng to/thu nhỏ. File tải qua API có xác thực, PDF.js xử lý ngay trên trình duyệt. |
| Đánh dấu | Chỉ đánh dấu các dòng có đoạn văn khớp duy nhất trong lớp text của đúng trang. Có thể đánh dấu cả dòng chứa một phần trích dẫn. Nội dung OCR/scan, văn bản xoay, đoạn không khớp hoặc xuất hiện nhiều lần có thể chưa được đánh dấu; giao diện nói rõ để người đọc tự đối chiếu. Khớp chữ không tự chứng minh câu trả lời đúng. |
| Sao chép | **Sao chép** lưu câu trả lời và tên tài liệu/trang nguồn vào clipboard. Chỉ báo thành công khi trình duyệt xác nhận; lỗi quyền clipboard được hiển thị. |
| Tóm tắt | Nút cũ vẫn dùng toàn phạm vi. **Chọn trang để tóm tắt** cho phép chọn từ–đến theo số trang PDF, bao gồm trang bìa. Cùng khoảng trang áp dụng cho từng tài liệu đã chọn. Trang thiếu text hoặc vượt giới hạn sẽ báo lỗi rõ ràng. |
| Tài liệu dài | Xử lý từng nhóm trang rồi tổng hợp; kiểm tra nguồn ở các bước và chỉ lưu kết quả cuối hợp lệ. Có giới hạn ký tự, số nhóm, số nguồn và đầu ra. Có thể cần nhiều lượt gọi provider; đợt này chỉ kiểm thử bằng fixtures. Xem [thiết kế tóm tắt dài](LONG_DOCUMENT_SUMMARIES.md). |
| Chuẩn bị nghiên cứu | Có bản nháp nguồn phụ trợ gắn SHA256 với CSV V2, validator và hàm tính coverage riêng. Bản nháp chưa được người có chuyên môn duyệt, không tạo điểm nghiên cứu. Xem [phần cần chốt học thuật](ACADEMIC_READINESS.md). |

## API bổ sung tương thích

Các route mới vẫn dưới `/api/v1`: `GET /auth/account`, `PATCH /auth/me`, `POST /auth/change-password`, `GET /auth/recovery/config`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `PATCH /conversations/{id}`. Schema đăng nhập và `UserResponse` cũ giữ nguyên.

`GET /documents` và `GET /conversations` tiếp tục trả mảng. Thêm tìm kiếm `q`, các tham số phân trang hiện có và header `X-Total-Count`; CORS cho phép frontend đọc header này. Tìm kiếm literal không coi `%`/`_` là ký tự đại diện SQL. Quyền truy cập được áp dụng trước khi tính tổng.

## Bằng chứng kiểm tra

Xem [nghiệm thu có số kiểm thử thực](verification/learning-workspace-2026-10-24/verification.json). Các screenshot dùng tài khoản, câu trả lời và PDF tổng hợp để kiểm tra giao diện; không phải đầu ra nghiên cứu. Backend cục bộ đã được sao lưu, diễn tập khôi phục/migration trên PostgreSQL riêng rồi mới nâng cấp. So khớp toàn bộ trường cũ của tám bảng trước/sau xác nhận giữ nguyên dữ liệu.

Kết quả retrieval V1 và các giới hạn học thuật vẫn như [RESEARCH_RESULTS](RESEARCH_RESULTS.md). Không dùng số ca test để suy ra độ chính xác RAG hoặc điểm tốt nghiệp. Bộ Word/PDF/PowerPoint giữ bản trước nâng cấp; các tài liệu phần mềm ở đây mô tả chức năng mới.
