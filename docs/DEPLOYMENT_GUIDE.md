# Hướng dẫn triển khai và nghiệm thu môi trường

Cập nhật: **2026-11-09**. Source có cấu hình host/Compose và backup tooling; **chưa xác minh public deployment, domain/TLS hoặc khả năng chịu tải của bản nâng cấp**. Chuỗi migration đã được diễn tập trên PostgreSQL 18.6 riêng; kiểm tra chỉ đọc database ứng dụng trả `connection refused`, nên chưa áp dụng vào dữ liệu thật. Các kết quả local/Docker lịch sử trong [DEPLOYMENT](DEPLOYMENT.md) giữ ngày/protocol gốc.

## Chuẩn bị

Backend yêu cầu Python 3.12; frontend theo [package.json](../frontend/package.json) và lockfile. PostgreSQL, persistent uploads/Chroma/research/model cache, công cụ Word preview và OCR tùy chọn là các dependency riêng. Python 3.12 local đã được khôi phục; PostgreSQL 18.6 và LibreOffice đã chạy với dữ liệu thử riêng ngày 09/11. Availability/configuration của database ứng dụng và máy đích vẫn cần kiểm tra riêng.

Đọc [backend README](../backend/README.md), [RUNBOOK](RUNBOOK.md), [PRODUCTION_CONFIGURATION](PRODUCTION_CONFIGURATION.md), [PUBLIC_DEPLOYMENT](PUBLIC_DEPLOYMENT.md). Cài dependency từ [requirements](../backend/requirements.txt) và kiểm bộ lock bằng [check_dependency_locks.py](../backend/scripts/check_dependency_locks.py) nếu môi trường dùng lock đã chuẩn bị; không mặc định một khoảng version tương đương lock bắc cầu.

## Cấu hình và khởi động

Tạo env riêng từ example khi chưa có; không ghi đè `.env` hiện hữu. Cấu hình `DATABASE_URL`, JWT secret đủ mạnh, CORS origin explicit, private persistent paths, local embedding model/cache và provider khi cần generation. Backend key không đi vào VITE variables. SMTP phải có host/from/TLS mode hợp lệ; verification mặc định tắt, chỉ bật sau khi kiểm chứng transport và link frontend.

Từ `backend/`, sau backup và xác nhận đúng database:

```bash
python -m alembic heads
python -m alembic current
python -m alembic upgrade head
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Từ `frontend/`, `npm ci`, `npm run typecheck`, `npm test`, `npm run build`; dùng SPA server/reverse proxy cho deployment, Vite dev chỉ phục vụ development. Các lệnh trên là runbook, không phải log chứng minh đã triển khai. Source head hiện có metadata session/Word/generation; không downgrade/reset DB ứng dụng để xử lý lỗi UI.

[Local Compose](../docker-compose.yml) và [production Compose](../docker-compose.production.yml) giữ services/volumes tách biệt; `docker compose --env-file .env.docker config --quiet` kiểm cấu hình mà không in secrets. Không dùng `down -v` với dữ liệu cần giữ. Một backend worker và shared filesystem theo kiến trúc hiện tại; không tăng replicas như thể queue/Chroma embedded đã phân tán.

Hai Compose đã truyền `QUALITY_JUDGE_*`, `EMAIL_VERIFICATION_*`, `AUTH_LOGIN_*` và `WORD_PREVIEW_*` vào backend. Đặt giá trị trong tệp env triển khai đang dùng; `backend/.env` không được đưa vào container. Judge và email verification mặc định tắt; bật verification bắt buộc cần SMTP và frontend origin hợp lệ. Word preview mặc định bật, cache có thể tạo lại sau khi thay container.

`AUTH_LOGIN_THROTTLE_DIRECTORY` mặc định `/app/data/uploads/.auth_limits`, nằm trong volume `upload_data`, quyền thư mục 0700/tệp state 0600. Nếu đổi đường dẫn, giữ nó trong volume bền vững và ngoài vùng public. Khi cập nhật container cũ, bộ đếm ở `/app/data/auth_limits` chưa được chuyển tự động; ngừng các backend đang ghi và sao chép state cũ vào vị trí mới nếu cần giữ cửa sổ giới hạn hiện hành. Không chép đè state mới đang hoạt động.

Head hiện tại là `d3f71a2c9b60`. Ba migration sau `a92d7ef403b1` bổ sung session/verification, Word structure và generation metadata. Downgrade `b7d23c1f90a4` từ chối nếu còn revocation không rỗng/bất thường; không xóa state để ép rollback. Ưu tiên sửa tiến hoặc khôi phục checkpoint đã được xem xét. [Script diễn tập](verification/master-upgrade-2026-11-09/migration_probe.py) chỉ nhận PostgreSQL cục bộ có database hậu tố `_test` và rỗng, kiểm tra dữ liệu mẫu qua upgrade/downgrade/re-upgrade.

## Backup và kiểm chứng

Backup đồng bộ PostgreSQL, uploads, Chroma và research runtime khi mọi writer đã dừng; model cache/credentials quản lý riêng. [BACKUP_RESTORE](BACKUP_RESTORE.md), [COMPOSE_BACKUP](COMPOSE_BACKUP.md), [backup CLI](../backend/scripts/backup_data.py) và [restore CLI](../backend/scripts/restore_data.py) yêu cầu restore vào DB/storage cô lập trước khi chuyển traffic. Không coi backup file tồn tại là restore thành công.

Kiểm `/health` chỉ liveness; xác minh DB/migration, auth logout, upload→READY, original download, PDF/Word content, citation, token permission và reader. Test SMTP cần thư nhận thật; LLM cần explicit scope và key của provider đã chọn. Ghi phần không đo là BLOCKED, không tạo generation hoặc receipt giả. [measure_performance](../backend/scripts/measure_performance.py) và [local load probe](../backend/scripts/measure_local_load.py) có timing scope riêng; chưa có benchmark mới thì không tuyên bố capacity.

## Điều kiện trước public release

TLS/domain thực, proxy trust, per-user/edge abuse limits, secret management, private filesystem permissions, dependency scan, Office sandbox, backup restore và load/quality/UAT cần chứng cứ tại môi trường đích. [SECURITY_REVIEW](SECURITY_REVIEW.md) và [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) ghi các khoảng trống hiện tại.
