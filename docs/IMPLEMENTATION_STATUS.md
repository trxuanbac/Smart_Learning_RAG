# Trạng thái thực hiện master prompt

Cập nhật **09/11/2026** sau khi đối chiếu mã nguồn và tiếp tục đợt nâng cấp ngày 01–05/11. Bản trạng thái ngày 01/11 trước đây chưa phản ánh các phần đã triển khai sau đó.

IMPLEMENTED = có mã nguồn; TESTED = đã chạy kiểm thử; VERIFIED = đã quan sát trong môi trường ghi rõ; BLOCKED = còn phụ thuộc ngoài. Kiểm thử fixture không phải kết quả nghiên cứu hoặc nghiệm thu người dùng thật.

| Phase | Trạng thái hiện tại | Bằng chứng/việc còn lại |
| --- | --- | --- |
| 0 | AUDIT_COMPLETED | Audit 01/11 là baseline lịch sử; lần tiếp tục phát hiện thiếu cấu hình Compose và bảo vệ rollback phiên |
| 1 | IMPLEMENTED / TESTED | Strict rubric, claim/evidence validation, judge opt-in, review có actor/revision/history, API/UI và CSV/JSON; dataset XLSX an toàn. Judge thật và người chấm độc lập chưa có |
| 2 | IMPLEMENTED / TESTED | Benchmark V2 offline vector/BM25/hybrid, gold metrics và provenance; web tiếp tục nhận báo cáo V1. Chưa có nghiên cứu V2 mới trên corpus thật |
| 3 | IMPLEMENTED / TESTED | Word structure/snapshot, heading/table/segment, Việt–Anh và LibreOffice thật trên tài liệu mẫu; chưa xác nhận khớp trang Microsoft Word |
| 4 | IMPLEMENTED / TESTED / VERIFIED_FIXTURES | PDF/Word search, vị trí đọc opt-in theo tài khoản/version và citation priority; nằm trong browser suite 211 passed ngày 08/11 |
| 5 | IMPLEMENTED / TESTED / VERIFIED_FIXTURES | Admin quality dashboard, SQL aggregates, provider telemetry và journal giới hạn; null khi chưa đo; không cấp quyền đọc hội thoại riêng |
| 6 | IMPLEMENTED / TESTED | Server logout/logout-all, throttle, verification/reset; Compose nhận đủ tùy chọn và giữ bộ đếm trong volume. Migration chặn rollback mất thu hồi phiên. SMTP nhận thư thật chưa kiểm chứng |
| 7 | IMPLEMENTED_TOOLING / BLOCKED_REAL_PARTICIPANTS | Có bộ nhiệm vụ và công cụ ghi nhận/xuất UAT; chưa có người tham gia hoặc kết quả thực |
| 8 | IMPLEMENTED / TESTED | Công cụ đo, lazy routes, dependency locks; full regression/build trong TEST_REPORT. Chưa đo tải tại môi trường đích |
| 9 | UPDATED / VERIFIED_ISOLATED | Đồng bộ hồ sơ; diễn tập PostgreSQL 18.6 nâng cấp, rollback an toàn, nâng cấp lại và alembic check đạt trên database tạm |

## Phần hoàn tất trong lần tiếp tục

- Nối 22 tùy chọn judge/email verification/login throttle/Word preview vào cả hai Compose và example. Bộ đếm dùng `/app/data/uploads/.auth_limits` trong volume hiện có, giữ qua lần tạo lại container.
- Chặn downgrade `b7d23c1f90a4` khi revocation không rỗng hoặc bất thường, tránh chấp nhận lại bearer token đã đăng xuất. Có kiểm thử RED → GREEN và dữ liệu legacy/Google-only.
- Kiểm chứng chuỗi migration giữ 8 bảng nghiệp vụ và dữ liệu mẫu cũ trên PostgreSQL riêng; schema khớp ORM. Không có migration mới và chưa áp dụng vào database ứng dụng.
- Cập nhật README, status/changelog, hướng dẫn triển khai, giới hạn và báo cáo kiểm thử. Xem [bằng chứng ngày 09/11](verification/master-upgrade-2026-11-09/PROGRESS.md), [TEST_REPORT](TEST_REPORT.md).

## Phụ thuộc ngoài còn lại

PostgreSQL ứng dụng trả `connection refused` khi kiểm tra chỉ đọc ngày 09/11; chưa xác định được revision thực và chưa triển khai vào dữ liệu người dùng. Cần khởi động đúng PostgreSQL, backup rồi chạy quy trình trong [DEPLOYMENT_GUIDE](DEPLOYMENT_GUIDE.md). SMTP nhận thư thật, generation/judge thật, duyệt học thuật độc lập, UAT và public deployment cần môi trường/dữ liệu/người tham gia tương ứng. Không tạo kết quả hoặc chữ ký thay thế.
