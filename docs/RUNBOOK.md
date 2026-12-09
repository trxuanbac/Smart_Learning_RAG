# Exact commands — local, tests, research, Docker

Chạy từ repo `smart-learning-rag`. Cần Python3.12, Node24/npm và PostgreSQL. Workspace hiện dùng PostgreSQL riêng127.0.0.1:55432; backend/.env hiện hữu giữ nguyên, không overwrite bằng ví dụ5432. Không hiển thị .env hoặc secrets trong slide/log.

## Backend setup — terminal1

Đợt nâng cấp trả lời giữ nguyên PDF/index hiện có. Khởi động backend mới rồi mở
lại frontend để dùng **Tóm tắt tài liệu**; không cần upload/reindex chỉ vì thay
prompt hoặc giao diện. Local Gemini dùng `LLM_MAX_OUTPUT_TOKENS=8192` và
`GEMINI_THINKING_LEVEL=low`; xem [GEMINI_SETUP](GEMINI_SETUP.md). Mở hội thoại
bằng tài khoản sở hữu: UI chat hiện dành cho STUDENT/LECTURER, ADMIN dùng trang
quản trị/nghiên cứu. [Nghiệm thu trả lời](ANSWER_QUALITY_ACCEPTANCE.md) ghi kiểm
tra thực tế và giới hạn hiện tại.

```bash
cd /Users/chuoi/DATN/smart-learning-rag/backend
# Chỉ tạo nếu chưa có venv.
test -d .venv || python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
# Optional lint tools:
python -m pip install -r requirements-dev.txt
test -f .env || cp .env.example .env
# Sửa backend/.env: DATABASE_URL, JWT_SECRET_KEY; key/model LLM theo GEMINI_SETUP.md.
alembic upgrade head
# Chỉ development: đặt DEV_SEED_PASSWORD trong .env trước lệnh này.
python scripts/seed_dev_data.py
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Sinh JWT cục bộ bằng `python -c "import secrets; print(secrets.token_urlsafe(48))"`, dán vào backend/.env và giữ kín. Không dùng key ví dụ/test fixture. Seed tạo admin@example.com, lecturer@example.com, student@example.com và catalog development, không tự đổi password/role account hiện hữu, không chạy production. Password lấy DEV_SEED_PASSWORD, không có password mặc định trong source. Nếu cần khởi động lại cluster riêng workspace sau reboot: `pg_ctl -D data/postgres -l data/postgres/server.log -o '-h 127.0.0.1 -p 55432 -k /tmp' start` từ backend, chỉ khi `pg_ctl -D data/postgres status` xác nhận chưa chạy. Không initdb/reset cluster đã có.

Để dùng Google Gemini, sửa `.env` hiện có với `LLM_PROVIDER=gemini`,
`GEMINI_API_KEY` và `LLM_MODEL_NAME`, rồi khởi động lại backend. Không cần
`OPENAI_API_KEY` cho provider này. Xem [GEMINI_SETUP](GEMINI_SETUP.md) để chọn ID
model và xử lý cấu hình; retrieval không gọi LLM.

Frontend terminal2:

```bash
cd /Users/chuoi/DATN/smart-learning-rag/frontend
npm ci
test -f .env || cp .env.example .env
npm run dev
```

Mở http://127.0.0.1:5173; Swagger http://127.0.0.1:8000/docs; health http://127.0.0.1:8000/health. Cần PostgreSQL chạy (terminal/service riêng nếu không Compose).

## Upload PDF nền, migration và phục hồi hàng đợi

Migration hiện tại là `67ad48c12ef0`, nối từ `4e24e92a8f36`. Chạy `alembic upgrade head` trước khi khởi động phiên bản backend này. Migration chỉ thêm `processing_stage`, `processing_error`, `processing_attempts` và ràng buộc số lần không âm vào `documents`; vẫn giữ tám bảng nghiệp vụ và các trạng thái cũ. Tài liệu READY đang có giữ READY, các trường stage/error cũ để trống và số lần bắt đầu bằng 0; không upload/reindex hai PDF gốc chỉ để áp dụng migration.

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

## Tests — terminal3

```bash
cd /Users/chuoi/DATN/smart-learning-rag/backend
.venv/bin/python -m pytest -q
.venv/bin/python -m ruff check app scripts
.venv/bin/python -m pip check
.venv/bin/python scripts/audit_project_contract.py --write-reports
# Chỉ DB *_test riêng đã tạo; fixtures tạo/drop schema tạm, không main DB.
BUSINESS_TEST_DATABASE_URL=postgresql+psycopg://smart_learning_rag@127.0.0.1:55432/smart_learning_rag_test .venv/bin/python -m pytest tests/business -q
cd ../frontend
npm test
npm run build
```

Browser đầy đủ cần harness TEST-ONLY ở terminal riêng, không thay server app và không trỏ vào main DB:

```bash
cd /Users/chuoi/DATN/smart-learning-rag/backend
# Database browser_test phải tồn tại và được migrate; không đổi tên này thành main DB.
DATABASE_URL=postgresql+psycopg://smart_learning_rag@127.0.0.1:55432/smart_learning_rag_browser_test .venv/bin/alembic upgrade head
.venv/bin/python -m tests.browser_server
```

```bash
cd /Users/chuoi/DATN/smart-learning-rag/frontend
RUN_REAL_BACKEND=1 BROWSER_TEST_API_URL=http://127.0.0.1:8123/api/v1 VITE_API_BASE_URL=http://127.0.0.1:8123/api/v1 PLAYWRIGHT_BROWSERS_PATH=../backend/data/playwright npm run test:e2e
```

Workspace đã cài browser ở đường dẫn trên. Máy mới cài bằng `PLAYWRIGHT_BROWSERS_PATH=../backend/data/playwright npx playwright install chromium` từ frontend. Dừng frontend dev5173 trước browser suite để Playwright tạo đúng server với VITE_API_BASE_URL test. Harness reset **chỉ browser_test**, fixture LLM mock có nhãn. Restart harness trước chạy lại cả suite để reset candidate role/catalog; Ctrl+C dừng sau test. Chạy `npm run test:e2e` không RUN_REAL_BACKEND chỉ chạy ca fixture HTTP và bỏ qua hai ca real backend; không báo “full E2E pass” từ lượt đó.

## Research Web — PDF đã upload

ADMIN mở `http://127.0.0.1:5173/admin/research`, chọn PDF READY, nhập CSV tám cột, lưu/validate rồi chọn các cấu hình retrieval. Không cần copy upload sang thư mục corpus hoặc tự gõ UUID. Bộ **Máy chủ mạng — Pilot 15 câu** đã có một run thật hoàn thành; [mở kết quả](http://127.0.0.1:5173/admin/research?dataset=1d26f125-d5dc-4532-a1f2-51f69fff3f52&run=cdce4e69-2faf-43fc-8896-abd00c173b2e).

`RESEARCH_STORAGE_PATH` mặc định `backend/data/research/runtime`, phải tách khỏi uploads và Chroma ứng dụng; chỉ chạy một backend coordinator. Giữ thư mục này khi restart/backup. Generation/OOS yêu cầu key backend và người dùng chọn rõ lượt retrieval nguồn cùng cấu hình. Không tự đổi config chat.

Hướng dẫn thao tác, chấm thật và export: [USER_GUIDE](USER_GUIDE.md). Bằng chứng đã chạy/giới hạn: [RESEARCH_WEB_ACCEPTANCE](RESEARCH_WEB_ACCEPTANCE.md) và [RESEARCH_RESULTS](RESEARCH_RESULTS.md).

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
