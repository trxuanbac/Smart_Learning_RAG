# Rà soát bảo mật

Cập nhật: **2026-12-22**. Đây là rà soát source và test có phạm vi, không phải penetration test độc lập hoặc chứng nhận an toàn public deployment. SECURITY_CHECKLIST giữ checklist vận hành trước đó.

## Định danh và phiên

[security.py](../backend/app/core/security.py) dùng Argon2 cho mật khẩu và JWT HS256 có expiry, token version, JTI cho token mới. [get_current_user](../backend/app/api/dependencies.py) kiểm chữ ký/expiry, account active, version và token revocation. [AuthSessionService](../backend/app/services/auth_sessions.py) khóa user trước thay đổi; logout lưu **SHA-256 của đúng bearer token**, không token thô. Danh sách giới hạn 256; đầy live entries thì tăng token_version để không tái kích hoạt token đã revoke. Legacy revocation NULL vẫn tương thích. Logout-all và thay/reset password vô hiệu các token version cũ.

```mermaid
sequenceDiagram
  participant UI as Browser
  participant API as Auth API
  participant DB as User repository / SQL
  UI->>API: login(email,password)
  API->>API: HMAC fixed-window login limits
  API->>DB: Lookup active account / verify hash
  API-->>UI: JWT exp + version + JTI
  UI->>API: Protected request + bearer
  API->>DB: Check active/version/token SHA revocation
  API-->>UI: Authorized response
  UI->>API: POST logout
  API->>DB: Lock user; persist token SHA + expiry
  API-->>UI: 204
```

[LoginThrottle](../backend/app/services/login_throttle.py) dùng HMAC identity/IP, fixed window và FileLock trong thư mục private, giới hạn state/buckets; known/unknown email đi cùng chính sách. Khóa này phối hợp các process chung filesystem, không thay distributed edge protection. Không tin tùy ý `X-Forwarded-For` để bỏ qua giới hạn. API trả Retry-After khi đạt hạn mức.

Compose lưu throttle trong `/app/data/uploads/.auth_limits` thuộc volume bền vững. Migration `b7d23c1f90a4` từ chối downgrade khi có dữ liệu revocation không rỗng/bất thường, tránh làm sống lại token đã đăng xuất. Guard và bảo toàn legacy được kiểm bằng SQLite; diễn tập full-chain PostgreSQL 18.6 xác nhận lỗi rollback giữ nguyên schema/dữ liệu trong transaction.

## Email và Google

[Password recovery](../backend/app/services/password_recovery.py) và [email verification](../backend/app/services/email_verification.py) giữ token hash, expiry, cooldown, khóa row và single use. Verification dùng domain prefix `email-verification:` khi hash; URL token nằm trong fragment phía frontend. Response public dùng cùng đường đi; SMTP chạy background và không trả token/email secret. Default `EMAIL_VERIFICATION_ENABLED=false` và `EMAIL_VERIFICATION_REQUIRED=false`; bật bắt buộc cần SMTP hợp lệ, không âm thầm khóa legacy accounts khi nâng cấp. Google login kiểm credential/nonce/origin; không dùng Gemini API key để đăng nhập.

SMTP transport có TLS mode validation, timeout và template text/HTML. **Chưa có nghiệm thu nhận thư SMTP thật**; mock transport không chứng minh deliverability. Không ghi token, password, API key hoặc source text vào telemetry.

## Phân quyền và dữ liệu không tin cậy

- Tài liệu PRIVATE theo uploader/ADMIN; SUBJECT/PUBLIC theo contract. Hội thoại theo owner kể cả khi caller là ADMIN. Research/quality APIs require ADMIN; reviewer identity lấy từ auth.
- File upload qua validation/size limits và private storage; download/content kiểm quyền và integrity. Compose production tách LibreOffice vào dịch vụ không có mạng, giới hạn CPU, RAM và số tiến trình. Backend gửi từng tài liệu qua Unix socket và kiểm tra kích thước, thứ tự và thông tin ảnh. Các công việc dùng chung worker tuần tự. Bộ đọc XML DOCX vẫn chạy trong backend. Cần kiểm tra image thực tế trên máy đích.
- Prompt coi source là untrusted; Markdown frontend không thực thi HTML/ảnh remote. Citation chỉ mở source backend đã xác minh.
- Quality JSON/quotes/IDs được validate; private sidecar có fingerprint/revision và bounds. Dataset XLSX từ chối formulas/macros/external relationships; không thực thi nội dung file.
- Admin aggregates chỉ lấy cột cần đo, không export text hội thoại/feedback notes/email/identity. Unknown tokens/cost/semantic quality giữ NULL; telemetry allowlist và journal có retention giới hạn.

## Việc còn cần xác minh

Migration trên DB đích, TLS/domain, proxy trust, shared storage permissions, restore cô lập, dependency/CVE review, abuse/load test và Office isolation cần nghiệm thu vận hành riêng. Không có kết quả pentest hoặc public deployment mới. Auth targeted ngày 2026-11-04 ghi nhận 72 tests pass; full regression cuối đợt xem [TEST_REPORT](TEST_REPORT.md).
