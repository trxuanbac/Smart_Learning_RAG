# Final Acceptance Report

> Đây là bản nghiệm thu lịch sử ngày 17/10/2026, trước khi tích hợp Research Web và pilot hai PDF. Trạng thái mới, test hiện tại và các phần còn thiếu nằm tại [RESEARCH_WEB_ACCEPTANCE](RESEARCH_WEB_ACCEPTANCE.md) và [RESEARCH_RESULTS](RESEARCH_RESULTS.md). Các số và mục thiếu dữ liệu bên dưới mô tả thời điểm audit cũ.

Audit 2026-10-17. Spec: final-audit-request.txt. Không build lại project, không đổi public RAG methods hoặc tên module/class/enum/table/API. Trạng thái là nghiệm thu theo bằng chứng, không phải kết quả nghiên cứu giả.

## 1. Project status

**PARTIAL**. Phần mềm local và các policy chính có kiểm thử đạt. Chưa có PDF học thuật/nhãn thật, OpenAI key và Docker daemon hoạt động để hoàn thành nghiệm thu thực địa/production.

## 2. Backend

**PASS chức năng đã kiểm thử**. FastAPI thật chạy bằng uvicorn; /health, /docs, /api/v1/docs và /api/v1/openapi.json đều HTTP200. 27 business operations tại /api/v1, /health public; không có route nghiệp vụ prefix khác. Router → service → repository; business service xác định allowed IDs trước RAG. Compile/import/lint và pip check đạt.

## 3. Frontend

**PASS build và kiểm thử chức năng**. Admin user/major/subject/document; Lecturer documents/subjects/QA/history; Student major → subject → document, personal PDF, QA/history. Giữ WorkspaceLayout/route cũ, thêm /student/majors, /student/personal-documents và /student|lecturer/ask. API thật trong runtime, mocks chỉ nằm tests. Chat có loading, disabled send, Enter/Shift+Enter, nguồn backend/excerpt, PDF blob viewer #page có auth. Users có ngày tạo, branding Smart Learning RAG và lỗi VI. Responsive1440/390px có browser checks; source dialog có max-height/scroll cho viewport thấp. Không có npm lint script; không tuyên bố đã chạy lint frontend, đã kiểm tra Prettier/typecheck/build.

## 4. Database

**PASS**. Đúng8 business tables + alembic_version. UUID/FK/nullable/unique/check/native enums/cascades khớp metadata. Fresh database *_test ngẫu nhiên đã upgrade head → check → downgrade base → upgrade head → check, không có new upgrade operations; revision4e24e92a8f36. Database tạm đã xóa; không downgrade/reset DB ứng dụng. Business tests chạy lại trên PostgreSQL thật trong schema tạm riêng.

## 5. Authentication

**PASS policy**. Register student-only, duplicate email, Argon2id, valid/invalid login, missing/invalid/expired JWT, inactive account và public ADMIN injection có tests. JWT role không được tin như nguồn quyền; mỗi request đọc DB. Không có secret production hard-code, .env người dùng được giữ nguyên.

## 6. Authorization

**PASS policy**. Admin-only catalog/users, không khóa/demote admin hoạt động cuối cùng. PRIVATE chỉ uploader/ADMIN đọc, xóa owner/ADMIN; student/lecturer khác bị403 trực tiếp metadata/file. Conversation owner-only kể cả admin. SUBJECT retrieval loại other-subject, PRIVATE, PROCESSING/FAILED. Frontend guard là UX, backend vẫn kiểm tra độc lập. SUBJECT/PUBLIC cho mọi active authenticated user; chưa có enrollment, đúng phạm vi hiện tại.

## 7. Document processing

**PASS trên fixtures**. PDF extension/MIME/header/actual format, empty/invalid/oversize, unsafe basename, raw control-character filename, duplicate display filename và storage UUID đã kiểm tra. UPLOADED → PROCESSING → READY/FAILED, original1-basedpage metadata giữ nguyên. Vector/SQL/file deletion có compensation, source/history FK cascade có test. Chưa OCR hoặc crash-recovery/job queue; xem Known issues.

## 8. RAG

**PARTIAL nghiệm thu thực tế; PASS pipeline tests**. Loader/clean/chunk/embed/store/retriever/RAGService dùng đúng domain objects, model env và cosine score. Cấu hình chung vào API, question/top_k/context/output budgets đã thêm; ngưỡng0.3 là tạm, chưa chọn best. Real multilingual cached model384 dimensions đã chạy smoke pipeline. LLM adapter dùng HTTP mocks trong tests; chưa gọi OpenAI thật do key trống. Empty/no qualifying context trả fallback exact và không gọi LLM.

## 9. Citation

**PARTIAL ngữ nghĩa; PASS transport/metadata/auth**. Sources sinh từ retrieval/SQL, ID/page/FK không parse từ LLM. Browser mở authenticated PDF đúng #page, excerpt từ SQL, reload history, no-store và deny private file được kiểm chứng. Chưa đối chiếu10 câu trên PDF học thuật thật; không đánh PASS source correctness của luận văn chỉ vì trang hiển thị hợp lệ. Full stored chunk preview có thể dài hơn phần context cuối bị cắt vì budget.

## 10. Evaluation

**Tooling: PASS. Real dataset: READY FOR USER DATA. Experiments: READY TO RUN.** Dataset ở data/evaluation giữ contract; data/research có PDF folder trống, questions.csv header-only, answer_evaluation.csv header-only và4 experiment configs. CSV/schema validator báo0 questions/template, --require-non-empty fail đúng. Source validator đối chiếu ID/name/page trước runner. Hit@1/3/5, MRR@top_k, latency đo retrieval thực; OOS riêng, Hit@5 run top_k=3 đểnull. Plot script từ chối no data; không có chart/results nghiên cứu thật được tạo. Manual generation rubric0–2 đã mô tả, chưa tự điền/chấm điểm.

## 11. Security

**PARTIAL production**. Các chính sách auth/role/ownership/path/size/SQL/error secrecy đã kiểm thử; production startup guard DB/JWT/CORS/devseed. Frontend errors không phơi raw technical details, PDF no-store/nosniff và blob lifecycle. Nginx limits đề xuất60 req/min/IP burst 20 và22 MB, chưa container runtime. Chưa public TLS, malware sandbox, per-user quota, full dependency CVE scan hoặc kiểm chứng prompt-injection resistance. SECURITY_CHECKLIST.md ghi rõ PASS/PARTIAL từng mục.

## 12. Performance

**PARTIAL**. Có measure_performance.py cho pages/chunks/indexing/retrieval/LLM/totalRAG. Đã smoke trên fixture với embedding multilingual thật, không publish số đó thành benchmark luận văn. LLM/totalRAG thật chưa đo; output chính thức data/research/results vẫn trống. Index tạm không ảnh hưởng app; cần warm/cold/concurrency measurements trên corpus thật.

## 13. Test results

| Suite | Passed | Failed | Skipped | Evidence |
| --- | ---: | ---: | ---: | --- |
| Backend đầy đủ | 393 | 0 | 0 | pytest -q: 393 passed,202 warnings,80.17 s |
| Business chạy lại PostgreSQL | 62 | 0 | 0 | pytest tests/business: 62 passed,75 warnings,20.98 s |
| Frontend unit | 24 | 0 | 0 | Vitest8 files,24 tests,1.54s |
| Browser Chromium | 6 | 0 | 0 | RUN_REAL_BACKEND=1,6 passed,8.5s |

62 ca PostgreSQL là chạy lại subset của393, không cộng thành455 ca khác nhau. Browser có2 ca full backend/PostgreSQL/PDF/embedding/Chroma với chỉ LLM mock và4 ca HTTP fixture/responsive. Có thêm lượt focus9 LLM provider tests kiểm chứng max_completion_tokens từ config; là subset, không cộng tổng. Warnings từ SWIG/PyMuPDF, legacy Chroma embedding config và Node NO_COLOR/FORCE_COLOR; không có browser unhandled JavaScript error trong real-backend flows. Những bước nghiên cứu/container chưa chạy được ghi PARTIAL ở trên, không bị đếm như pytest skipped.

## 14. Build results

**PASS**. npm run build thực thi TypeScript tsc-b + Vite7.3.7, build cuối1.33s; JS393.49kB/gzip124.85kB, CSS24.87kB/gzip6.55kB. Prettier check PASS, ruff check app scripts PASS, compileall PASS, pip check “No broken requirements found”. E402 chỉ ignore cho standalone scripts bootstrap sys.path. Không có production frontend fake data. Python formatting đã kiểm chứng AST không đổi. Source diagrams là Mermaid, chưa render thành figures nghiên cứu.

## 15. Deployment readiness

**PARTIAL**. backend/Dockerfile, frontend/Dockerfile/nginx.conf, .dockerignore, docker-compose.yml và .env.docker.example đã tạo. Compose static config validation exit0, chưa build/run vì Docker daemon không hoạt động. Không tuyên bố đã deploy. Non-root containers, volumes riêng, one worker Chroma, healthcheck, automatic migration và không automatic seed đã chuẩn bị. Cần secrets/runtime/TLS/CVE scan/backup restore và real smoke trước public release. Local 3 terminal và Compose commands trong RUNBOOK.md.

## 16. Known issues

- Chưa corpus học thuật/nhãn/OpenAI key: chưa xác nhận chất lượng generation, citation hoặc threshold/OOS trên dữ liệu thật.
- Docker daemon tắt; image build/Nginx/rate limits/container volume behavior chưa runtime verified.
- Chỉ PDF text, indexing đồng bộ; SQL/file/Chroma không distributed transaction, process crash có thể để PROCESSING/artifact cần dọn bằng vận hành.
- Chat chưa idempotency key hoặc prompt có lịch sử đa lượt; retry sau timeout có thể tạo exchange trùng nếu request đầu đã commit.
- Một gold source/câu, MRR cutoff khác với top_k, chưa đánh giá multi-page relevance đầy đủ; pipeline tests không thay thế nghiên cứu.
- Dependency ranges chưa lock toàn bộ hoặc CVE scanned; legacy warnings vẫn có, không cần đổi kiến trúc chỉ để giấu warning.
- Workspace chưa có .git/remote; không có Git history để audit secret/commit, không tạo PR/publish.

## 17. Remaining manual tasks

1. Cung cấp PDF học tập có quyền sử dụng, kiểm tra5–10 retrieval questions, điền50–100 câu/nguồn/reference_answer thật và tách tune/test.
2. Đặt OPENAI_API_KEY thật/model có quyền truy cập; chạy actual generation, chấm answer_evaluation và đối chiếu ít nhất 10 citation.
3. Chạy experiments/performance/charts bằng corpus thật, lưu môi trường và chọn defaults sau số liệu; không coithreshold=0.3, chunk=500/100, top_k=5 là best trước đo.
4. Khi cần nghiệm thu Docker, bật daemon và chạy RUNBOOK; đặt secrets/CORS/TLS/backup theo DEPLOYMENT trước public deployment.

Báo cáo file audit: AUDIT_FILE_CHANGES.md. Lệnh chạy: RUNBOOK.md. Envs: ENVIRONMENT.md. Kịch bản demo có phương án lỗi mạng trung thực: DEMO_SCRIPT.md.
