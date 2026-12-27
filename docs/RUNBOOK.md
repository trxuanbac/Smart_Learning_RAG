# Exact commands — local, tests, research, Docker

Chạy từ thư mục gốc repo. Cần uv, Node 24/npm và Docker (xem README mục 4). Không hiển thị `.env` hoặc secrets trong slide/log.

## Chạy local

```bash
make setup   # một lần: .env, backend/.venv (uv, Python 3.12), node_modules, git hooks, PostgreSQL Docker :55432, migrate
make seed    # tài khoản demo; mật khẩu = DEV_SEED_PASSWORD trong backend/.env
make dev     # backend :8000 (reload) + frontend :5173
```

Chạy riêng từng phần: `make db-up`, `make migrate`, `make backend`, `make frontend`. Sau khi máy khởi động lại chỉ cần `make dev` (tự `db-up`).

Mở http://localhost:5173; Swagger http://127.0.0.1:8000/api/v1/docs; health http://127.0.0.1:8000/health.

`make setup` sinh `JWT_SECRET_KEY` và `DEV_SEED_PASSWORD` ngẫu nhiên, không ghi đè `.env` đã có. Seed tạo admin@example.com, lecturer@example.com, student@example.com và catalog development, không đổi password/role tài khoản hiện hữu, không dùng cho production.

Để dùng Google Gemini, sửa `backend/.env` với `LLM_PROVIDER=gemini`, `GEMINI_API_KEY` và `LLM_MODEL_NAME`, rồi khởi động lại backend. Local dùng `LLM_MAX_OUTPUT_TOKENS=8192` và `GEMINI_THINKING_LEVEL=low`; xem [GEMINI_SETUP](GEMINI_SETUP.md). Retrieval không gọi LLM. UI chat dành cho STUDENT/LECTURER; ADMIN dùng trang quản trị/nghiên cứu.

## Upload PDF nền, migration và phục hồi hàng đợi

Migration hàng đợi xử lý là `67ad48c12ef0`, nối từ `4e24e92a8f36`; head hiện tại là `7d2e9a41c3b8` (nối từ `1c7e4b92d5a0`: thêm hai bảng nhóm lớp và các cột bộ ôn tập có giờ/hạn; `1c7e4b92d5a0` thêm năm bảng học tập, xem [DATABASE_DESIGN](DATABASE_DESIGN.md)). Chạy `alembic upgrade head` trước khi khởi động phiên bản backend này. Migration `67ad48c12ef0` chỉ thêm `processing_stage`, `processing_error`, `processing_attempts` và ràng buộc số lần không âm vào `documents`; vẫn giữ tám bảng nghiệp vụ và các trạng thái cũ. Tài liệu READY đang có giữ READY, các trường stage/error cũ để trống và số lần bắt đầu bằng 0; không upload/reindex hai PDF gốc chỉ để áp dụng migration.

Ở development/production, xử lý nền bật mặc định. `DOCUMENT_PROCESSING_ENABLED=true` bật tường minh; `false` giữ chế độ xử lý đồng bộ cho tương thích. Khi không đặt biến này, `APP_ENV=test` dùng chế độ đồng bộ. `DOCUMENT_PROCESSING_POLL_SECONDS=1` là mặc định Settings/local; Compose đặt mặc định 2 giây. `DOCUMENT_PROCESSING_SHUTDOWN_SECONDS=30` là thời gian chờ worker khi shutdown, không phải thời hạn tối đa xử lý một PDF.

`POST /api/v1/documents` vẫn trả HTTP 201 sau khi lưu PDF và metadata. Với chế độ nền, phản hồi ban đầu là UPLOADED/QUEUED; model embedding/OCR được khởi tạo trong worker khi cần. Backend tiếp tục xử lý nếu người dùng rời trang. Trang Tài liệu theo dõi metadata đang hoạt động, giữ bộ lọc và các dòng hiện có khi lỗi polling tạm thời; tạm dừng polling khi tab bị ẩn và dừng với READY/FAILED. Nút hỏi đáp chỉ khả dụng khi READY.

Worker xử lý từng tài liệu, ghi stage thực ngay trước thao tác: QUEUED → CLEANUP → LOADING → OCR khi bật → CLEANING → CHUNKING → EMBEDDING → STORING → READY. OCR là stage của pipeline khi OCR được bật; các trang đã có text vẫn được OCR processor tự đánh giá để giữ text phù hợp. Không hiển thị phần trăm tiến độ hoặc thời gian còn lại suy đoán. `processing_attempts` tăng khi worker bắt đầu một lượt; FAILED cung cấp lỗi an toàn để người dùng xử lý, còn traceback/đường dẫn máy chủ ở log vận hành riêng.

Sau gián đoạn, worker quét UPLOADED/PROCESSING trong PostgreSQL, dọn vectors/SQL chunks dở dang và dựng lại từ PDF gốc; READY không tự reindex và FAILED không tự thử lại. Chỉ uploader hoặc ADMIN được `POST /api/v1/documents/{id}/retry` cho tài liệu FAILED; thành công trả HTTP 200 và xếp hàng lại, giữ số lần xử lý đã ghi. Nếu PDF gốc mất, cần upload lại. HTTP 409 khi tài liệu chưa ở FAILED hoặc đang bị khóa xử lý là xung đột trạng thái; tải lại metadata rồi thử thao tác phù hợp, không tạo vòng retry tự động.

Dùng một application process/coordinator trên cùng database, upload storage và Chroma. Worker dùng `uploads/.processing-locks/worker.lock` và khóa theo document để phối hợp xử lý/retry/xóa; không xóa lockfile để ép chạy. SQL `documents` là hàng đợi bền vững, không cần Redis/Celery hay bảng thứ chín. Các khóa cục bộ không biến cấu hình này thành hàng đợi phân tán và không bảo vệ writer tùy ý ngoài ứng dụng.

## Backup offline và restore cô lập

Dừng tất cả API/document/research worker và experiment CLI ghi dữ liệu, giữ PostgreSQL chạy. Chỉ truyền `--services-stopped` sau khi thực sự dừng writer. Từ repo root:

```bash
backend/.venv/bin/python backend/scripts/backup_data.py \
  --services-stopped --output backend/data/backups/before-migration.tar.gz
# Đích đã tồn tại và rỗng; URL file do chủ sở hữu giữ riêng với mode 0600.
backend/.venv/bin/python backend/scripts/restore_data.py \
  backend/data/backups/before-migration.tar.gz \
  --services-stopped \
  --target-directory /private/tmp/rag-isolated-restore \
  --database-url-file /private/tmp/rag-private/restore-url
```

Tên archive trong lệnh restore phải được thay bằng tệp backup đã tạo thực tế. `pg_dump`/`pg_restore` phải có trên PATH. Backup gồm PostgreSQL custom dump, uploads, Chroma, research runtime và manifest SHA-256; tệp mode 0600 ở `backend/data/backups`, không đưa vào source package. Restore chỉ chấp nhận directory cô lập rỗng và database chuyên dụng rỗng có tên `*_restore` hoặc `*_test`; từ chối live DB/storage, kiểm tra toàn archive trước khi ghi đích và remap `documents.file_path` sang uploads mới. Không đổi traffic hoặc config live. Xem [BACKUP_RESTORE](BACKUP_RESTORE.md) cho giới hạn, URL file, xác thực archive, kiểm chứng sau restore và xử lý lỗi.

## Tests

```bash
make check            # ruff, ESLint, Prettier, tsc, audit hợp đồng, pytest, Vitest
make test-backend-db  # tests/business trên DB smart_learning_rag_test (fixtures tạo/drop schema tạm)
make e2e-install      # một lần: Chromium vào backend/data/playwright
make test-e2e         # Playwright đầy đủ, gồm hai ca real backend
make test-e2e ARGS=e2e/backend.spec.ts   # chỉ một spec
```

`make test-e2e` (script `scripts/run_e2e.sh`) migrate DB `smart_learning_rag_browser_test`, khởi động harness TEST-ONLY `tests.browser_server` ở :8123 (fixture LLM mock có nhãn), rồi chạy Playwright với Vite proxy `/api/v1` tới harness để trình duyệt đọc được header `X-Total-Count`. Vite kiểm thử dùng cổng 5183 riêng để có thể giữ `make dev` ở cổng 5173. Nếu cổng kiểm thử bận, chạy `E2E_PORT=5184 make test-e2e`. Script tự dừng harness và khôi phục ảnh `docs/verification` sau khi chạy. Hai database test được tạo tự động lần đầu container khởi động (`deploy/dev-postgres-init`).

## Research Web — PDF đã upload

ADMIN mở `http://127.0.0.1:5173/admin/research`, chọn PDF READY, nhập CSV tám cột, lưu/validate rồi chọn các cấu hình retrieval. Không cần copy upload sang thư mục corpus hoặc tự gõ UUID. Bộ **Máy chủ mạng — Pilot 15 câu** đã có một run thật hoàn thành; [mở kết quả](http://127.0.0.1:5173/admin/research?dataset=1d26f125-d5dc-4532-a1f2-51f69fff3f52&run=cdce4e69-2faf-43fc-8896-abd00c173b2e).

`RESEARCH_STORAGE_PATH` mặc định `backend/data/research/runtime`, phải tách khỏi uploads và Chroma ứng dụng; chỉ chạy một backend coordinator. Giữ thư mục này khi restart/backup. Generation/OOS yêu cầu key backend và người dùng chọn rõ lượt retrieval nguồn cùng cấu hình. Không tự đổi config chat.

Hướng dẫn thao tác, chấm thật và export: [USER_GUIDE](USER_GUIDE.md). Bằng chứng đã chạy/giới hạn: RESEARCH_WEB_ACCEPTANCE và [RESEARCH_RESULTS](RESEARCH_RESULTS.md).

Kiểm tra UI browser riêng, chỉ dùng HTTP fixtures và không sửa dữ liệu người dùng:

```bash
cd /Users/chuoi/DATN/smart-learning-rag/frontend
PLAYWRIGHT_BROWSERS_PATH=../backend/data/playwright npx playwright test e2e/research.spec.ts
```

## Research CLI — corpus riêng, không dùng để thay ID pilot web

Các tên `giao_trinh_ai.pdf` và ID `ai-001` dưới đây phải trùng tài liệu/nhãn bạn chuẩn bị; hiện file chưa có. Không tạo file giả để các lệnh trả metric.

```bash
cd /Users/chuoi/DATN/smart-learning-rag/backend
source .venv/bin/activate
python scripts/inspect_pdf.py data/research/documents/giao_trinh_ai.pdf
python scripts/validate_evaluation_dataset.py data/research/evaluation/questions.csv --require-non-empty --document ai-001=data/research/documents/giao_trinh_ai.pdf
# ExperimentRunner tự index vào data/experiments/chroma riêng, không index ứng dụng.
python scripts/run_experiments.py --dataset data/research/evaluation/questions.csv --config data/research/evaluation/experiments.yaml --document ai-001=data/research/documents/giao_trinh_ai.pdf --output-directory data/research/results
python scripts/plot_experiment_results.py data/research/results/experiment_results.csv --output-directory ../docs/figures
python scripts/measure_performance.py data/research/documents/giao_trinh_ai.pdf --document-id ai-001 --question 'Trí tuệ nhân tạo là gì?' --output data/research/results/performance_results.csv
# Bật tùy chọn này mới đo gọi LLM thật và có thể tính phí:
python scripts/measure_performance.py data/research/documents/giao_trinh_ai.pdf --document-id ai-001 --question 'Trí tuệ nhân tạo là gì?' --with-llm --output data/research/results/performance_results.csv
```

Thêm nhiều --document ID=PDF cho corpus nhiều tài liệu. RetrievalEvaluator cũ có thể chạy trên index đã chuẩn bị, ví dụ index experiment sau run cuối (không app):

```bash
CHROMA_PERSIST_DIRECTORY=data/experiments/chroma python scripts/evaluate_retrieval.py --dataset data/research/evaluation/questions.csv --top-k 5 --output-directory data/research/results/retrieval
```

Lưu ý: command evaluate dùng index hiện có; nếu đổi model/corpus/chunk config phải reindex đúng. Tạo 5–10 câu kiểm tra bằng search_documents.py trên đúng index trước, sau đó50–100 nhãn cuối. Chưa có key thật thì chỉ retrieval; answer_evaluation.csv để trống đến khi có câu trả lời thật được người chấm đánh giá.

## Docker local full stack

Docker Desktop/Engine phải đang chạy. Không cần PostgreSQL host cho Compose, volume tách cluster workspace.

```bash
cd /Users/chuoi/DATN/smart-learning-rag
test -f .env.docker || cp .env.docker.example .env.docker
# Điền POSTGRES_PASSWORD (hex URL-safe), JWT_SECRET_KEY và provider/key/model LLM.
docker compose --env-file .env.docker config --quiet
docker compose --env-file .env.docker up --build -d
# Chỉ development, DEV_SEED_PASSWORD đã cấu hình; không auto-seed production.
docker compose --env-file .env.docker exec backend python scripts/seed_dev_data.py
docker compose --env-file .env.docker exec backend python scripts/inspect_embeddings.py
docker compose --env-file .env.docker ps
# Dừng nhưng giữ volumes:
docker compose --env-file .env.docker down
```

Mở http://127.0.0.1:8080. Swagger qua proxy http://127.0.0.1:8080/api/v1/docs. Compose backend tự chạy upgrade head trước uvicorn, không seed. Không dùng down -v nếu chưa backup. Xem DEPLOYMENT.md trước đổi APP_ENV=production/public URL. Ghi nhận trước đợt kiểm chứng Docker ngày 22/10/2026: chỉ có static Compose config do Docker daemon chưa chạy. Cập nhật kiểm chứng ngày 22/10/2026: Docker daemon 29.1.3 đã chạy, project cô lập có ba container Healthy với model fixture BoW và không cấu hình key LLM. Ngày 23/10/2026, HTTP smoke đã kiểm tra upload nền/thử lại/xóa trên local và Docker; 50 GET có điều tiết trên Docker đều trả 200. Đây chưa phải tải cực đại, chất lượng model hoặc triển khai production; xem GRADUATION_PROCESSING_ACCEPTANCE.md.
