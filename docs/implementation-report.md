# Báo cáo triển khai phase 11–40

> Báo cáo lịch sử của phase 11–40: các số kiểm thử, trạng thái nghiên cứu và giới
> hạn trong mục 1–11 phản ánh thời điểm kết thúc các phase đó. Hiện trạng sau
> nâng cấp ngày 21/10/2026 được bổ sung ở mục 12 và [biên bản nghiệm thu mới](GRADUATION_FEATURE_UPGRADE_ACCEPTANCE.md),
> không thay thế hoặc hồi tố số liệu cũ.

## 1. IMPLEMENTED

| Phase | Nội dung |
| --- | --- |
| 11 | LLMProvider, OpenAILLMProvider, timeout/retry/config và HTTP mock tests |
| 12 | RAGPromptBuilder, context JSON và thông báo không đủ thông tin |
| 13 | RAGAnswer, RAGService và chat_rag.py |
| 14 | ExperimentRunner, YAML bốn cấu hình, CLI và audit retrieval |
| 15 | Tám model SQLAlchemy và migration PostgreSQL initial |
| 16 | Tám repository, không chứa logic RAG/JWT/file |
| 17 | Register/login/me, Argon2id, JWT và current user/role dependencies |
| 18 | Admin user list/detail/role/status, bảo vệ admin hoạt động cuối cùng |
| 19 | Major CRUD |
| 20 | Subject CRUD, filter major và unique major_id + code |
| 21 | PDF upload, visibility, trạng thái indexing, lưu chunk, đọc/xóa file |
| 22 | Conversation CRUD, ownership và ba scope |
| 23 | Chat RAG, transaction message/source, kiểm tra document_ids được phép |
| 24 | Router /api/v1, Swagger /docs và versioned docs, CORS, /health |
| 25 | Global error handlers, không trả traceback/password input cho client |
| 26 | Backend unit/API/pipeline tests không cần OpenAI key |
| 27 | Vite + React + TypeScript và cấu trúc folder yêu cầu |
| 28 | AuthContext, ProtectedRoute, RoleGuard, redirect theo role |
| 29 | Student dashboard, ngành/môn, tài liệu và hội thoại |
| 30 | Lecturer workspace, upload SUBJECT/PRIVATE và chat/history |
| 31 | Admin dashboard, users, majors, subjects, documents |
| 32 | Chat sidebar, message list/composer và source cards |
| 33 | HTTP client tập trung và sáu API modules |
| 34 | Responsive desktop/mobile, loading/empty/error/disabled/focus states |
| 35 | Backend/frontend .env.example đầy đủ, không chứa secret thật |
| 36 | README root/backend/frontend, kiến trúc và hướng dẫn kiểm chứng |
| 37 | Seed development idempotent, password từ environment |
| 38 | Audit tên class/schema/interface/enum/table/collection/API |
| 39 | Test backend, PostgreSQL, browser, frontend build và migration |
| 40 | Báo cáo, manifest file, API inventory và naming audit |

## 2. FILES CREATED

Các file chính:

- backend/data/evaluation/experiments.yaml.
- backend/app/core/{enums.py,security.py,error_handlers.py}.
- backend/app/db/{base.py,session.py}; tám models; tám repositories.
- backend/app/services/{auth,user,major,subject,document,conversation,chat}_service.py và indexing_vector_store.py.
- backend/app/schemas/{auth,user,major,subject,document,conversation}.py.
- backend/app/api/{dependencies.py,rag_dependencies.py}; sáu routers v1.
- backend/alembic.ini, alembic/env.py, script.py.mako và initial revision.
- backend/scripts/{chat_rag,run_experiments,seed_dev_data,audit_project_contract}.py.
- tests/business/, test_contract.py, test LLM/prompt/RAG/experiments và browser harness.
- frontend package/config/lockfile, src/{api,components,contexts,hooks,layouts,pages,routes,types,utils}, unit tests và e2e tests.
- docs/{API.md,naming_audit.md,validation.md,frontend-design.md,implementation-report.md}.

[Manifest toàn bộ source](files.md), không bao gồm secrets/cache/runtime artifacts.

## 3. FILES MODIFIED

- backend/app/core/config.py: thêm env LLM/DB/JWT/CORS/upload/seed.
- backend/app/core/exceptions.py: thêm lỗi LLM và domain HTTP.
- backend/app/rag/schemas.py: chỉ bổ sung RAGAnswer; giữ schema cũ.
- backend/app/main.py và api/v1/__init__.py: ghép router, handlers và middleware.
- backend/requirements.txt, .env.example, .gitignore, README và docs/PROJECT_CONTRACT.md.
- backend/app/rag/llms/{base.py,openai_provider.py}, rag/prompt_builder.py, rag/service.py và evaluation/experiment_runner.py: hoàn thiện file placeholder đã có.
- Các module placeholder được hoàn thiện; module RAG phase 0–10 và test cũ không bị viết lại.

## 4. DATABASE

Database ứng dụng: smart_learning_rag. Tables: users, majors, subjects,
documents, document_chunks, conversations, messages, message_sources.

users → documents/conversations; majors → subjects; subjects → documents/
conversations; documents → document_chunks; conversations → messages →
message_sources. Source liên kết documents và có thể liên kết document_chunks.
UUID PK/FK, native enum PostgreSQL, unique/check constraints. Không lưu vectors
trong PostgreSQL. Xem [ER diagram](ARCHITECTURE.md).

## 5. API

[Danh sách đầy đủ method/path sinh từ OpenAPI](API.md).
Business API dùng duy nhất /api/v1. Public register/login, còn lại cần Bearer;
quyền admin/ownership/visibility được kiểm tra server-side.

## 6. FRONTEND ROUTES

- /login, /register; / tự redirect theo phiên/role.
- /student; /student/subjects; /student/documents; /student/conversations; /student/conversations/:conversationId.
- /lecturer; /lecturer/subjects; /lecturer/documents; /lecturer/conversations; /lecturer/conversations/:conversationId.
- /admin; /admin/users; /admin/majors; /admin/subjects; /admin/documents.

## 7. TEST RESULTS

- Backend đầy đủ: 365 passed, 0 failed.
- Cùng business suite chạy trên PostgreSQL thật: 55 passed, 0 failed (không cộng thêm vào 365 như các ca độc lập).
- Frontend Vitest: 19 passed, 0 failed.
- Browser: 6 passed, 0 failed; hai ca nối backend/PostgreSQL/PDF/embedding/Chroma thật, chỉ LLM mock.
- TypeScript + Vite production build: PASS.
- Alembic head 4e24e92a8f36, no new upgrade operations. Đã kiểm tra initial upgrade/downgrade/upgrade trên DB trống trước seed.
- pip check, compileall và lint app: PASS.

Có DeprecationWarning từ PyMuPDF/SWIG, Chroma; không có test failure chưa xử lý.
Xem [hướng dẫn chạy lại](validation.md).

## 8. ENVIRONMENT VARIABLES REQUIRED

DATABASE_URL, JWT_SECRET_KEY, JWT_ALGORITHM, JWT_ACCESS_TOKEN_EXPIRE_MINUTES,
OPENAI_API_KEY, LLM_MODEL_NAME, LLM_TIMEOUT_SECONDS, EMBEDDING_MODEL_NAME,
CHROMA_PERSIST_DIRECTORY, CORS_ORIGINS. Biến bổ sung: APP_NAME, APP_ENV,
API_V1_PREFIX, LOG_LEVEL, EMBEDDING_BATCH_SIZE, EMBEDDING_CACHE_DIR,
LLM_MAX_RETRIES, UPLOAD_DIRECTORY, MAX_UPLOAD_SIZE_MB, DEV_SEED_PASSWORD.
Frontend: VITE_API_BASE_URL. Xem .env.example; không đặt backend secret vào VITE.

Workspace hiện có backend/.env bị Git ignore, JWT/seed password sinh cục bộ,
PostgreSQL riêng port 55432. OPENAI_API_KEY để trống, cần người dùng cấu hình.

## 9. COMMANDS TO RUN

```bash
cd /Users/chuoi/DATN/smart-learning-rag/backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
# Chỉ copy .env.example nếu chưa có .env; sửa DATABASE_URL/JWT/OPENAI theo môi trường.
alembic upgrade head
# Đặt DEV_SEED_PASSWORD trong .env trước khi seed, APP_ENV=development.
python scripts/seed_dev_data.py
python -m uvicorn app.main:app --reload
```

```bash
cd /Users/chuoi/DATN/smart-learning-rag/frontend
npm ci
# Copy .env.example thành .env nếu chưa có; không overwrite cấu hình đang dùng.
npm run dev
```

```bash
cd /Users/chuoi/DATN/smart-learning-rag/backend
.venv/bin/python -m pytest -q
cd ../frontend
npm test
npm run build
PLAYWRIGHT_BROWSERS_PATH=../backend/data/playwright npm run test:e2e
```

Swagger http://localhost:8000/docs; frontend http://127.0.0.1:5173.
Seed accounts admin@example.com, lecturer@example.com, student@example.com;
password lấy từ DEV_SEED_PASSWORD, không có password production mặc định.
PostgreSQL/CLI/evaluation/browser-backend setup đầy đủ tại README/validation.md.

## 10. REMAINING ISSUES

Không có lỗi test/build còn mở. Chưa gọi OpenAI thật vì thiếu key; chưa có corpus
và nhãn nghiên cứu thật nên chưa chạy báo cáo metrics chính thức. Không tạo dữ
liệu nghiên cứu giả.

Chủ ý phiên bản tại thời điểm kết thúc phase 11–40: chỉ PDF có text, chưa OCR/streaming/refresh token/job
queue; indexing đồng bộ, chưa tự recovery sau process crash. Chưa đưa lịch sử
đa lượt vào prompt. SQL/file/Chroma có compensation, không distributed transaction.

Experiment top_k=3 không đo Hit@5; ô đó để trống, MRR có cutoff theo top_k. Đây
là giới hạn phương pháp được ghi rõ, không giả định metric chưa đo.

## 11. NAMING AUDIT

Toàn bộ tên kiểm tra là CORRECT, không có INCONSISTENT/MISSING.
[Bảng Name/Status đầy đủ](naming_audit.md) được tạo bằng import/schema metadata/
method signatures/OpenAPI và AST scan, không dùng kết luận từ tên file đơn thuần.

## 12. BỔ SUNG TRIỂN KHAI NGÀY 21/10/2026

Runtime có OCR cục bộ tùy chọn qua `PDFOCRProcessor` sau loader giữ nguyên, dùng
`vie+eng` theo [OCR_SETUP](OCR_SETUP.md). Chỉ upload mới được xử lý khi bật OCR;
không reindex tài liệu cũ. Follow-up bổ sung chủ đề bằng quy tắc từ USER cùng
hội thoại, mặc định tối đa ba câu/2.000 ký tự; câu hỏi gốc được lưu, không gọi
LLM viết lại hoặc dùng ASSISTANT làm evidence.

Gemini có native streaming qua cùng POST messages với `Accept: text/event-stream`;
provider không hỗ trợ dùng JSON. Delta hiển thị như bản text tạm đến khi kiểm
tra/lưu xong; dừng hoặc mất kết nối đối chiếu lại lịch sử. `evidence_status` chỉ
đánh `CITED` khi mọi nguồn trả về được dẫn rõ; `RETRIEVED_ONLY` cho nguồn chưa đạt
điều kiện đó, `NO_SOURCES` khi rỗng. Đây là cấu trúc citation, không phải điểm
đúng ngữ nghĩa. `RAG_REQUIRE_CITATIONS=false` mặc định giữ fallback QA cũ, có thể
bật để từ chối câu trả lời có nội dung nhưng thiếu citation rõ.

Hybrid vector/BM25 qua RRF là tùy chọn: rank được hợp nhất nhưng score vẫn là
cosine thật; QA giữ thứ tự ứng viên hợp nhất, nguồn hiển thị theo cosine. Mặc
định mã nguồn là OCR/hybrid tắt, follow-up/streaming bật. Các giới hạn còn lại
gồm lỗi OCR/bố cục, tham chiếu ngoài cửa sổ/quy tắc, indexing đồng bộ, refresh
token và transaction chung SQL/file/Chroma. Job nghiên cứu nền nối tiếp có lưu
trạng thái; job dang dở chuyển FAILED khi coordinator mở lại, không tự gọi lại LLM.

Nghiên cứu đã có retrieval V1 Top 5 = 22/24, MRR = 0,84375 trên corpus chưa OCR,
trước nâng cấp. Dataset, study và giao thức gốc không thay đổi. V2 chưa đo,
chưa có duyệt độc lập của con người và không phải tập kiểm định độc lập mới.
Đợt bổ sung không chạy Gemini generation/OOS, không tạo điểm chấm và không có
số đo chứng minh tính năng mới cải thiện chất lượng nghiên cứu. Số kiểm chứng
phần mềm hiện tại được ghi riêng trong biên bản mới, không sửa các bảng lịch sử.
