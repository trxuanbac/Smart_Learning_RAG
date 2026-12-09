# Tài khoản và khôi phục mật khẩu

Mở **Tài khoản** từ thanh điều hướng của cả ba vai trò để sửa họ tên, xem phương thức đăng nhập và đổi mật khẩu. Email và vai trò không được sửa qua trang này. Đổi mật khẩu cần mật khẩu hiện tại; thành công sẽ thu hồi các phiên cũ và yêu cầu đăng nhập lại. Tài khoản chỉ đăng nhập Google tiếp tục dùng Google, không được tự đặt mật khẩu bằng luồng thiếu bằng chứng sở hữu.

## Trạng thái hiện tại

Chủ dự án chưa có SMTP. Mã nguồn đã chuẩn bị luồng quên/đặt lại mật khẩu, nhưng tính năng gửi thư **chưa bật và chưa được kiểm chứng bằng email thật**. Trang quên mật khẩu hiển thị trạng thái chưa cấu hình. Không có thông báo giả rằng thư đã được gửi. Google OAuth Client ID và Gemini API key không phải thông tin SMTP.

## Cấu hình khi có dịch vụ gửi thư

Giữ nguyên `backend/.env` đang dùng và thêm các biến sau. Điền thông tin thật trực tiếp trong file riêng; không gửi mật khẩu lên chat hoặc commit file này.

```dotenv
SMTP_HOST=
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM_EMAIL=
SMTP_STARTTLS=true
SMTP_SSL=false
SMTP_TIMEOUT_SECONDS=10
FRONTEND_BASE_URL=http://localhost:5173
PASSWORD_RESET_TOKEN_MINUTES=30
PASSWORD_RESET_COOLDOWN_SECONDS=60
```

`SMTP_FROM_EMAIL` là địa chỉ người gửi đã được dịch vụ chấp nhận. Username và password phải cùng được điền hoặc cùng để trống với relay được cấp quyền riêng. Với SMTP qua TLS ngay từ lúc kết nối, dùng cổng do nhà cung cấp chỉ định (thường 465), `SMTP_SSL=true`, `SMTP_STARTTLS=false`. Không bật cả hai chế độ. Production bắt buộc kết nối SMTP mã hóa và `FRONTEND_BASE_URL` là HTTPS origin của frontend, đồng thời nằm trong danh sách CORS. Không thêm đường dẫn hoặc lấy origin từ dữ liệu người gửi yêu cầu.

Khởi động lại backend sau cấu hình. Với Docker development, điền các biến vào `.env.docker`; với Compose production dùng file private của bản triển khai. Compose production tự đặt frontend origin từ `PUBLIC_DOMAIN`. Các file `.env*.example` chỉ là mẫu, không chứa bí mật.

## Kiểm tra sau cấu hình

1. Gọi `GET /api/v1/auth/recovery/config`; `enabled: true` chỉ xác nhận đủ cấu hình, chưa chứng minh SMTP hoạt động.
2. Dùng tài khoản email/mật khẩu của chính mình, mở **Quên mật khẩu** và gửi một yêu cầu.
3. Kiểm tra hộp thư, mở link trên đúng website, đặt mật khẩu mới; link dùng một lần và hết hạn theo cấu hình.
4. Xác nhận mật khẩu cũ và phiên cũ không còn dùng được; đăng nhập bằng mật khẩu mới.

Khi đã cấu hình, API trả cùng HTTP202 cho mọi email hợp lệ; giao diện diễn đạt có điều kiện để tránh lộ email đã đăng ký. Không xem HTTP202 là xác nhận thư đã đến. Token ngẫu nhiên chỉ xuất hiện trong email; database lưu hash SHA256. Link dùng fragment `#token=...` và frontend xóa token khỏi thanh địa chỉ ngay khi đọc. Không chép URL thật vào báo cáo.

Tác vụ gửi thư hiện chạy nền trong tiến trình API, dùng session database riêng; có timeout và thời gian chờ giữa hai yêu cầu. Restart có thể làm mất tác vụ chưa xong; người dùng yêu cầu lại sau thời gian chờ. Khi triển khai quy mô lớn mới cần hàng đợi bền và chống lạm dụng theo tài khoản ở mức cao hơn. Chưa có bài kiểm tra giao nhận email thật trong đợt nâng cấp này.

## Migration

Revision `c4f8a1d92e70` sau `8b13f6a29c40` chỉ thêm bốn cột vào `users`; vẫn đúng tám bảng nghiệp vụ. Sao lưu khi API/worker đã dừng, chạy `alembic upgrade head` rồi khởi động lại. Không downgrade sau khi đã thu hồi phiên: migration từ chối để tránh làm sống lại token cũ. Xem [sao lưu/khôi phục](BACKUP_RESTORE.md).
