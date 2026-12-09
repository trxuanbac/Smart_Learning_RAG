# Security checklist

Audit 2026-10-17: **PARTIAL** cho khả năng triển khai công khai; các policy ứng dụng bên dưới có kiểm thử. Không phải chứng nhận penetration test.

| Hạng mục | Trạng thái | Bằng chứng / giới hạn |
| --- | --- | --- |
| Password hashing | PASS | Argon2id, fresh salt, hash không ra response; password request SecretStr |
| JWT | PASS | HS256 allowlist, exp/iat/sub/iss/aud bắt buộc; secret>=32; expired/forged bị401 |
| Disabled account / role | PASS | Đọc user/status/role từ DB mỗi request, không tin role frontend hoặc JWT |
| Public register | PASS | Luôn STUDENT, role extra bị422, email normalized/unique |
| Admin authorization | PASS | User/catalog writes ADMIN; bảo vệ admin hoạt động cuối cùng bằng DB lock |
| PRIVATE PDF | PASS | Owner/ADMIN đọc; owner/ADMIN xóa; direct API student/lecturer khác bị403 |
| Conversation ownership | PASS | Chỉ chủ hội thoại, kể cả ADMIN không ngoại lệ |
| Subject retrieval isolation | PASS | Chỉ đúng subject, shared visibility, READY; có test hai PDF và nguồn bị loại |
| Source history / PDF opening | PASS | Source backend/SQL, endpoint Bearer, no-store; blob URL được revoke |
| Filename/path | PASS | UUID stored file, chỉ basename display, reject control characters, safe_path under upload root |
| PDF format/size/MIME | PASS | Extension/header/actual PyMuPDF PDF, empty/invalid/password/oversize errors; cleanup và FAILED |
| SQL injection / errors | PASS | ORM/parameter binding; engine hide_parameters; HTTP không trả SQL traceback/password input |
| CORS | PASS | Origin allowlist; production startup đòi explicit HTTPS; không dùng credential wildcard |
| Secrets in source/image | PASS | .env ignored, SecretStr, Docker COPY selective/.dockerignore; ví dụ secrets rỗng, fixtures chỉ test |
| Prompt/key logging | PASS | Provider không log prompts/key/API raw error; app log counts/IDs, SDK APIError bị wrap |
| Context / LLM budget | PASS | Bounded question/top_k/evidence/output/timeout/retries từ config |
| Abuse limits before upload parsing | PARTIAL | Nginx22MB/request và60req/min/IP burst20 đã viết; chưa chạy Nginx container; direct uvicorn không rate limit |
| Prompt injection / answer grounding | PARTIAL | System instruction+JSON untrusted context, không thể chứng minh LLM tuyệt đối bám nguồn; cần đánh giá thật |
| HTTPS / backups / deployment | PARTIAL | Cần TLS reverse proxy, backup đồng bộ SQL/uploads/Chroma, runtime Docker chưa xác nhận |
| Dependency vulnerability scan | PARTIAL | pip check/lint/build không thay thế CVE scan, chưa audit advisories toàn bộ dependency |
| File malware / PDF sandbox | PARTIAL | Chưa antivirus/sandbox worker, chỉ nhận PDF có kiểm tra định dạng; không chạy mã trong PDF ở backend |
| Log access/retention | PARTIAL | Tracebacks server có thể chứa thông tin lỗi; cần hạn chế quyền/log retention; không bật prompt debug ở production |

Không có password/API key production hard-code. Các password trong unit/browser fixtures được đánh dấu test-only và không đưa vào app/seed runtime. .env hiện tại của người dùng được giữ nguyên, không in nội dung. Repo chưa có .git nên chưa có Git history để quét; .gitignore và Docker context exclusions đã kiểm tra, cần quét lại history khi publish.

Production startup fail nếu thiếu DB password phù hợp, JWT ngắn, CORS không HTTPS/explicit hoặc còn DEV_SEED_PASSWORD. OpenAI key chưa cấu hình nên generation thật vẫn chờ người vận hành. Không bypass auth để demo và không cấu hình mock LLM trong runtime ứng dụng.
