# Kiểm chứng hệ thống

Các test dùng fixture được ghi rõ là kiểm thử, không phải dataset hoặc kết quả
nghiên cứu. Không gọi OpenAI thật trong unit/API/browser tests.

## Backend đầy đủ

Từ backend, sau khi cài requirements và kích hoạt virtualenv:

```bash
python -m pytest -q
python -m pip check
python -m compileall -q app scripts
python scripts/audit_project_contract.py --write-reports
```

Tests mặc định cô lập SQL bằng SQLite có foreign keys. Các pipeline integration
sử dụng PyMuPDF, SentenceTransformer BoW nhỏ tạo cục bộ và Chroma thật. BoW là
fixture kỹ thuật để kiểm tra pipeline, không đo chất lượng embedding tiếng Việt.
OpenAI adapter được kiểm tra bằng HTTP MockTransport, không có API key thật.

## Business suite trên PostgreSQL

Tạo database test bằng tài khoản PostgreSQL có quyền tạo DB:

```bash
createdb --owner=smart_learning_rag smart_learning_rag_test
```

Đặt URL đúng môi trường của bạn (password/port tương ứng):

```bash
BUSINESS_TEST_DATABASE_URL='postgresql+psycopg://smart_learning_rag:YOUR_LOCAL_PASSWORD@localhost:5432/smart_learning_rag_test' \
  python -m pytest tests/business -q
```

Fixture chỉ chấp nhận database PostgreSQL có tên kết thúc `_test`. Mỗi test tạo
schema UUID riêng và xóa đúng schema đó sau khi chạy. Không reset tables của
DB ứng dụng. Native enum PostgreSQL được giữ trong database test.

Trong workspace đã kiểm chứng: cluster riêng tại backend/data/postgres, role
smart_learning_rag, host 127.0.0.1, port 55432. Nếu cluster đã dừng, bật lại từ
backend bằng:

```bash
pg_ctl -D data/postgres -l data/postgres-server.log \
  -o '-h 127.0.0.1 -p 55432 -k /tmp' start
```

Cluster này chỉ dành development cục bộ và đã được tạo riêng; không dùng cấu
hình local trust của cluster kiểm thử cho production. Backend/.env hiện tại
đã trỏ tới database smart_learning_rag trong cluster này.

## Migration

```bash
alembic upgrade head
alembic current
alembic check
```

Đã kiểm chứng vòng upgrade → check → downgrade base → upgrade trên DB development
trống trước khi seed. Không chạy downgrade trên database có dữ liệu cần giữ.

## Frontend

```bash
cd frontend
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Default browser suite gồm HTTP fixture cho upload, role UI và layout; hai test
nối backend thật được skip nếu chưa bật harness. Trên workspace hiện tại Chromium
đã cài trong backend/data/playwright, có thể dùng trực tiếp:

```bash
PLAYWRIGHT_BROWSERS_PATH=../backend/data/playwright npm run test:e2e
```

## Browser nối backend/PostgreSQL thật

Tạo DB riêng và migrate (đổi URL theo PostgreSQL local của bạn):

```bash
cd backend
createdb -h 127.0.0.1 -p 55432 -U smart_learning_rag smart_learning_rag_browser_test
DATABASE_URL='postgresql+psycopg://smart_learning_rag@127.0.0.1:55432/smart_learning_rag_browser_test' \
  .venv/bin/alembic upgrade head
.venv/bin/python -m tests.browser_server
```

Harness chỉ chấp nhận localhost/127.0.0.1 và đúng tên
smart_learning_rag_browser_test. Khi khởi động, nó **reset tám bảng của DB test
này**, tạo tài khoản test, model BoW nhỏ và clear Chroma data/browser-tests/chroma.
Không dùng entry point này để chạy ứng dụng thật. Password fixture chỉ dùng
trong test, khác password development seed. JWT secret được sinh mới mỗi lần.

Ở terminal khác:

```bash
cd frontend
RUN_REAL_BACKEND=1 \
BROWSER_TEST_API_URL=http://127.0.0.1:8123/api/v1 \
VITE_API_BASE_URL=http://127.0.0.1:8123/api/v1 \
PLAYWRIGHT_BROWSERS_PATH=../backend/data/playwright \
  npm run test:e2e
```

Nếu đã cài browser bằng Playwright mặc định thì bỏ PLAYWRIGHT_BROWSERS_PATH.
Harness phải chạy trước khi mở Vite test; không dùng một Vite đang chạy với API
base URL khác. Khởi động lại harness trước khi chạy lại toàn bộ suite để reset
trạng thái tài khoản/dữ liệu.

Hai ca backend thật kiểm tra:

1. Admin tạo ngành/môn, nâng STUDENT thành LECTURER; giảng viên upload SUBJECT;
   sinh viên hỏi trong SUBJECT, nhận sources rồi reload history từ PostgreSQL.
2. Sinh viên upload PRIVATE, tạo PRIVATE_DOCUMENT và hỏi; user khác bị 403 khi
   đọc document và không thấy private document trong UI.

Toàn bộ HTTP/auth/SQL/PDF/chunk/embedding/vector/retrieval/source persistence là
thật. Chỉ LLMProvider được dependency override trong tests/browser_server.py và
câu trả lời có nhãn `LLM mock`. Không dùng output này làm đánh giá luận văn.
Dừng harness bằng Ctrl+C sau khi test xong.

## Kết quả kiểm chứng gần nhất

| Kiểm tra | Kết quả đã chạy |
| --- | --- |
| Backend đầy đủ | 365 passed, 0 failed |
| Business suite trên PostgreSQL | 55 passed, 0 failed (cùng các ca thuộc bộ backend, chạy lại trên PG) |
| Frontend Vitest | 19 passed, 0 failed |
| Frontend production build | PASS |
| Browser suite | 6 passed, 0 failed (2 ca backend thật, LLM mock) |
| Alembic | head 4e24e92a8f36; no new upgrade operations |
| pip check / compileall / lint app | PASS |
| Dataset CSV | 0 câu, template hợp lệ; không tạo metric nghiên cứu |

PyMuPDF/SWIG và Chroma phát sinh DeprecationWarning từ thư viện. Browser tooling
có cảnh báo NO_COLOR/FORCE_COLOR. Các cảnh báo này không phải test failure.
OpenAI thật chưa được gọi vì không có API key; chất lượng ngữ nghĩa cần corpus
và nhãn thật để đánh giá.

## Audit cuối 2026-10-17

Backend393 passed / 0 failed / 0 skipped; PostgreSQL business subset62 passed / 0 failed / 0 skipped; frontend24 passed / 0 failed / 0 skipped; browser6 passed / 0 failed / 0 skipped với RUN_REAL_BACKEND=1. Fresh temporary DB roundtrip migration/check PASS. Build/ruff/compileall/pipcheck/Prettier PASS. Báo cáo mới ở FINAL_ACCEPTANCE_REPORT.md và lệnh hiện tại ở RUNBOOK.md. Report implementation-report.md giữ số liệu lịch sử phase11–40; không phải lần chạy mới. Chưa research thật/LLM key hoặc container build/runtime.
