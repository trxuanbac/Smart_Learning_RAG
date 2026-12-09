# Changelog các thay đổi theo master prompt

## 09/11/2026 — Hoàn tất cấu hình và nghiệm thu phần mềm

- Đối chiếu các module đã triển khai ngày 01–05/11, cập nhật trạng thái còn ghi PLANNED/IN_PROGRESS từ baseline.
- Truyền đủ 22 tùy chọn quality judge, email verification, login throttle và Word preview qua Compose local/production; cập nhật hai example.
- Giữ bộ đếm throttle trong thư mục private của volume upload qua lần tạo lại container.
- Chặn downgrade migration tài khoản làm mất trạng thái phiên đã thu hồi. Thêm kiểm thử legacy/Google-only, unique verification token và rollback an toàn.
- Diễn tập chuỗi migration trên PostgreSQL 18.6 riêng: 8 bảng nghiệp vụ, dữ liệu cũ được giữ và schema khớp ORM.
- Frontend 546 tests và build đạt; browser ngày 08/11 có 211 passed/2 skipped. Kết quả full backend cuối cùng ở [TEST_REPORT](TEST_REPORT.md).
- Database ứng dụng chưa kết nối được; chưa triển khai/migrate dữ liệu thật hoặc gọi provider/SMTP. Giới hạn nghiên cứu/UAT vẫn được ghi rõ.

## 01/11/2026 — Phase0

- Đọc pipeline/API/DB/auth/Word/PDF/retrieval/Gemini/evaluation/frontend/deployment thực tế.
- Tạo PROJECT_AUDIT, TECHNICAL_GAPS, IMPLEMENTATION_ROADMAP, ARCHITECTURE_OVERVIEW, TEST_STRATEGY và IMPLEMENTATION_STATUS.
- Baselinefrontend468tests và build đạt; backend1687passed/5failed/6skipped trong sandbox, runtime recheck6/6pass ngoài sandbox.
- Bảo vệ155tệp nghiên cứu/uploads/env bằng manifest riêng, backupsource và230ảnh lịch sử.
- Chưa sửa nghiệp vụ, migration, dataset, index hoặc cấu hình bí mật trong Phase0.
