# Nghiệm thu Research Web

Ngày 18/10/2026. Phạm vi: nối các PDF đã upload với evaluation trên web, giữ nguyên PROJECT CONTRACT, RAG interfaces, tám bảng nghiệp vụ và prefix `/api/v1`. Không thêm migration hoặc tự đổi cấu hình chat. Đây là nghiệm thu phần mềm và pilot retrieval; chưa phải nghiệm thu chất lượng LLM hay triển khai Docker.

## Kết quả đã hoàn thành

ADMIN có thể chọn PDF READY, tạo bộ dữ liệu, nhập/xuất CSV tám cột, sửa câu hỏi và chọn nguồn bằng dropdown. Backend giữ UUID ứng dụng, kiểm tra tên gốc/trang PDF và trả lỗi dòng/trường; draft sai vẫn sửa được. CSV trùng tên nguồn không bị gán ID tùy ý.

Lượt retrieval chạy nền, lưu trạng thái và kết quả, có thể mở lại bằng URL. Mỗi lượt giữ bản chụp câu hỏi, cấu hình, PDF và index Chroma riêng. Chỉ một coordinator sở hữu storage; job dang dở được đánh FAILED khi coordinator mở lại, không tự phát lại lời gọi LLM.

Generation/OOS yêu cầu người dùng chọn rõ lượt retrieval hoàn thành, cùng phiên bản câu hỏi và cấu hình đã đo. Kiểm tra key, hash đầu vào và model trước khi queue; dùng nguồn đóng băng kể cả khi upload gốc không còn. Gold `reference_answer` chỉ dùng đánh giá, không được đưa vào ngữ cảnh trả lời.

Chấm thủ công nhận số nguyên 0–2 hoặc null, có revision để tránh ghi đè và không sửa answer/reference. Summary và biểu đồ được tính từ kết quả/điểm đã lưu. CSV/JSON/PNG và PDF snapshot cần ADMIN, kiểm tra allowlist/containment và không có public static path.

## Bằng chứng kiểm tra

| Kiểm tra | Kết quả quan sát |
| --- | --- |
| Baseline trước tích hợp | Backend 417 pass; frontend 24 pass |
| Backend cuối, gồm tích hợp Gemini | **638 passed**, 232 warnings, 109.69 s; không fail/skip |
| Frontend cuối | **40 passed**, 12 test files, 4.61 s |
| TypeScript + Vite production build | PASS, 1.48 s; JS 433.07 kB, gzip 135.64 kB |
| Prettier các file frontend liên quan | PASS |
| Ruff app/scripts và hai file regression | PASS |
| Compile/import, pip check | PASS |
| Audit PROJECT CONTRACT | Toàn bộ kiểm tra CORRECT; không đổi domain/enum/table/API đã quy định |
| Chromium UI có HTTP fixtures | **5 passed**, 3.6 s; desktop/mobile, denied roles, chấm nullable/immutable |
| Chromium dùng backend thật | 1440×1000 và 390×844; 15 câu, 4 cấu hình, 3 PNG tải xong; không tràn ngang toàn trang hoặc pageerror |
| Download qua browser/backend thật | 9 artifacts trả 200, CSV tải thành công; PDF snapshot có header PDF; nosniff trên artifacts |
| Quyền trên backend thật | Không token: 401; STUDENT và LECTURER: 403; UI redirect khỏi trang Research |
| Khôi phục bằng reload | Dataset/run từ URL giữ nguyên, không POST thêm job |
| Guard chọn cấu hình trả phí | Nút bị khóa khi thiếu lượt nguồn/cấu hình; chỉ kiểm tra chọn, không gửi job trả phí |
| Pilot thật | Hai PDF, 117 trang gốc, 15 câu, bốn cấu hình; run COMPLETED |
| Docker Compose | Cấu hình tĩnh hợp lệ; daemon chưa hoạt động nên chưa build/run container |
| Liên kết tài liệu và bản sao exports | 81 local links hợp lệ; SHA-256 của cả 9 artifacts khớp manifest |

118 test API/job-safety là subset của 638, không cộng lần nữa. Các ca worker dùng embedding/Chroma/PDF local thật và chỉ mock LLM/HTTP bên ngoài; các ca UI có fixture không phải số liệu luận văn. Pilot dùng model multilingual thật và nguồn do người dùng upload. Warnings chủ yếu từ PyMuPDF/SWIG và Chroma legacy config, không được trình bày như lỗi test.

Tích hợp Gemini đã kiểm tra provider selection, key riêng, request native REST, retry giới hạn, Unicode, bỏ thought parts và từ chối response bị chặn/cắt/rỗng. Worker Gemini kiểm thử giữ đáp án chuẩn ngoài prompt; metadata/CLI/report guards ghi và đối chiếu provider, tương thích manifest OpenAI cũ. Kiểm tra trước khi có key xác nhận backend từ chối thiếu key trước khi tạo job. Sau khi cấu hình key và khởi động lại backend, Google models trả HTTP 200 và một lần gọi thật qua `GeminiLLMProvider` thành công. Đây là kiểm tra kết nối API, chưa phải đánh giá generation/OOS trên bộ nghiên cứu; xem [GEMINI_SETUP](GEMINI_SETUP.md).

Review độc lập phát hiện hai lỗi biên, đã có test thất bại trước sửa và pass sau sửa: text cell JSON null/int làm editor lỗi; mã câu hỏi chứa `/` không chấm được. Text cell nay thống nhất chuỗi như CSV, page giữ validation riêng; endpoint điểm nhận terminal path để giữ nguyên ID hợp lệ. Reviewer đã đọc lại và xác nhận xử lý hai phát hiện, không thấy thêm blocker trong phạm vi đã rà soát. Không fault-inject process crash giữa nhiều file điểm và không gọi OpenAI thật trong review.

Ảnh chụp từ dữ liệu thật: [desktop](report_assets/research_web_1440.png), [mobile](report_assets/research_web_390.png). Bảng và PNG nghiên cứu: [RESEARCH_RESULTS](RESEARCH_RESULTS.md), [research_tables](report_assets/research_tables.md), [manifest có SHA-256](report_assets/research_web_pilot/pilot_manifest.json).

## Thành phần được thêm hoặc cập nhật

| File/nhóm file | Nhiệm vụ |
| --- | --- |
| `backend/app/schemas/research.py` | Commands HTTP, strict nullable scores; không tạo domain question trùng EvaluationQuestion |
| `backend/app/repositories/research_repository.py` | Dataset/run/result JSON atomic, revision, UUID và path containment |
| `backend/app/services/research_datasets.py` | Nguồn từ DB/upload, CSV, sửa draft, validation |
| `backend/app/services/research_service.py` | Snapshot, coordinator/executor, preflight, lifecycle, exports, scoring |
| `backend/app/evaluation/web_runner.py` | Adapter chạy evaluation core thật trên snapshot web |
| `backend/app/api/v1/research.py` và router/main | 16 routes ADMIN và đóng executor theo lifespan |
| `backend/app/core/config.py`, `.env.example`, `requirements.txt`, Compose | Storage env, FileLock và volume research tách riêng |
| `backend/tests/business/test_research_api.py`, `test_research_job_safety.py` | HTTP, roles, CSV, source, jobs, score, preflight và integrity |
| `backend/tests/evaluation/test_research_repository.py`, `test_web_runner.py` | Repository containment, worker integration và metric thật |
| `frontend/src/api/researchApi.ts`, `pages/ResearchPage.tsx` | Typed HTTP client, chọn dataset/run, polling và khôi phục URL |
| `frontend/src/components/research/` | Workspace/editor, run panel, results/charts, manual scoring và PDF evidence |
| Frontend routes/layout/styles và API error mapping | ADMIN menu/guard, responsive và lỗi tiếng Việt |
| Frontend unit tests và `e2e/research.spec.ts` | Dữ liệu chưa đo/null, revision, polling, manual scoring, mobile |
| README, guides/API/environment/runbook và report assets | Hướng dẫn, hợp đồng HTTP và bằng chứng đo thực tế |

Workspace không có Git; không có commit/PR được tạo. Source checkpoint cục bộ có trước tích hợp; `.env`, PDF uploads và database hiện hữu được giữ nguyên. Pilot tạo thêm runtime filesystem dưới research storage, không sửa record nghiệp vụ hoặc index phục vụ chat.

## Cách chạy và sử dụng

Từ `smart-learning-rag/backend`:

```bash
python3.12 -m venv .venv  # chỉ tạo nếu chưa có
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pytest -q
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Giữ `.env` hiện hữu, cần PostgreSQL của ứng dụng đang chạy. Terminal khác, từ `smart-learning-rag/frontend`:

```bash
npm ci
npm test
npm run build
npm run dev
```

Mở [pilot đã hoàn thành](http://127.0.0.1:5173/admin/research?dataset=1d26f125-d5dc-4532-a1f2-51f69fff3f52&run=cdce4e69-2faf-43fc-8896-abd00c173b2e) bằng ADMIN. Hướng dẫn đầy đủ: [USER_GUIDE](USER_GUIDE.md), [RESEARCH_GUIDE](RESEARCH_GUIDE.md), [RUNBOOK](RUNBOOK.md), [FINAL_DEMO_GUIDE](FINAL_DEMO_GUIDE.md).

## Những phần cần dữ liệu hoặc cấu hình tiếp theo

- **Chưa đánh giá generation/OOS trên bộ nghiên cứu**: key Gemini đã được cấu hình trong backend `.env`, backend đã khởi động lại và kết nối thật với `gemini-3.8-flash` thành công theo [GEMINI_SETUP](GEMINI_SETUP.md). ADMIN cần chọn rõ run/cấu hình để chạy; chưa có citation accuracy từ answer hoặc điểm thủ công. Kiểm tra kết nối không thay số liệu hay manifest retrieval lịch sử; không gửi key qua CSV/frontend.
- Nhãn pilot chưa có duyệt độc lập của con người. Người dùng/giảng viên cần duyệt, mở rộng câu hỏi và tách tập hiệu chỉnh với tập đánh giá cuối.
- `exp_002` đứng đầu pilot có Hit@5 11/12 và MRR 0.8333; không tự áp dụng hoặc gọi là tối ưu tổng quát. Còn lỗi Q004, Q010 và candidate OOS vượt ngưỡng; xem bằng chứng chi tiết trong report.
- Chưa nghiệm thu Docker runtime do daemon local chưa chạy; Compose volume đã khai báo nhưng chưa chứng minh bằng container thực. Chưa triển khai public.
- One-process coordinator và filesystem storage phù hợp phạm vi hiện tại; chưa đo tải đồng thời, crash transaction nhiều file hoặc triển khai đa node.
