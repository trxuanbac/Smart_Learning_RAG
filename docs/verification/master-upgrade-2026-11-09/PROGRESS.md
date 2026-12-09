# Tiếp tục nghiệm thu nâng cấp ngày 09/11/2026

Phạm vi kế thừa: `docs/superpowers/plans/2026-11-01-master-upgrade.md`.
Mã chức năng đã tồn tại; trạng thái ngày 01/11 chưa được cập nhật sau các đợt 04–05/11.

- Frontend ngày 08/11: 546 unit tests và production build đạt.
- Browser ngày 08/11: 211 passed, 2 skipped; chạy trên bản sao source/fixtures, không ghi đè ảnh lịch sử. Log gốc: `/private/tmp/smart-learning-frontend-audit-qq50yacx/browser.log`.
- Backend ngày 08/11 trong sandbox: 1933 passed, 4 failed, 15 skipped. Bốn lỗi thuộc LibreOffice; 5 ca liên quan chạy lại ngoài sandbox ngày 09/11 đều đạt. Không cộng hai lần chạy thành một full suite.
- Đang bổ sung cấu hình Compose cho judge, email verification, login throttle và Word preview; kiểm thử giá trị cấu hình thực khi render Compose.
- Đang sửa downgrade migration tài khoản để không làm mất trạng thái phiên đã thu hồi; kiểm thử bảo toàn dữ liệu cũ.
- Đang kiểm chứng toàn bộ migration bằng PostgreSQL 18.6 trong cụm tạm riêng. Không cập nhật database ứng dụng.
- Cần hoàn tất full regression trên mã cuối, cập nhật status/changelog/test report và ghi rõ phụ thuộc ngoài.

Không gọi provider/SMTP thật, không tạo kết quả nghiên cứu hoặc UAT, không sửa `.env` hay dữ liệu người dùng. Thư mục này chỉ chứa script/log nghiệm thu với dữ liệu tổng hợp.
