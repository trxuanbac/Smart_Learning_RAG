# Hướng dẫn triển khai và nghiệm thu môi trường

Cập nhật ngày 22/12/2026. Đã đối chiếu migration với PostgreSQL cục bộ. Chưa triển khai công khai. DNS, TLS và tải trên máy đích cần nghiệm thu riêng.

## Chuẩn bị

Backend yêu cầu Python 3.12; frontend theo [package.json](../frontend/package.json) và lockfile. PostgreSQL, persistent uploads/Chroma/research/model cache, công cụ Word preview và OCR tùy chọn là các dependency riêng. Python 3.12 local đã được khôi phục; PostgreSQL 18.6 và LibreOffice đã chạy với dữ liệu thử riêng ngày 09/11. Availability/configuration của database ứng dụng và máy đích vẫn cần kiểm tra riêng.

Đọc [backend README](../backend/README.md), [RUNBOOK](RUNBOOK.md), [PRODUCTION_CONFIGURATION](DEPLOYMENT_GUIDE.md), PUBLIC_DEPLOYMENT. Cài dependency từ [requirements](../backend/requirements.txt) và kiểm bộ lock bằng [check_dependency_locks.py](../backend/scripts/check_dependency_locks.py) nếu môi trường dùng lock đã chuẩn bị; không mặc định một khoảng version tương đương lock bắc cầu.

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

Ngày 22/12/2026, cả `alembic heads` và `alembic current` trên máy phát triển trả về `a7c3e5f19b24`. Khi cập nhật phiên bản, chạy lại hai lệnh trên để so sánh. Downgrade `b7d23c1f90a4` từ chối nếu còn revocation không rỗng/bất thường; không xóa state để ép rollback. Ưu tiên sửa tiến hoặc khôi phục checkpoint đã được xem xét. [Script diễn tập](verification/master-upgrade-2026-11-09/migration_probe.py) chỉ nhận PostgreSQL cục bộ có database hậu tố `_test` và rỗng, kiểm tra dữ liệu mẫu qua upgrade/downgrade/re-upgrade.

## Backup và kiểm chứng

Backup đồng bộ PostgreSQL, uploads, Chroma và research runtime khi mọi writer đã dừng; model cache/credentials quản lý riêng. [BACKUP_RESTORE](BACKUP_RESTORE.md), COMPOSE_BACKUP, [backup CLI](../backend/scripts/backup_data.py) và [restore CLI](../backend/scripts/restore_data.py) yêu cầu restore vào DB/storage cô lập trước khi chuyển traffic. Không coi backup file tồn tại là restore thành công.

Kiểm `/health` chỉ liveness; xác minh DB/migration, auth logout, upload→READY, original download, PDF/Word content, citation, token permission và reader. Test SMTP cần thư nhận thật; LLM cần explicit scope và key của provider đã chọn. Ghi phần không đo là BLOCKED, không tạo generation hoặc receipt giả. [measure_performance](../backend/scripts/measure_performance.py) và [local load probe](../backend/scripts/measure_local_load.py) có timing scope riêng; chưa có benchmark mới thì không tuyên bố capacity.

## Điều kiện trước public release

TLS/domain thực, proxy trust, per-user/edge abuse limits, secret management, private filesystem permissions, dependency scan, Office sandbox, backup restore và load/quality/UAT cần chứng cứ tại môi trường đích. [SECURITY_REVIEW](SECURITY_REVIEW.md) và [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) ghi các khoảng trống hiện tại.

---

## Bộ xử lý Word và email

Trong Compose production, `office` dùng cùng image với backend. Hãy build lại image từ mã nguồn có thư mục `/app/office-ipc` thuộc UID 10001 và LibreOffice Writer cùng Python UNO. Dịch vụ chỉ gắn volume socket, chạy với hệ thống tệp gốc chỉ đọc, thư mục tạm trong RAM và `network_mode: none`. Backend gắn volume socket chỉ đọc. Hai tiến trình dùng cùng UID. Với triển khai ngoài Compose, đặt biến môi trường tiến trình `APP_ENV=production` và cung cấp socket tại `/app/office-ipc/worker.sock` hoặc đặt `OFFICE_WORKER_SOCKET` trỏ tới worker đã cô lập. Tệp DOC cũ và xem trước DOC/DOCX cần worker. Bộ trích xuất XML DOCX vẫn chạy trong backend.

Cấu hình SMTP được tạo trống. Nếu cần email, đặt `SMTP_HOST`, `SMTP_FROM_EMAIL`, cổng và một chế độ TLS. Nếu nhà cung cấp yêu cầu đăng nhập, điền cả tên và mật khẩu trong cấu hình riêng. Chạy `backend/.venv/bin/python backend/scripts/check_production.py`. Bật `EMAIL_VERIFICATION_ENABLED=true` để thử nghiệm với tài khoản kiểm thử. Chỉ bật `EMAIL_VERIFICATION_REQUIRED` sau khi nhận được cả thư xác minh và thư đặt lại mật khẩu, kiểm tra liên kết và rà soát tài khoản cũ. Không đưa mật khẩu vào Git.

Mặc định Compose production yêu cầu trích dẫn cho câu trả lời có nguồn. Kiểm tra các tệp cấu hình cũ vì giá trị `RAG_REQUIRE_CITATIONS=false` được khai báo rõ vẫn có hiệu lực. Việc xác nhận ID nguồn không đánh giá nội dung có thực sự hỗ trợ kết luận.

## Tự động triển khai (CD)

Repository có hai workflow GitHub Actions:

| Workflow | Khi nào chạy | Việc làm |
| --- | --- | --- |
| `ci.yml` (Verify) | Mỗi lần push hoặc pull request | Lint, kiểm tra hợp đồng, kiểm thử backend/frontend, build, E2E fixture |
| `cd.yml` (Deliver) | Sau khi CI trên `main` xanh, hoặc chạy tay | Build image backend/frontend, đẩy lên GHCR `ghcr.io/<owner>/<repo>-backend|frontend:<sha>` và `:latest`; nếu đã bật thì SSH vào máy chủ để cập nhật |

Bước build image luôn chạy, nên mỗi commit xanh trên `main` đều có image sẵn sàng. Bước deploy **tắt** cho tới khi bạn bật `DEPLOY_ENABLED`.

### Chuẩn bị máy chủ (một lần)

1. VPS Linux x86_64 (khuyến nghị từ 4 GB RAM), cài Docker Engine + Compose plugin, có tên miền trỏ về IP, mở cổng 80/443.
2. Tạo user vận hành thuộc nhóm `docker`, clone repository vào `/opt/smart-learning-rag` (repo riêng tư thì thêm deploy key chỉ-đọc cho máy chủ).
3. Tạo `.env.production` trên máy dev (đã chạy `make setup`), rồi chép lên máy chủ; không bao giờ commit tệp này:

   ```bash
   backend/.venv/bin/python backend/scripts/prepare_production.py \
     --domain rag.ten-mien.vn --email ban@ten-mien.vn --output .env.production
   scp .env.production user@may-chu:/opt/smart-learning-rag/.env.production
   ssh user@may-chu chmod 600 /opt/smart-learning-rag/.env.production
   ```

   Điền thêm `LLM_PROVIDER`, `LLM_MODEL_NAME` và khóa API tương ứng. Script triển khai chạy `check_production.py` bên trong image backend và dừng nếu còn mục FAIL.
4. Cài `age` trên máy chủ và chuẩn bị [khóa công khai cho bản sao lưu](BACKUP_RESTORE.md#sao-lưu-mã-hóa-khi-cập-nhật). Kiểm tra giải mã và khôi phục trong môi trường riêng trước khi bật CD.
5. Tạo SSH key riêng cho CD: `ssh-keygen -t ed25519 -f cd_key -N ""`, thêm `cd_key.pub` vào `~/.ssh/authorized_keys` của user vận hành, lấy known_hosts bằng `ssh-keyscan -p 22 <host>`.

### Cấu hình trên GitHub (Settings → Secrets and variables → Actions)

| Loại | Tên | Giá trị |
| --- | --- | --- |
| Secret | `DEPLOY_HOST` | IP hoặc tên máy chủ |
| Secret | `DEPLOY_USER` | User vận hành |
| Secret | `DEPLOY_SSH_KEY` | Nội dung khóa riêng `cd_key` |
| Secret | `DEPLOY_KNOWN_HOSTS` | Kết quả `ssh-keyscan` |
| Variable | `DEPLOY_ENABLED` | `true` để bật deploy |
| Variable | `PUBLIC_DOMAIN` | Ví dụ `rag.ten-mien.vn` (dùng cho kiểm tra sau deploy) |
| Variable | `DEPLOY_PATH` | Tùy chọn, mặc định `/opt/smart-learning-rag` |
| Variable | `DEPLOY_PORT` | Tùy chọn, mặc định `22` |
| Variable | `BACKUP_BEFORE_DEPLOY` | Mặc định `1` để sao lưu mã hóa khi đã có container backend. Đặt `0` để chủ động bỏ qua |

Nên tạo environment `production` (Settings → Environments) và thêm *Required reviewers* để mỗi lần deploy phải bấm duyệt.

### Một lần deploy diễn ra thế nào

`scripts/deploy_production.sh` chạy trên máy chủ: checkout đúng commit, kéo hai image theo SHA, chạy preflight `check_production.py` trong image, sao lưu nếu đã có backend và chưa tắt sao lưu, `docker compose -f docker-compose.production.yml up -d --no-build`, rồi chờ `postgres`, `office`, `backend`, `frontend`, `gateway` khỏe. Backend tự chạy `alembic upgrade head` khi khởi động. Nếu phiên bản mới không khỏe trong 5 phút, script quay về commit và image của lần deploy thành công trước (ghi ở `.deploy/current.env`). Lưu ý: migration đã chạy không được tự hoàn tác, nên với migration không tương thích ngược hãy bật `BACKUP_BEFORE_DEPLOY`. Cuối cùng workflow gọi `https://PUBLIC_DOMAIN/api/v1/auth/google/config` để xác nhận site trả lời.

Có thể deploy tay một phiên bản bất kỳ bằng *Actions → Deliver smart-learning-rag → Run workflow*, hoặc trên máy chủ:

```bash
scripts/deploy_production.sh <sha> ghcr.io/<owner>/<repo>-backend:<sha> ghcr.io/<owner>/<repo>-frontend:<sha>
```

Không có CD thì vẫn triển khai tay được bằng `docker compose --env-file .env.production -f docker-compose.production.yml up -d --build` (Compose tự build image khi không đặt `BACKEND_IMAGE`/`FRONTEND_IMAGE`).

## Production configuration

`docker-compose.production.yml` is a standalone deployment definition with project name `smart-learning-rag-production`. The existing `docker-compose.yml` remains the localhost deployment. Always select the production file and environment file explicitly. Combining both files can retain the development frontend port because Compose merges port lists. See [Docker's Compose merge rules](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/).

This preparation does not start a public server, request a certificate, provision infrastructure, or call an LLM. A real domain, a server, provider credentials, and a separate deployment action are still needed.

### Prepare private settings locally

Run from the repository root using the existing backend virtual environment:

```sh
backend/.venv/bin/python backend/scripts/prepare_production.py \
  --domain YOUR_REAL_DOMAIN --email YOUR_OPERATOR_EMAIL
```

The generator creates a fresh private `.env.production` with new database and JWT secrets. It does not overwrite an existing file. Importing selected existing backend settings and provider credentials requires an explicit option:

```sh
backend/.venv/bin/python backend/scripts/prepare_production.py \
  --domain YOUR_REAL_DOMAIN --email YOUR_OPERATOR_EMAIL \
  --from-backend-env backend/.env
```

The source environment file must also have private permissions. Review `.env.production` privately and set the chosen model and Gemini API key if they were not imported. Do not paste its contents into logs or issue reports. `.env.production.example` contains placeholders and empty secrets, so it is a template rather than a usable production configuration.

The checker requires literal single-line assignments without dollar signs or backslashes to avoid different expansion/escape semantics between Python dotenv and Compose. Its Compose subprocess removes shell overrides of all variables referenced in the deployment file. Raw Compose commands outside the checker still honor shell precedence; unset conflicting exported settings before running them. See [Docker interpolation precedence](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/).

Validate without starting services:

```sh
backend/.venv/bin/python backend/scripts/check_production.py --env-file .env.production
docker compose --env-file .env.production -f docker-compose.production.yml config --quiet
```

The application checker validates values as well as Compose syntax; `docker compose config` alone does not verify secret strength, the model/API-key pairing, or exact domain/CORS matching. `--skip-docker` on the checker explicitly limits the check to local settings. Avoid a plain `docker compose config` when sharing output because rendered configuration contains secrets.

### Environment contract

| Variable | Contract |
| --- | --- |
| `PUBLIC_DOMAIN` | One real bare DNS hostname, such as a subdomain you control. No scheme, path, port, wildcard, IP address, or example placeholder. |
| `ACME_EMAIL` | Real operator email for certificate account registration. |
| `POSTGRES_PASSWORD` | Fresh hexadecimal string of at least 48 characters; the password is inserted directly into `DATABASE_URL`. |
| `JWT_SECRET_KEY` | Fresh secret of at least 32 characters. Rotating it invalidates existing access tokens. |
| `CORS_ORIGINS` | JSON containing exactly `["https://PUBLIC_DOMAIN"]`, with the hostname substituted literally. No wildcard or localhost entries. |
| `LLM_PROVIDER` | Defaults to `gemini`; if changed to `openai`, set the matching explicit model and `OPENAI_API_KEY`. |
| `LLM_MODEL_NAME` | Required explicit model identifier that your provider account can use. No guessed deployment model default. |
| `GEMINI_API_KEY` | Required when `LLM_PROVIDER=gemini`; stored only in the backend runtime environment. |
| `GEMINI_THINKING_LEVEL` | Optional `low`, `medium`, or `high` only for a compatible model; empty uses the provider default. |
| `GOOGLE_CLIENT_ID` | Optional Web OAuth client ID ending in `.apps.googleusercontent.com`. Authorize the exact HTTPS origin in Google Cloud before enabling sign-in. |

`APP_ENV=production`, `DEV_SEED_PASSWORD` empty, `/api/v1`, one Uvicorn worker, and persistent storage paths are fixed by the production Compose file. The frontend receives only the relative API base URL during its build. Provider keys and JWT/database secrets are not frontend build arguments. Existing database names, tables, routes, and response interfaces are preserved.

Optional processing, embedding, RAG, OCR, token, and log settings use the defaults shown in the production Compose file. Changing `POSTGRES_PASSWORD` in an environment file does not change credentials inside an existing PostgreSQL data volume: perform an explicit database password rotation and update the backend together. Check and back up persistent data before any migration or credential change.

### Network and trust contract

Only `gateway` publishes host ports: TCP 80 for redirects/certificate challenges and TCP 443 for HTTPS. HTTP/3 is disabled, so there is no UDP publication. Backend port 8000, Nginx port 8080, and PostgreSQL port 5432 have no host mappings.

| Network | Members | Purpose |
| --- | --- | --- |
| `ingress`, internal `172.30.250.0/29` | Caddy `172.30.250.2`, Nginx `172.30.250.3` | The only incoming proxy path. |
| `application`, internal `172.30.251.0/29` | Nginx `172.30.251.2`, backend `172.30.251.3` | Nginx-to-backend traffic. |
| `database`, internal, Docker-assigned subnet | Backend, PostgreSQL | Database traffic; gateway and frontend are absent. |
| `gateway_egress` | Caddy | Certificate authority/DNS access. |
| `backend_egress` | Backend | Provider API access and explicitly requested model/resource downloads. |

Docker's `internal: true` creates an externally isolated network. Separate network membership prevents the gateway and frontend from sharing the database network. See [Docker's network reference](https://docs.docker.com/reference/compose-file/networks/).

Nginx trusts only `172.30.250.2/32` for `X-Forwarded-For`. Its rate-limit keys use the resulting client IP. The HTTPS mapping additionally checks `$realip_remote_addr`, which retains the original TCP peer, so a direct caller cannot assert HTTPS by sending its own header. Nginx replaces forwarding headers before sending them to the backend. Uvicorn accepts proxy headers only from frontend address `172.30.251.2`. The original-peer and recursive-address semantics are documented in [Nginx's real-IP module](https://nginx.org/en/docs/http/ngx_http_realip_module.html).

Caddy uses its default handling of `X-Forwarded-*`, ignoring untrusted incoming forwarding values, and removes `Forwarded`. Do not add a CDN/load balancer's trusted ranges or publish the frontend port without updating and retesting this boundary. See [Caddy's proxy header behavior](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#headers).

Before deployment, check for subnet overlap with existing Docker networks and host/VPN routes. If either fixed subnet conflicts, change its Compose IPAM subnet, all affected service addresses, the corresponding Nginx `/32` and HTTPS map, and Uvicorn's `--forwarded-allow-ips` together. Rerun all proxy checks. Never broaden trust to an entire private range as a workaround.

### HTTPS, streaming, and logs

Caddy obtains and renews certificates and redirects HTTP to HTTPS for `PUBLIC_DOMAIN`. Its `/data` and `/config` paths use named persistent volumes. Public DNS must point to the eventual server and TCP ports 80/443 must reach Caddy before a separately authorized deployment. Local validation uses `caddy validate` with networking disabled; it never runs Caddy's public server. See [Caddy's automatic HTTPS requirements](https://caddyserver.com/docs/automatic-https).

Caddy flushes upstream responses immediately. Nginx disables proxy buffering and caching and uses 180-second send/read timeouts for `/api/v1/`, preserving streamed answers and SSE. The proxy timeout is an inactivity timeout, not an overall completion deadline. See [Nginx proxy buffering and timeouts](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).

Nginx applies separate write/read quotas per resolved client IP and returns HTTP 429 on excess requests. It sends `Cross-Origin-Opener-Policy: same-origin-allow-popups` for Google sign-in popups, plus MIME-sniffing, referrer, and frame protection headers. Caddy adds HSTS to HTTPS responses. Security headers are independent of log rotation: each service uses Docker JSON logs limited to three 10 MB files, while Caddy's access logs are JSON on stdout. Monitor and export logs separately if longer retention is required.

### Persistent data and local verification

Production volumes are scoped to the production project. They do not reuse or migrate localhost volumes automatically. Keep PostgreSQL, uploads, Chroma, and research runtime together in the backup/recovery workflow. Embedding and OCR models also persist. Caddy certificate keys in `caddy_data` are private operational data. Avoid `down --volumes` on a deployment containing data.

| Volume | Container path |
| --- | --- |
| `postgres_data` | `/var/lib/postgresql` with PostgreSQL 18's versioned layout |
| `upload_data` | `/app/data/uploads` |
| `chroma_data` | `/app/data/chroma` |
| `research_data` | `/app/data/research/runtime` |
| `embedding_cache` | `/app/data/embedding_models` |
| `ocr_models` | `/app/data/ocr` |
| `caddy_data`, `caddy_config` | `/data`, `/config` |

Run the production boundary checks locally:

```sh
backend/.venv/bin/python -m pytest backend/tests/operations/test_production_compose.py -q
```

The tests parse security settings and render Compose with synthetic credentials. When the Docker daemon and local images are available, they also run offline Caddy validation, `nginx -t`, and real private-network requests that check trusted forwarding, forged forwarding headers, and per-client quotas. The Nginx test uses disposable containers with no published ports and removes only its own uniquely named resources. It skips if the fixed ingress subnet is already in use. Missing daemon/image checks are reported as skips and do not prove runtime behavior; review the test summary. Tests never pull images or call the configured LLM.
