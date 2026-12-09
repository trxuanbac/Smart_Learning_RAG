# Deployment preparation

Cập nhật chuẩn bị production ngày 23/10/2026: xem [PUBLIC_DEPLOYMENT](PUBLIC_DEPLOYMENT.md) cho luồng đưa lên Internet, [PRODUCTION_CONFIGURATION](PRODUCTION_CONFIGURATION.md) cho Compose/Caddy/Nginx riêng và [COMPOSE_BACKUP](COMPOSE_BACKUP.md) cho backup volume Docker thực. Bộ mới được chuẩn bị/kiểm tra cục bộ; chưa có deployment public, chứng chỉ cho tên miền thật hay nghiệm thu tải.

Trước đợt kiểm chứng Docker ngày 22/10/2026, trạng thái PARTIAL chỉ phản ánh Dockerfiles/Compose config đạt trong khi daemon chưa chạy. Cập nhật ngày 22/10/2026: Docker daemon 29.1.3 đã hoạt động và project Compose cô lập có ba container Healthy với model fixture BoW, không cấu hình key LLM. Ngày 23/10/2026, HTTP smoke local và Docker đã kiểm tra upload QUEUED/READY, FAILED/retry, download và cleanup với PDF tổng hợp. 50 GET metadata đã xác thực được điều tiết tối đa khoảng 6,7 request/giây với mười client worker đều trả 200; đây là smoke, chưa phải tải cực đại hoặc triển khai production.

## Local Compose

Chạy theo RUNBOOK.md. Backend Python3.12, CPU PyTorch wheel, non-root UID10001; frontend Node24 build stage, Nginx unprivileged8080. COPY chỉ source/migration/scripts, không COPY .env/venv/data. Chroma dùng volume riêng và collection document_chunks cố định. PostgreSQL18 volume ở /var/lib/postgresql đúng layout image18; không publish DB/backend ra host. Chỉ frontend localhost:8080 proxy /api/v1 đến backend8000; đây là local demo, không endpoint public.

Tạo `.env.docker` từ `.env.docker.example`, sinh POSTGRES_PASSWORD hex URL-safe và JWT_SECRET_KEY tối thiểu32ký tự bằng secrets. Không dùng change-me, không đưa secrets qua Docker build args hoặc VITE_. Root env này độc lập backend/.env; chỉ tham số môi trường runtime chứa backend credentials. `docker compose --env-file .env.docker config --quiet` kiểm tra mà không in secrets. Không dùng `docker compose config` in toàn bộ ra screenshot/log.

Startup PostgreSQL healthy → backend chạy alembic upgrade head một lần trong process startup → uvicorn một worker → frontend healthy dependency. Không tự seed. Development seed chỉ chạy thủ công APP_ENV=development. Không tự reset/xóa volumes bằng down -v. Lần đầu tải model có thể mất thời gian khi upload; warm bằng inspect_embeddings.py trong backend container trước demo. Image chưa lock digest/transitive dependencies nên cần lock/CVE scan trước public release.

## Hàng đợi tài liệu và migration

Migration `67ad48c12ef0` trên `documents` thêm stage/lỗi/số lần xử lý; revision mới nhất hiện tại là `8b13f6a29c40` cho Google sign-in. Tám bảng và các trạng thái UPLOADED, PROCESSING, READY, FAILED được giữ nguyên. Compose chạy `alembic upgrade head` trước Uvicorn; với cài đặt host phải migrate trước khi khởi động backend. READY cũ không bị reindex hay gán tiến độ giả. Có checkpoint offline trước migration và kiểm tra `alembic current` sau khi nâng cấp; không downgrade/reset dữ liệu đang phục vụ chỉ để khắc phục lỗi UI.

`DOCUMENT_PROCESSING_ENABLED=true` bật worker nền, mặc định development/production; `false` là chế độ tương thích đồng bộ. Khi biến không được đặt, APP_ENV=test dùng đồng bộ. Poll worker mặc định 1 giây trong Settings, được Compose đặt 2 giây; thời gian chờ shutdown mặc định 30 giây. Upload HTTP 201 sau khi lưu PDF/metadata, trả QUEUED rồi theo dõi stage thật qua metadata. Retry HTTP 200 chỉ cho uploader/ADMIN và tài liệu FAILED; UI chỉ mở hỏi đáp với READY. Xem [USER_GUIDE](USER_GUIDE.md) và [RUNBOOK](RUNBOOK.md) cho thao tác/troubleshooting.

Một coordinator cục bộ xử lý lần lượt, tạo session DB độc lập và load model khi có việc. Trạng thái documents là hàng đợi; khi restart, worker khôi phục UPLOADED/PROCESSING từ PDF gốc sau khi dọn index/chunks dở. FAILED cần thao tác retry tường minh. Leader lock `uploads/.processing-locks/worker.lock` bao phủ một lượt xử lý; document lock phối hợp retry/xóa. Giữ cùng database, upload root và Chroma cho các thành phần, chạy Uvicorn một worker như Compose hiện tại. Không tăng replicas/workers để coi khóa filesystem này là cơ chế phân tán.

## Backup và phục hồi vận hành

Công cụ offline đã có cho PostgreSQL, uploads, Chroma và research runtime, có manifest kiểm tra kích thước/SHA-256 và quyền private. Dừng toàn bộ writer nhưng giữ PostgreSQL chạy, rồi từ repo root dùng `backend/.venv/bin/python backend/scripts/backup_data.py --services-stopped`. Restore dùng `backend/.venv/bin/python backend/scripts/restore_data.py ARCHIVE --services-stopped --target-directory EMPTY_ISOLATED_DIRECTORY --database-url-file PRIVATE_URL_FILE`; đích phải là directory và database chuyên dụng rỗng, tách khỏi live data. Hướng dẫn đầy đủ và bằng chứng kiểm chứng nằm ở [BACKUP_RESTORE](BACKUP_RESTORE.md).

CLI đọc cấu hình của process vận hành. Với Compose, phải cung cấp đúng cấu hình PostgreSQL và quyền truy cập ba storage volume thực, cùng `pg_dump`/`pg_restore` tương thích trên PATH; chạy host CLI với backend/.env mặc định không tự backup volume của Compose. Không xóa volume hoặc chuyển traffic trước khi xác minh restore. Archive lưu dưới backend/data/backups và không đưa vào image/source deliverables; model cache và service credentials phải được quản lý riêng.

Ngày 22/10/2026 đã backup/restore PostgreSQL thật vào database và storage cô lập, đối chiếu tám bảng, hai PDF và remap đường dẫn, rồi kiểm tra migration `67ad48c12ef0` trên DB live/restored ở thời điểm đó. Ngày 23/10/2026 đã hoàn tất đối chiếu 97 payload hash trước khi mở Chroma và kiểm tra 115 chunk, dimension 384 sau restore; xem [BACKUP_RESTORE](BACKUP_RESTORE.md). Đây là kiểm chứng phục hồi phần mềm, không gọi LLM, không chạy lại nghiên cứu và không phải thử tải đầy đủ.

## Production review

- APP_ENV=production; CORS_ORIGINS explicit HTTPS origin frontend thực; startup từ chối wildcard/HTTP, JWT ngắn, DB thiếu password/change-me hoặc DEV_SEED_PASSWORD không rỗng.
- Reverse proxy TLS ngoài Compose localhost demo; đặt domain/frontend URL/ingress. VITE_API_BASE_URL=/api/v1 cùng origin giúp không lộ backend host/key. Nếu dùng host khác thì build lại frontend với URL chuẩn và cấu hình CORS tương ứng.
- DATABASE_URL tài khoản DB quyền tối thiểu, mật khẩu từ secret runtime; không dùng PostgreSQL local trust của workspace cho production. Migration có thể cần role DDL riêng. Không auto-seed tài khoản demo trên production; provision/admin hoặc migrate dữ liệu quản trị đã được kiểm duyệt bằng quy trình vận hành.
- Key backend cho provider đã chọn (OPENAI_API_KEY hoặc GEMINI_API_KEY) và LLM_MODEL_NAME có quyền truy cập khi cần generation; timeout/retries/output budget phù hợp. Không đưa backend key vào frontend, commit, layer image hoặc log.
- UPLOAD_DIRECTORY, CHROMA_PERSIST_DIRECTORY, RESEARCH_STORAGE_PATH, EMBEDDING_CACHE_DIR trỏ persistent writable volumes; thư mục private không public static. Một backend worker vì embedded Chroma; cần thiết kế lại storage/queue trước horizontal scale.
- Nginx mẫu client_max_body_size22m; GET/HEAD/OPTIONS dùng 10r/s/IP burst 40, các method ghi giữ 60r/m/IP burst 20, vượt giới hạn trả429; chưa per-user/account quota/distributed limit. Khi có proxy trước Nginx cần cấu hình trusted real IP rõ ràng, không tin X-Forwarded-For tùy ý. MAX_UPLOAD_SIZE_MB20 phía app vẫn áp dụng sau multipart parse.
- LOG_LEVEL INFO, không SDK debug/prompt logging, quyền đọc log giới hạn và có retention. /health là liveness, chưa dependency readiness.
- Backup offline PostgreSQL, uploads, Chroma và research runtime khi mọi writer đã dừng; xác minh restore cô lập theo [BACKUP_RESTORE](BACKUP_RESTORE.md). Worker có phục hồi hàng đợi cục bộ sau crash; vẫn không có cross-store distributed transaction hoặc backup nhất quán khi live writers hoạt động. Kiểm tra PROCESSING/FAILED và log sau sự cố; đổi embedding model phải reindex cùng model/dimension toàn corpus.
- Kiểm tra với PDF thật, key thật, load/latency và20–30 lượt demo trước khi public; không coi smoke test/mocks là nghiệm thu chất lượng học thuật.
