# Ghi nhận UAT thực tế

Chưa có người tham gia hoặc kết quả UAT được tạo trong đợt triển khai. Các fixture trong test chỉ dùng kiểm tra công cụ, không phải dữ liệu nghiên cứu.

`backend/scripts/uat.py` là công cụ offline cho người điều phối. Công cụ không truy cập database, tự thực hiện thao tác người dùng hoặc gọi Gemini/email. Chỉ nhập một kết quả sau khi quan sát nhiệm vụ thật; người điều phối chịu trách nhiệm về nguồn dữ liệu. Cần có sự đồng ý của người tham gia; không ghi mật khẩu, token, API key hoặc nội dung học tập riêng.

Chạy từ `backend` với Python đã cài dependencies:

```sh
python scripts/uat.py init --directory /private/path/to/new-study
python scripts/uat.py record --directory /private/path/to/new-study --input /private/path/to/observed-task.json
python scripts/uat.py export --directory /private/path/to/new-study --output-directory /private/path/to/new-export
```

Thư mục nghiên cứu và thư mục export phải mới. Một kết quả là một tệp JSON riêng, không ghi đè. Mỗi `session_id` chỉ thuộc một người và chỉ có một kết quả cho mỗi nhiệm vụ; dùng phiên mới khi thực hiện lại toàn bộ buổi thử. Giữ `.participant-key` riêng tư cùng nghiên cứu để mã xuất ổn định; mất khóa thì công cụ từ chối export.

Tệp đầu vào JSON có các trường sau; điền từ quan sát thật, không sao chép dữ liệu mẫu làm kết quả:

| Trường | Quy tắc |
| --- | --- |
| `session_id` | UUID của buổi thử |
| `participant_user_id` | UUID tài khoản thật, chỉ giữ trong bản ghi riêng tư |
| `task_id` | Một mã `UAT01`–`UAT17` ở bảng dưới |
| `test_date` | Ngày thử ISO `YYYY-MM-DD`, khớp ngày bắt đầu nhiệm vụ; vẫn cần với `SKIPPED` |
| `started_at`, `ended_at` | ISO 8601 có timezone; thời điểm kết thúc không trước bắt đầu |
| `status` | `COMPLETED`, `FAILED` hoặc `SKIPPED` |
| `error_types` | Mảng mã lỗi viết hoa, số hoặc `_`; có thể lặp khi cùng lỗi xảy ra nhiều lần |
| `assistance` | Boolean ghi nhận có trợ giúp |
| `feedback` | Nhận xét gốc, tối đa 4096 ký tự, có thể `null`; không đưa thông tin cá nhân không cần thiết |
| `satisfaction_score` | Số nguyên 1–5 do người tham gia cung cấp hoặc `null`; không tự quy đổi từ trạng thái hoàn thành |
| `observed_by_facilitator` | Phải là `true` sau khi người điều phối quan sát thật |

Với `SKIPPED`, thời điểm và điểm hài lòng phải là `null`, danh sách lỗi rỗng, `assistance=false`. Không coi nhiệm vụ bỏ qua là thất bại.

| Mã | Nhiệm vụ cần quan sát |
| --- | --- |
| UAT01 | Đăng ký tài khoản |
| UAT02 | Đăng nhập |
| UAT03 | Upload PDF |
| UAT04 | Upload DOCX |
| UAT05 | Mở Document Viewer |
| UAT06 | Tìm kiếm nội dung tài liệu |
| UAT07 | Hỏi bằng tiếng Việt |
| UAT08 | Hỏi bằng tiếng Anh |
| UAT09 | Hỏi tiếng Việt trên tài liệu tiếng Anh |
| UAT10 | Đối chiếu câu trả lời với nội dung nguồn |
| UAT11 | Bấm citation |
| UAT12 | Kiểm tra đúng vị trí nguồn |
| UAT13 | Hỏi thông tin không có trong tài liệu |
| UAT14 | Gửi phản hồi hữu ích/chưa hữu ích |
| UAT15 | Đóng rồi mở lại tài liệu |
| UAT16 | Kiểm tra khôi phục vị trí đọc |
| UAT17 | Khôi phục mật khẩu qua email thật |

Các mã này tách biệt với `U01`–`U07` của [phiếu bổ sung cũ](review/usability/tasks.md). Kết quả UAT17 cần email thực sự tới hộp thư; test SMTP cục bộ không phải kết quả nhiệm vụ đó. Ghi rõ cấu hình, mạng, model, cách tuyển và mức trợ giúp trong hồ sơ buổi thử riêng tư.

Export gồm `observations.csv` và `summary.json`. UUID người dùng và phiên được thay bằng HMAC có khóa riêng từng nghiên cứu; đây là mã giả danh, không bảo đảm chống tái nhận diện khi kết hợp dữ liệu ngoài. CSV chỉ giữ ngày thử và thời gian thực hiện, không giữ thời điểm chính xác hoặc phản hồi tự do. Nhận xét gốc chỉ ở bản ghi riêng tư; phải đọc, loại thông tin nhận diện và tổng hợp thủ công trước khi đưa vào báo cáo.

Tỷ lệ hoàn thành/thất bại có mẫu số `COMPLETED + FAILED`; `SKIPPED` được đếm riêng. Thời gian hoàn thành trung bình chỉ dùng nhiệm vụ `COMPLETED`. Điểm hài lòng chỉ dùng điểm đã cung cấp; mã lỗi được đếm theo số lần ghi nhận. Mọi chỉ số có mẫu số và giữ `null` khi chưa có dữ liệu. Công cụ không suy ra correctness của câu trả lời, độ đúng citation, tính đại diện của mẫu hoặc phê duyệt độc lập từ trạng thái hoàn thành nhiệm vụ.
