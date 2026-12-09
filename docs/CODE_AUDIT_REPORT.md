# Code Audit Report

> Bản ghi lịch sử trước đợt hoàn thiện luận văn ngày 19/10/2026. Những nhận xét thiếu PDF/key/kết quả bên dưới mô tả thời điểm cũ; trạng thái hiện tại xem [RESEARCH_RESULTS](RESEARCH_RESULTS.md), [ANSWER_QUALITY_ACCEPTANCE](ANSWER_QUALITY_ACCEPTANCE.md) và [giao thức đã khóa](research/study_protocol.json).

## Correct

Giữ nguyên repository smart-learning-rag, /api/v1, năm enums, tám business tables và public RAG/evaluation interfaces. Không LangChain, không import cycle phát hiện qua import/audit/compile/test. Routes mỏng; services giữ authorization/transactions; repositories query/flush; RAG core độc lập DB nghiệp vụ. Domain DocumentPage/DocumentChunk/RetrievedChunk không thay đổi field. Tests cũ được giữ nguyên ngoại trừ expected UI format score theo yêu cầu hai chữ số.

Config env, Argon2/JWT, role check, private documents, conversation scope/ownership, PDF pipeline và history/source đã có. UUID/FK/nullable/unique/check/cascade khớp initial migration. API endpoints không trùng method/path và không prefix nghiệp vụ khác. Existing app chạy không tải model tại startup. Official dataset trước và sau audit đều header-only, không có kết quả nghiên cứu giả.

## Inconsistent

Đã phát hiện trước sửa: API upload/chat dùng default chunk/retrieval tại call site, chưa nhận đầy đủ env chung; frontend thông báo service error400/409/422 còn tiếng Anh; source chỉ tải PDF, chưa xem ngay; bảng user thiếu ngày tạo; prompt/generation chưa có ngân sách hữu hạn. Không phát hiện naming contract sai.

## Missing

Trước audit thiếu research folder/templates, kiểm tra nhãn với PDF, plot/performance CLI, Docker artifacts, security/acceptance/demo/report-assets docs và một số tests âm tính về scope/storage. Các mục này đã bổ sung. Thiếu dữ liệu thật, OpenAI key, generation/citation manual evaluation và container runtime verification vẫn được giữ là pending.

## Fixed

- Settings tập trung RAG chunk/overlap/top_k/threshold/budget; business service truyền rõ vào pipeline, signatures public không đổi.
- Cấu hình LLM model blank bị từ chối; context/question/top_k/output có giới hạn; nguồn trả về đúng evidence đã gửi LLM. Startup production có guard DB/JWT/CORS/seed.
- Filename control characters bị400, UUID storage/safe basename giữ nguyên; file response no-store/nosniff.
- Source response thêm text nullable từ SQL; UI có authenticated blob PDF viewer đúng #page và excerpt, cleanup URL; score hai chữ số, user created date, Smart Learning RAG và error tiếng Việt.
- Bổ sung navigation Student Ngành học → Môn học, Tài liệu cá nhân owner+PRIVATE, và Hỏi đáp/Lịch sử riêng trên service/API hiện có; không đổi route cũ.
- Dataset source validator kiểm tra ID/tên/page bounds trên PDF trước experiment; chart script không tạo chart từ template; performance dùng index tạm tách app.
- Thêm tests hai READY PDF cùng môn, loại private/khác môn/FAILED/PROCESSING; OOS trên index không rỗng không gọi LLM; xóa nguồn/history cascade; MIME/oversize/path/control filename và production settings.
- Thêm ruff.toml: chỉ ignore E402 ở standalone CLI vì phải bootstrap sys.path trước app imports; không tắt lint app hoặc unused imports.
- Chuẩn hóa hai tên file tài liệu API.md/ARCHITECTURE.md đúng yêu cầu mới (case-only trên filesystem macOS); đổi audit output thành API_INVENTORY.md để không ghi đè tài liệu giải thích API. Không đổi module/class/table/route.

## Remaining

Chưa có PDF học thuật thật/50–100 nhãn và key nên chưa thể kiểm chứng chất lượng trả lời/ngưỡng OOS/10 citation hoặc benchmark luận văn. Docker CLI có, daemon chưa chạy; Compose static validation đạt, chưa build/run image. Chưa queue/recovery sau crash, OCR, message idempotency hoặc enrollment. Dependency ranges chưa lock đầy đủ/CVE audited. Xem FINAL_ACCEPTANCE_REPORT.md, SECURITY_CHECKLIST.md và PERFORMANCE.md; không kết luận production ready chỉ từ unit test.
