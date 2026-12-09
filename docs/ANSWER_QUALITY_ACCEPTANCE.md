# Nghiệm thu nâng cấp chất lượng trả lời

Ngày kiểm chứng: **19/10/2026**. Phạm vi là tóm tắt tài liệu, chọn ngữ cảnh QA,
trích dẫn, giao diện câu trả lời và khả năng tái lập đánh giá. Đây là nghiệm thu
chức năng trên ứng dụng hiện có, không phải kết luận chất lượng của luận văn.

## Thay đổi đã thực hiện

| Phần | Hành vi mới |
| --- | --- |
| Tóm tắt tài liệu | RAGService nhận diện yêu cầu toàn tài liệu, dùng DocumentSummaryService đọc văn bản đã lập chỉ mục trong đúng phạm vi; một lần gọi LLM tạo mục riêng từng PDF |
| Câu hỏi cụ thể | Lấy thêm ứng viên, giảm tiêu đề/lời cảm ơn và đoạn trùng lặp, chọn các trang có nội dung; giữ nguyên điểm cosine |
| Nguồn | Kiểm tra liên kết `source:chunk_id` với context thật, trả nguồn được trích dẫn; nhãn Trang lấy từ backend thay nhãn do LLM đặt; từ chối nguồn bịa và không lưu lượt chat lỗi |
| Từ chối | Đúng câu từ chối chuẩn thì không hiển thị nguồn không hỗ trợ, kể cả trước đó truy xuất được ứng viên yếu |
| Trình bày | Markdown có tiêu đề/danh sách/bảng/mã, bỏ HTML và ảnh từ xa; trích dẫn mở PDF qua API có xác thực |
| Lịch sử và nguồn | Chunk ID ổn định khi danh sách nguồn đổi thứ tự; nguồn không còn khả dụng không bị thay bằng nguồn khác |
| Thao tác | Nút Tóm tắt tài liệu theo phạm vi hội thoại, trạng thái đang tổng hợp, ba thẻ nguồn đầu và nút xem tất cả |
| Nghiên cứu | Manifest ghi phiên bản answer policy, giới hạn và Gemini thinking level; không ghép kết quả khác điều kiện |

Rà soát độc lập đã phát hiện và kiểm chứng lỗi khác biệt cách đọc citation giữa
backend/frontend. Bản cuối dùng parser CommonMark (`markdown-it-py`, khai báo
trực tiếp trong requirements) ở backend và chuẩn hóa scheme/decode ID một lần
ở frontend. Liên kết có title, reference definition, autolink, `SOURCE:` viết hoa
và ID percent-encoded được kiểm tra thống nhất; code/ảnh không được tính là
trích dẫn. Nguồn ngoài context bị từ chối trước khi lưu. Kiểm thử đã quan sát lỗi
trước khi sửa, sau đó đạt; rà soát lại không còn phát hiện P1/P2 trong phạm vi này.

Giữ nguyên `/api/v1`, tám bảng nghiệp vụ, các role/enum/domain objects và public
interfaces theo PROJECT CONTRACT. Không migration, không thay Retriever hoặc
VectorStore, không thay số liệu retrieval pilot và không đưa reference_answer
vào prompt. Không yêu cầu upload/reindex lại hai PDF chỉ vì nâng cấp này.

## Các file chính

Các file triển khai chính:

- `backend/app/rag/summary_service.py`: phân loại yêu cầu toàn tài liệu và tổng hợp toàn phạm vi có giới hạn.
- `backend/app/rag/context_selection.py`: chọn context QA, đọc citation CommonMark và xác minh nguồn.
- `backend/app/rag/answer_policy.py`: metadata phiên bản/giới hạn xử lý; `service.py` và `prompt_builder.py` nối vào luồng hiện có.
- `backend/app/core/config.py`, `.env.example`, `docker-compose.yml`: cấu hình tập trung; `requirements.txt` thêm parser citation trực tiếp.
- `backend/app/evaluation/research_io.py`, `research_cli.py`, `research_reporting.py`, `services/research_service.py`: ghi và kiểm tra provenance.
- `frontend/src/components/AnswerContent.tsx`, `SourceList.tsx`, `hooks/useSourcePreview.ts`: Markdown, nguồn mở rộng, preview có xác thực và quản lý blob URL.
- Các component chat/research hiện có dùng chung renderer; không đổi schema/API frontend.
- Test bổ sung tại `backend/tests/rag/test_context_selection.py`, `test_summary_service.py`, `test_answer_policy.py`, `tests/business/test_answer_quality_integration.py`, `tests/evaluation/test_answer_quality_pipeline.py`, `frontend/src/components/AnswerContent.test.tsx` và `frontend/e2e/answer-quality.spec.ts`; các test config/provider/provenance hiện có được mở rộng.

## Kiểm chứng trên hai PDF hiện có

Corpus giữ nguyên UUID:

- `04b7b541-d259-4863-acb7-0cfeedf5547d`: Chương 1 — Tổng quan về cài đặt, cấu hình máy chủ, mạng và triển khai ứng dụng.
- `bd0a1788-3676-4d60-b60b-33f8abff84ae`: Chương 2 — Cấu hình hệ thống mạng, máy chủ.

Gemini dùng model từ env `gemini-3.8-flash`, output budget 8192 và thinking level
`low`. Câu hỏi tóm tắt truy xuất đủ 115 chunks trong phạm vi; sau bỏ nội dung
chỉ có số/lời cảm ơn, lời công bố phạm vi ghi 2 tài liệu và 100 trang văn bản
được dùng. Không coi đây là 100 trang OCR hay toàn bộ nội dung hình ảnh.

| Câu kiểm chứng thực tế | Quan sát |
| --- | --- |
| Tóm tắt nội dung chính của tài liệu. | HTTP 201; có phần riêng cho cả hai PDF, 9 nguồn thật trong lượt HTTP đầu; bao gồm server, phần cứng, quản trị/triển khai, WAN, router, bộ nhớ/khởi động và Cisco IOS |
| Bộ nhớ RAM, NVRAM, ROM và Flash trên router có chức năng gì? | HTTP 201; 3 nguồn thật tại Chương 2 trang 48, 50, 51; câu trả lời phân biệt chức năng và nêu phần ROM chưa được context chi tiết hỗ trợ |
| Công thức tiramisu cần bao nhiêu gam mascarpone? | HTTP 201; đúng câu từ chối chuẩn, 0 nguồn sau kiểm tra bản sửa cuối |
| Lịch sử API | 8 messages trong hội thoại kiểm chứng; các chunk ID được trích dẫn vẫn khớp nguồn khi tải lại |
| Tóm tắt bằng STUDENT | HTTP 201; một lượt Gemini riêng trong hội thoại thuộc sinh viên, 11 nguồn thật, dùng để nghiệm thu UI đúng vai trò |

Lượt HTTP dùng ADMIN để kiểm tra API; UI chat hiện dành cho STUDENT/LECTURER.
Không thêm route quản trị chat hoặc sao chép câu trả lời giữa chủ sở hữu để làm
bằng chứng UI. Hội thoại STUDENT có tên **Kiểm chứng tóm tắt tài liệu — 19/10/2026**.

Hai lần thử tóm tắt ban đầu đã phát hiện lỗi thực tế: hết 4096 output tokens và
vượt giới hạn 16 nguồn ban đầu. Cả hai đều rollback, không lưu câu trả lời dở
dang. Bản cuối dùng prompt cô đọng, giới hạn 30 nguồn và cấu hình Gemini kể trên.
Một câu OOS được kiểm tra lại sau khi sửa việc trình bày nguồn; câu OOS cũ trong
hội thoại nghiệm thu được giữ nguyên trong lịch sử, không sửa thành kết quả mới.

Bằng chứng HTTP đã bỏ text trích nguồn khỏi artifact công khai trong repo:
[answer_quality_acceptance.json](report_assets/answer_quality_acceptance.json)
và [answer_quality_student.json](report_assets/answer_quality_student.json).
Bản có text nguồn để đối chiếu cục bộ nằm trong thư mục bị bỏ qua
`backend/data/acceptance/`; không dùng làm bộ kết quả nghiên cứu.

## Kiểm thử và giới hạn

- Backend: **733 tests đạt**, 260 cảnh báo deprecation từ PyMuPDF/Chroma; không có test thất bại.
- Frontend: **57 tests đạt**; TypeScript/Vite production build và Prettier đạt.
- Ruff cho app/scripts, compileall, pip check đạt; **63 kiểm tra contract CORRECT**, không vi phạm.
- Playwright kiểm thử giao diện bằng fixture ở 1440px và 390px: Markdown an toàn, mở nguồn 403 rồi thử lại, nguồn bị xóa, bảng/mã cuộn cục bộ, đổi rank sau reload, gửi đúng câu hỏi tóm tắt và khóa thao tác khi chờ. Fixture không phải dữ liệu nghiên cứu.
- Trình duyệt với câu trả lời Gemini thật: cả 1440px và 390px có tiêu đề/danh sách, trích dẫn mở PDF HTTP 200 đúng trang 2, tải lại vẫn đúng nguồn, không tràn ngang và không có lỗi JavaScript. Không mock API trong lượt này.
- Bốn câu trả lời Gemini đã lưu được đọc lại qua parser citation CommonMark cuối cùng và vẫn khớp toàn bộ chunk ID nguồn; bước này không gọi LLM thêm.
- Nguồn PDF và 9 artifacts retrieval pilot giữ nguyên SHA-256; bộ pilot vẫn 15 câu. Không chạy generation/OOS trên bộ nghiên cứu và không tạo điểm correctness/faithfulness/citation thay người duyệt.

Lệnh tái kiểm tra từ backend:

```bash
.venv/bin/python -m pytest -q --tb=short
.venv/bin/ruff check app scripts
.venv/bin/python scripts/audit_project_contract.py
```

Từ frontend:

```bash
npm test
npm run build
PLAYWRIGHT_BROWSERS_PATH=../backend/data/playwright npx playwright test e2e/answer-quality.spec.ts
```

Ảnh fixture: [desktop](report_assets/answer_quality_fixture_1440.png),
[điện thoại](report_assets/answer_quality_fixture_390.png). Ảnh này dùng dữ liệu
kiểm thử cố ý có link sai và chuỗi độc hại để kiểm tra renderer.

Ảnh câu trả lời thật: [desktop](report_assets/answer_quality_real_1440.png),
[điện thoại](report_assets/answer_quality_real_390.png). Chi tiết kiểm tra:
[answer_quality_browser.json](report_assets/answer_quality_browser.json).

Hiện tại tóm tắt toàn phạm vi có giới hạn đầu vào 1000 chunks/40000 ký tự text;
quá giới hạn thì yêu cầu chọn ít tài liệu hơn, chưa có tóm tắt phân cấp cho corpus
lớn. Source limit kiểm tra sau sinh; document count không thể vừa source budget
được phát hiện trước gọi LLM. Không OCR và chưa đưa lịch sử nhiều lượt vào prompt.
Nhận diện yêu cầu toàn tài liệu là deterministic; câu hỏi theo chủ đề vẫn dùng QA.

Rerank là heuristic phục vụ sinh câu trả lời, chưa phải mô hình đã được chứng
minh bằng thực nghiệm. Kiểm tra chunk ID xác nhận nguồn tồn tại; vẫn cần người
duyệt kiểm tra từng khẳng định có được đoạn nguồn hỗ trợ đầy đủ hay không. Điểm
cosine không phải xác suất câu trả lời đúng. Những lần Gemini sinh khác nhau có
thể có cấu trúc/số nguồn khác nhau.

Vite hiện có advisory bundle JS khoảng 596 kB (gzip 187 kB); build đạt,
chưa tách bundle theo trang. Chưa nghiệm thu Docker runtime trong đợt này.
Các câu trả lời cũ không tự được viết lại. Xem [USER_GUIDE](USER_GUIDE.md),
[RAG_PIPELINE](RAG_PIPELINE.md) và [RESEARCH_GUIDE](RESEARCH_GUIDE.md).
