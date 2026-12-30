# API — smart-learning-rag

Duy nhất prefix nghiệp vụ `/api/v1`. Bearer JWT cho mọi endpoint trừ register/login; `/health` public. Swagger `/docs` hoặc `/api/v1/docs`, schema `/api/v1/openapi.json`. Runtime OpenAPI là nguồn chi tiết field/validation, bảng dưới ghi shape thật và policy service.

| Method / Path | Role / policy | Request | Success response | Errors |
| --- | --- | --- | --- | --- |
| POST `/api/v1/auth/register` | Public | RegisterRequest | 201 UserResponse | 409 duplicate email; 422 validation; 500 |
| POST `/api/v1/auth/login` | Public | LoginRequest | 200 TokenResponse | 401 bad/disabled account; 422; 500 |
| GET `/api/v1/auth/me` | Any active user | Path/query only | 200 UserResponse | 401, 403 if role denied, 422, 500 |
| PUT/GET/DELETE `/api/v1/auth/me/avatar` | Any active user, own account only | PUT multipart `file` (JPEG/PNG/WebP by signature, ≤ 512 KB) | PUT/DELETE 200 UserResponse; GET 200 image bytes (`no-store`, `nosniff`) | 400, 401, 404 when no photo, 422 |
| GET `/api/v1/users` | ADMIN | Query `q?`, `role?` (STUDENT/LECTURER/ADMIN), `is_active?`, `offset`, `limit`; `X-Total-Count` theo bộ lọc | 200 list[UserResponse] | 401, 403 if role denied, 422, 500 |
| GET `/api/v1/users/{user_id}` | ADMIN | Path/query only | 200 UserResponse | 401, 403, 404, 409, 422, 500 |
| PATCH `/api/v1/users/{user_id}/role` | ADMIN | UserRoleUpdate | 200 UserResponse | 401, 403, 404, 409, 422, 500 |
| PATCH `/api/v1/users/{user_id}/status` | ADMIN | UserStatusUpdate | 200 UserResponse | 401, 403, 404, 409, 422, 500 |
| GET `/api/v1/majors` | Any active user | Path/query only | 200 list[MajorResponse] | 401, 403 if role denied, 422, 500 |
| POST `/api/v1/majors` | ADMIN | MajorCreate | 201 MajorResponse | 401, 403, 404, 409, 422, 500 |
| GET `/api/v1/majors/{major_id}` | Any active user | Path/query only | 200 MajorResponse | 401, 403, 404, 409, 422, 500 |
| PUT `/api/v1/majors/{major_id}` | ADMIN | MajorUpdate | 200 MajorResponse | 401, 403, 404, 409, 422, 500 |
| DELETE `/api/v1/majors/{major_id}` | ADMIN | Path/query only | 204 empty | 401, 403, 404, 409, 422, 500 |
| GET `/api/v1/subjects` | Any active user | Path/query only | 200 list[SubjectResponse] | 401, 403 if role denied, 422, 500 |
| POST `/api/v1/subjects` | ADMIN | SubjectCreate | 201 SubjectResponse | 401, 403, 404, 409, 422, 500 |
| GET `/api/v1/subjects/{subject_id}` | Any active user | Path/query only | 200 SubjectResponse | 401, 403, 404, 409, 422, 500 |
| PUT `/api/v1/subjects/{subject_id}` | ADMIN | SubjectUpdate | 200 SubjectResponse | 401, 403, 404, 409, 422, 500 |
| DELETE `/api/v1/subjects/{subject_id}` | ADMIN | Path/query only | 204 empty | 401, 403, 404, 409, 422, 500 |
| POST `/api/v1/documents` | STUDENT: PRIVATE; LECTURER: PRIVATE/SUBJECT; ADMIN: all | multipart: file PDF, visibility, subject_id? | 201 DocumentResponse | 400 invalid PDF/size/MIME; 401/403/404/422; 500 |
| GET `/api/v1/documents` | Active user; PRIVATE uploader/ADMIN only | Path/query only | 200 list[DocumentResponse] | 401, 403 if role denied, 422, 500 |
| GET `/api/v1/documents/{document_id}` | Active user; PRIVATE uploader/ADMIN only | Path/query only | 200 DocumentResponse | 401, 403, 404, 409, 422, 500 |
| PATCH `/api/v1/documents/{document_id}` | Uploader / ADMIN, theo quyền tải lên | DocumentMetadataUpdate | 200 DocumentResponse | 401, 403, 404, 409, 422, 500 |
| DELETE `/api/v1/documents/{document_id}` | Uploader / ADMIN | Path/query only | 204 empty | 401, 403, 404, 409, 422, 500 |
| GET `/api/v1/documents/{document_id}/file` | Active user; PRIVATE uploader/ADMIN only | Path/query only | 200 PDF bytes | 401, 403, 404, 409, 422, 500 |
| POST `/api/v1/conversations` | Owner; create/list current user | ConversationCreate | 201 ConversationResponse | 401, 403, 404, 409, 422, 500 |
| GET `/api/v1/conversations` | Owner; create/list current user | Path/query only | 200 list[ConversationResponse] | 401, 403 if role denied, 422, 500 |
| GET `/api/v1/conversations/{conversation_id}` | Owner; create/list current user | Path/query only | 200 ConversationDetail | 401, 403, 404, 409, 422, 500 |
| DELETE `/api/v1/conversations/{conversation_id}` | Owner; create/list current user | Path/query only | 204 empty | 401, 403, 404, 409, 422, 500 |
| POST `/api/v1/conversations/{conversation_id}/messages` | Owner; create/list current user | MessageCreate | 201 ChatResponse | 401, 403, 404, 409, 422, 500 |
| GET `/health` | Public | Path/query only | 200 object | — |

## Request / response semantics

`PATCH /api/v1/documents/{document_id}` nhận `visibility` và `subject_id` (UUID, tùy chọn). Phạm vi `SUBJECT` yêu cầu mã môn và quyền tải lên môn đó. Chuyển sang `PRIVATE` sẽ bỏ liên kết môn học. Thao tác giữ nguyên tệp và các vector đã lập chỉ mục.

`GET /api/v1/documents/{document_id}/content` bổ sung nội dung Word READY theo `{document_id, document_name, location_type: "SEGMENT", segments: [{segment_number, text}]}`; kiểm tra quyền như tải tệp và trả `Cache-Control: no-store`. Không trả HTML hoặc PDF giả. `GET .../file` giữ đường dẫn và trả MIME/tệp gốc tương ứng. Response nguồn tin nhắn có thêm `location_type: "PAGE" | "SEGMENT"`; `page_number` là vị trí đoạn với Word, trang vật lý với PDF.

Upload tài liệu nhận thêm DOC/DOCX trên cùng endpoint `POST /api/v1/documents` với một `file` mỗi request. Giao diện tải nhiều tệp bằng các request tuần tự. Word được lưu nguyên bản; `file_name`, `mime_type`, `file_size` phản ánh DOC/DOCX gốc. Hạn mức dung lượng tính byte tệp gốc. DOCX đọc XML trực tiếp, DOC trích xuất văn bản cục bộ, không tạo PDF. Word không trích xuất được giữ FAILED để thử lại hoặc tải xuống tệp gốc. Xem MULTI_FILE_WORD_UPLOAD.

- RegisterRequest: full_name, email, password; role extra bị422. Response UserResponse không chứa password_hash. LoginRequest: email/password JSON, không form OAuth. TokenResponse: access_token và token_type=bearer. /auth/me trả profile DB hiện tại.
- UserRoleUpdate: {"role":"LECTURER"}; UserStatusUpdate: {"is_active":false}. Không demote/disable admin hoạt động cuối cùng; trả409.
- MajorCreate/Update: code, name, description?; SubjectCreate/Update thêm major_id. PUT schema cụ thể ở Swagger. List hỗ trợ offset0/limit100, cap500; subjects filter major_id. FK đang được dùng khi xóa trả409.
- DocumentResponse gồm id/uploader_id/subject_id/file_name/mime_type/file_size/visibility/processing_status/created_at/updated_at. Không có physical path. List filters subject_id, visibility, processing_status, uploader_id, offset/limit. Upload synchronous trả201 ngay cả khi indexing cuối FAILED: client phải đọc processing_status; không coi201 là READY. MIME/empty/header sai trả400 trước lưu document. Actual PDF hỏng hoặc không có text phát hiện trong pipeline được giữ FAILED để người dùng xóa/thử lại.
- GET file: application/pdf attachment, Cache-Control:no-store, nosniff; frontend fetch Bearer → blob → viewer #page. Không có public URL tĩnh cho PRIVATE.
- ConversationCreate: title? (default VI), scope, subject_id?, document_id?, selected_document_ids?. SUBJECT chỉ subject_id (kèm selected_document_ids tùy chọn để hỏi chung toàn môn hoặc lọc một tập con tài liệu READY thuộc phạm vi môn/cá nhân hợp lệ; PATCH `/api/v1/conversations/{id}` cho phép cập nhật trực tiếp `selected_document_ids` ngay trong hội thoại); DOCUMENT/PRIVATE_DOCUMENT cần document_id, validate scope/ownership server. ConversationDetail gồm messages thời gian tăng dần; MessageResponse content/role/sources. Xóa document có thể xóa trực tiếp conversation document theo FK.
- Trong luồng SSE, sự kiện `status` có trường `stage` (`retrieving`, `generating`, `validating` hoặc `saving`). Khi tạo và kiểm tra câu trả lời, `source_count` có thể cho biết số đoạn ngữ cảnh đã chọn. Một số bước có thể được bỏ qua.
- MessageCreate nhận `{"content":"Câu hỏi của bạn","answer_language":"vi"}`; `answer_language` tùy chọn, chỉ `vi`/`en`, mặc định `vi`, áp dụng cho JSON và SSE trên cùng endpoint messages. Client không được truyền tùy ý document_ids, top_k hoặc role để tăng phạm vi. ChatResponse gồm user_message và assistant_message. Sources có id/document_id/document_chunk_id?/document_name/chunk_id?/page_number/score/rank/text?. text là chunk SQL nếu còn; source metadata do backend cung cấp, không parse từ LLM. Exchange chỉ commit khi generation và source validation thành công; lỗi rollback cả USER/ASSISTANT. Chưa idempotency key cho retry request. Xem ngôn ngữ câu trả lời.

## Research API — ADMIN

Mọi endpoint dưới `/api/v1/research` dùng `require_admin`: thiếu/không hợp lệ JWT
trả 401, tài khoản active khác ADMIN trả 403. Bảng dùng prefix `/research`
cho ngắn; UUID trong path là ID dataset/run/document tương ứng.

| Method / Path | Request | Success response | Policy/lỗi chính |
| --- | --- | --- | --- |
| GET `/research/documents` | — | 200 ResearchDocument[] | Chỉ PDF READY có file đọc được, nằm trong upload storage |
| GET `/research/configs` | — | 200 ExperimentConfig[] | Cấu hình từ `data/research/evaluation/experiments.yaml` |
| GET `/research/datasets` | — | 200 ResearchDataset[] | Các bộ dữ liệu đã lưu |
| POST `/research/datasets` | `ResearchDatasetCreate` | 201 ResearchDataset | 400 nếu document không READY/không an toàn/trùng |
| GET `/research/datasets/{id}` | — | 200 ResearchDataset | 404 nếu không có |
| PUT `/research/datasets/{id}/questions` | `ResearchQuestionsUpdate` | 200 ResearchDataset | 409 revision cũ; 400 vượt giới hạn/cột dư |
| POST `/research/datasets/{id}/questions/import` | Multipart `file`, `expected_revision` | 200 ResearchDataset | File `.csv`, UTF-8/BOM, đúng tám cột; 400 format/size; 409 revision cũ |
| POST `/research/datasets/{id}/validate` | — | 200 ResearchDataset | Tính lại lỗi nguồn/câu hỏi; lỗi từng dòng trong `validation` |
| GET `/research/datasets/{id}/questions.csv` | — | 200 CSV UTF-8 BOM | Tám cột chính thức; attachment, no-store |
| GET `/research/runs` | Query `dataset_id?` UUID | 200 ResearchRun[] | Lịch sử lưu bền vững |
| POST `/research/runs` | `ResearchRunCreate` | 202 ResearchRun | Preflight rồi snapshot/queue; 400 lựa chọn/dữ liệu/key; 409 dataset đang chạy |
| GET `/research/runs/{id}` | — | 200 ResearchRun | PENDING/RUNNING/COMPLETED/FAILED; 404 nếu không có |
| GET `/research/runs/{id}/results` | — | 200 ResearchResults | Run chưa COMPLETED có list rỗng/summary null |
| PUT `/research/runs/{id}/scores/{question_id}` | `ResearchScoreUpdate` | 200 ResearchResults | Chỉ generation COMPLETED; 409 revision/trạng thái; 404 câu không thuộc run |
| GET `/research/runs/{id}/artifacts/{name}` | Tên file trong allowlist | 200 CSV/JSON/PNG bytes | Chỉ run COMPLETED; 409 chưa hoàn thành; 404 tên/file không được phép |
| GET `/research/runs/{id}/documents/{document_id}/file` | — | 200 PDF snapshot | Chỉ document thuộc run; inline, no-store, nosniff; 404 nếu không có |

`ResearchDocument` gồm `id`, `file_name`, `subject_id`, `subject_name`,
`visibility`, `uploader_id`, `page_count`, `file_size`; không có physical path.
`ExperimentConfig` gồm `experiment_id`, `chunk_size`, `chunk_overlap`, `top_k`.

`ResearchDatasetCreate`: `{name, document_ids}`; tên 1–200 ký tự, chọn 1–20 UUID
khác nhau. `ResearchDataset`: `id,name,document_ids,revision,questions,validation,
created_at,updated_at`. Câu hỏi dùng đúng tám field của CSV chính thức:

```text
question_id, question, reference_answer, expected_document_id,
expected_document_name, expected_page_number, question_type, notes
```

`ResearchQuestionsUpdate`: `{questions, expected_revision}`; tối đa 1000 dòng,
5 MB, chỉ tám tên cột đó. Import thay toàn bộ câu hỏi đã lưu. CSV sai cấu trúc
bị từ chối; dòng đọc được nhưng sai domain/source vẫn lưu làm bản nháp, trả
`validation={valid,valid_rows,invalid_rows,question_type_counts,errors}` với
`errors=[{row,question_id,field,message}]`. `row` bắt đầu 1 theo record dữ liệu;
không phải số dòng vật lý của field nhiều dòng. Validation hợp lệ không xác
nhận đáp án chuẩn đã được duyệt đúng ngữ nghĩa.

Thiếu source ID chỉ tự điền khi tên PDF gốc khớp chính xác và duy nhất trong
corpus đã chọn; có ID đúng nhưng tên trống có thể điền tên gốc. UUID sai hoặc tên
trùng không được đổi âm thầm. Lưu/import tăng revision; kiểm tra lại dữ liệu
không đổi giữ revision, thay đổi nguồn/validation có thể tạo revision mới.

`ResearchRunCreate` luôn có `dataset_id`, `kind`; không cho client truyền file
path/index path/model/API key. `kind` là `RETRIEVAL`, `GENERATION` hoặc
`OUT_OF_SCOPE`. Retrieval phải chọn rõ `experiment_ids` có trên server, không
trùng. Generation/OOS phải có `source_run_id` retrieval COMPLETED cùng dataset
revision và một `experiment_id` thuộc lượt đó (Top K ≤ 20). Có thể truyền
`score_threshold` hữu hạn trong [−1,1]; bỏ qua dùng mặc định backend.
Nếu model embedding backend đã đổi so với lượt nguồn, phải đo retrieval mới.

Khi thiếu `OPENAI_API_KEY` backend hoặc loại câu cần đánh giá, generation/OOS bị
từ chối trước khi queue. Người vận hành cung cấp key/model và người dùng chọn
cấu hình; API không tự chọn best hay tạo kết quả giả. Retrieval không gọi LLM.
Mỗi lượt dùng snapshot giữ UUID/tên gốc, câu hỏi/config/hash và index tách khỏi
Chroma ứng dụng. Generation/OOS dùng snapshot lượt nguồn đã chọn, không mở lại
PDF upload gốc; việc đọc kết quả/PDF snapshot cũ không phụ thuộc upload còn tồn tại.

`ResearchRun` gồm `id,dataset_id,dataset_revision,kind,status,experiment_ids,
experiment_id,source_run_id,created_at,started_at,finished_at,error,stage,
score_threshold`. 202 xác nhận job được lưu/queue, không phải đã đo thành công.
Poll GET run để đợi COMPLETED. Mỗi dataset chỉ có một job PENDING/RUNNING;
backend executor xử lý nối tiếp, một coordinator sở hữu storage. Job bị process
bỏ dở được đánh FAILED khi coordinator mở lại, không tự replay paid calls.

`ResearchResults` gồm `run,retrieval,ranking,generation,out_of_scope_results,
manual_scores,citation,out_of_scope,performance,artifacts,model_information`.
`artifacts` là tên file được phép, không là đường dẫn. Chưa đo trả null/list
rỗng; Top K = 3 có Hit@5 null và không tham gia xếp hạng chính. MRR là MRR@top_k;
Hit/MRR loại OOS khỏi mẫu số; latency vẫn có OOS. Citation tự động chỉ match
UUID/page; OOS dùng exact-refusal rule được mô tả trong [RESEARCH_GUIDE](RESEARCH_GUIDE.md).

`manual_scores={revision,rows,summary}` chỉ có sau generation. `ResearchScoreUpdate`
gồm `correctness_score`, `faithfulness_score`, `citation_score` là integer strict
0–2 hoặc null; `notes` tối đa 5000 ký tự; `expected_revision` bắt buộc. Không nhận
boolean, chuỗi số hoặc số thực làm điểm. Null/CSV trống không tính như 0; summary
có denominator mỗi tiêu chí. Request này cập nhật trọn các ô điểm/notes của một
câu, nên client gửi cả ba giá trị muốn giữ. Reference/system answer bất biến;
điểm được đối chiếu answer thật trước khi xuất summary/chart.

Download chỉ nhận tên trong allowlist và file đã sinh của run. Raw `run.json`,
fulltext audits và path tùy ý không được export qua route artifacts; PDF snapshot
có route ADMIN riêng. Không public static `RESEARCH_STORAGE_PATH`. Storage mặc
định `backend/data/research/runtime`, được cấu hình bằng `RESEARCH_STORAGE_PATH`
và lưu ngoài tám bảng nghiệp vụ. Xem [USER_GUIDE](USER_GUIDE.md) để dùng workflow web.

## Hoàn thiện tải trùng và phản hồi ngày26/10/2026

`POST /api/v1/documents` trả `201` và `reused=false` khi tạo mới; `200` và `reused=true` khi dùng lại tệp cùng tên/nội dung trong cùng tài khoản/phạm vi. Trạng thái xử lý và quota của tài liệu có sẵn giữ nguyên. Hash/snapshot không trả qua metadata. GET Word content dùng snapshot đã lập chỉ mục để giữ vị trí nguồn; bản ghi cũ chưa có snapshot dùng native-only.

`PUT /api/v1/conversations/{conversation_id}/messages/{message_id}/feedback` nhận rating `HELPFUL|UNHELPFUL`, reason tùy chọn `INCORRECT|MISSING_CONTEXT|WRONG_SOURCES|UNCLEAR|OTHER`, note tối đa1.000 ký tự. DELETE cùng đường dẫn204. Chỉ chủ hội thoại còn quyền đọc phạm vi được cập nhật câu ASSISTANT. GET detail/PUT/DELETE không cache; response message thêm nullable `feedback_rating`, `feedback_reason`, `feedback_note`, `feedback_updated_at`. Đây là ý kiến người dùng, không phải nhãn hay số đo correctness. Chi tiết tại hướng dẫn hoàn thiện.

## Error format

Domain error: {"detail":"safe message"}; validation422: detail là list loc/msg/type, không trả input/password/context. 401 có WWW-Authenticate:Bearer; inactive/token expired cũng401. Ownership violation403, missing404, unique/FK conflict409. Lỗi nội bộ/LLM/storage500 trả detail generic, stack chỉ log server. Frontend chuyển known errors sang tiếng Việt, không đưa raw backend technical text vào UI. Nginx deployment còn có413 request quá lớn/429 rate limit; không coi đó là FastAPI schema mới.

PUBLIC/SUBJECT tài liệu yêu cầu đăng nhập, không có enrollment. ADMIN có thể đọc PRIVATE document nhưng không đọc hội thoại của người khác. Lệnh audit cập nhật API_INVENTORY.md từ OpenAPI và naming_audit.md; không ghi đè tài liệu này. Các ví dụ request trong tài liệu chỉ minh họa shape, không phải dataset/measurement nghiên cứu.

Word `/content` có metadata `fidelity: EXTRACTED_TEXT`, `physical_page_numbers_available: false`. `/file` và `/content` kiểm original size/checksum đã có, trả409 khi không khớp; legacy thiếu checksum không tự được ghi bổ sung khi đọc. Giữ nguyên tệp gốc không phải chứng nhận web đã hiển thị đúng phân trang Word.

## Quản lý tài liệu ADMIN theo người tải

Giữ `GET /api/v1/documents` trả array + `X-Total-Count`, tham số `offset/limit/q/visibility/processing_status/uploader_id/subject_id`. Thêm `shared_only=true` (PUBLIC hoặc SUBJECT), `file_type=PDF|DOC|DOCX`, `date_from/date_to=YYYY-MM-DD` theo ngày lịch Việt Nam UTC+7, bao gồm ngày cuối. Shared cùng PRIVATE, ngày đảo ngược/không hợp lệ hoặc ngày 0001-01-01 trả422. Sắp xếp giữ `created_at DESC, id`.

Metadata thêm `uploader: {id,full_name,email,role,is_active}` chỉ cho ADMIN, vai trò khác nhận null. Không trả đường dẫn kho hoặc làm lộ email người tải qua màn học tập.

`GET /api/v1/documents/status-counts` trả `{total,uploaded,processing,ready,failed}`: mặc định chỉ ADMIN, đếm tài liệu dùng chung (PUBLIC/SUBJECT), không đếm PRIVATE, dùng cho đầu trang Quản lý tài liệu; với `?mine=true` mọi vai trò đều gọi được và chỉ đếm tài liệu do chính người gọi tải lên (mọi phạm vi), dùng cho đầu trang Tài liệu của giảng viên. API chỉ ADMIN: `GET /api/v1/documents/private-owners?q=&offset=&limit=` trả array + `X-Total-Count` người có PRIVATE; `GET /api/v1/documents/private-owners/{uploader_id}` trả `{uploader_id,full_name,email,role,is_active,document_count,storage_bytes}`. COUNT/SUM tính mọi trạng thái PRIVATE đang lưu; dung lượng từ `file_size` gốc, không phụ thuộc bộ lọc tài liệu. Người còn tồn tại nhưng không có PRIVATE trả0; người không tồn tại404.

`GET /api/v1/users` giữ array và quyền ADMIN, bổ sung `q` tìm tên/email và `X-Total-Count` sau lọc. Không thay response thành envelope `items/page`. Các thống kê/metadata trên không tạo embedding, mở Chroma hoặc gọi LLM. Xem thiết kế và cách dùng.

## Tính năng học tập theo vai trò (17/12/2026)

Router [learning.py](../backend/app/api/v1/learning.py); 27 endpoint (19 từ 17/12, 8 thêm ngày 18/12), đều yêu cầu Bearer JWT. Danh sách có phân trang trả array và `X-Total-Count`.

| Method / Path | Quyền | Body / query | Response |
| --- | --- | --- | --- |
| GET `/api/v1/study-sets?subject_id=` | Mọi tài khoản; chỉ thấy bộ đã phát hành của môn đọc được, hoặc mọi bộ của môn mình quản lý | `subject_id?` | 200 list[StudySetResponse] (không kèm `items`); người quản lý môn nhận thêm `taker_count` = số sinh viên đã làm bộ (người khác nhận `null`); mọi người gọi nhận `my_attempt_count` (số lượt trắc nghiệm của chính mình) và `my_best_percent` (điểm cao nhất, `null` khi chưa làm) |
| GET `/api/v1/study-sets/{id}` | Như trên; không thấy → 404 | — | 200 StudySetResponse kèm `items` |
| POST `/api/v1/study-sets/draft` | ADMIN, hoặc LECTURER được chia sẻ tài liệu vào môn | `{subject_id, document_ids[≤20]?, topic?, page_from?, page_to?, question_count 3..30, level mixed\|remember\|understand\|apply, answer_language, avoid_questions[≤100]?, used_chunk_ids[≤100]?}`; câu nhận đúng `level` đã chọn, đoạn bìa/mục lục/giới thiệu chương bị bỏ qua; khoảng trang chỉ khi chọn đúng 1 tài liệu | 200 `{subject_id, answer_language, topic, items[]}`, `Cache-Control: no-store`; không lưu gì; sinh theo lượt tối đa 10 câu, mỗi lượt đọc đoạn chưa được trích và bỏ câu trùng `avoid_questions`; 409 khi phạm vi không còn câu mới; 409 nếu tài liệu không thuộc môn, chưa READY hoặc PRIVATE; tính vào hạn mức hỏi đáp |
| POST `/api/v1/study-sets` | ADMIN, hoặc LECTURER được chia sẻ tài liệu vào môn | `{subject_id, title, description?, items[1..100], published?, class_group_id?, time_limit_minutes 1..180?, due_at? (có múi giờ)}`; nhóm phải thuộc cùng môn (400) | 201; 403 nếu nguồn là tài liệu PRIVATE; 400 nếu nguồn thuộc môn khác hoặc số trang/đoạn vượt quá tài liệu |
| PATCH `/api/v1/study-sets/{id}` | Người quản lý môn | `{title?, description?, items?, published?, class_group_id?, time_limit_minutes?, due_at?}`; gửi `null` để bỏ nhóm/giờ/hạn; `items` thay toàn bộ danh sách câu (sửa, sắp xếp, thêm, bớt) và được kiểm tra nguồn như khi tạo | 200 |
| DELETE `/api/v1/study-sets/{id}` | Người quản lý môn | — | 204; lượt luyện giữ lại, `study_set_id` về NULL |
| POST `/api/v1/study-attempts` | Chính người học | `{study_set_id? \| conversation_id?, mode quiz\|flashcards\|review, title, correct_count, total_count, review_items[], answers[]?, duration_seconds?}`; có `answers` thì server chấm lại từ bộ, `mode=review` bắt buộc có `answers` | 201; `late=true` khi nộp sau hạn; 404 nếu bộ không xem được hoặc hội thoại không thuộc mình; 422 nếu `correct_count > total_count` |
| GET `/api/v1/study-attempts/progress` | Chính người học | — | 200 `{attempt_count, average_percent, best_percent, recent[], review_items[], review_queue[], upcoming_count, next_review_at, mastered_count}`; câu sai hẹn ôn lại ngay, sau 1, 3, 7 ngày |
| GET `/api/v1/study-sets/{id}/analysis?class_group_id=` | Người quản lý môn | nhóm tùy chọn | 200 StudySetAnalysis: số học viên, điểm trung bình, nộp muộn, thời gian trung bình, mỗi câu có tỉ lệ đúng và số lượt chọn A–D/bỏ trống; chỉ tính lượt đầu của mỗi học viên, không có tên; `no-store` |
| GET `/api/v1/study-sets/{id}/analysis.xlsx?class_group_id=` | Người quản lý môn | nhóm tùy chọn | 200 tệp `.xlsx` 13 cột thống kê tỉ lệ đúng, số lượt chọn A–D, hết giờ và nguồn tham chiếu từng câu (`no-store`, không công thức) |
| GET `/api/v1/study-sets/{id}/export?answers=` | Người quản lý môn | `answers=true` thêm đáp án, giải thích, nguồn và bảng đáp án | 200 tệp `.docx` (`Content-Disposition` có `filename*`) |
| GET / POST `/api/v1/subjects/{id}/class-groups` | Người quản lý môn | POST `{name ≤100}` | 200 list[ClassGroupResponse] / 201; 409 trùng tên (không phân biệt hoa thường) |
| GET `/api/v1/subjects/{id}/class-group-candidates?q=` | Người quản lý môn | `q` ≥ 2 ký tự tìm tên/email | 200 tối đa 20 sinh viên được học môn |
| PATCH / DELETE `/api/v1/class-groups/{id}` | Người quản lý môn | `{name}` | 200 / 204; xóa nhóm đưa bộ ôn tập về cả môn, lượt làm giữ nguyên |
| PUT `/api/v1/class-groups/{id}/members` | Người quản lý môn | `{user_ids[≤500]}` | 200; 400 nếu có tài khoản không phải sinh viên đang hoạt động được học môn |
| GET `/api/v1/notebook?q=&offset=&limit=` | Chính người dùng | | 200 list[SavedCitationResponse] + `X-Total-Count` |
| GET `/api/v1/notebook/saved?message_ids=` | Chính người dùng | `message_ids` lặp lại | 200 `{message_source_id: entry_id}` |
| POST `/api/v1/notebook` | Chủ hội thoại chứa nguồn | `{message_source_id, note?}` | 201; 403 hội thoại người khác; 409 đã lưu |
| PATCH / DELETE `/api/v1/notebook/{id}` | Chủ mục | `{note}` | 200 / 204; mục của người khác → 404 |
| GET `/api/v1/subjects/teaching` | LECTURER, ADMIN | — | 200 list[TeachingSubjectSummary]: môn được phân công hoặc đã chia sẻ tài liệu |
| GET `/api/v1/subjects/{id}/insights?days=7..180` | ADMIN; LECTURER phụ trách, hoặc môn mở mà GV đã chia sẻ tài liệu | `days` mặc định 30 | 200 SubjectInsightsResponse; `recent_questions`/`unhelpful_questions` rỗng khi `learner_count < privacy_floor` (3) |
| GET `/api/v1/subjects/{id}/pinned-questions` | Người đọc được nội dung môn, hoặc người quản lý môn | — | 200 list[PinnedQuestionResponse] |
| PUT `/api/v1/subjects/{id}/pinned-questions` | Người quản lý môn | `{questions: string[≤8]}`; bỏ trống, gộp trùng không phân biệt hoa thường | 200; thay toàn bộ danh sách |
| GET `/api/v1/admin/subject-usage` | ADMIN | — | 200 list[SubjectUsageRow] |
| GET `/api/v1/audit-events?action=&q=&offset=&limit=` | ADMIN | `action` khớp chính xác hoặc theo nhóm (`document` khớp `document.*`) | 200 list[AuditEventResponse] + `X-Total-Count` |

Thống kê chỉ tính hội thoại của tài khoản STUDENT và không trả định danh người hỏi. Nhật ký ghi sau khi thao tác đã commit: `document.upload|retry|delete` (không ghi PRIVATE), `user.role|status`, `major.*`, `subject.create|update|delete|policy|pinned`, `study_set.*`, `class_group.create|update|members|delete`. Bộ giao cho một nhóm chỉ thành viên nhóm (và người quản lý môn) thấy.

### Giao bộ ôn tập cho nhiều nhóm

`POST /api/v1/study-sets/{study_set_id}/assign` nhận `{"group_ids":["<uuid>","<uuid>"]}` gồm 1–50 nhóm khác nhau thuộc môn của bộ gốc. Giảng viên có quyền quản lý môn hoặc quản trị viên được phép gọi. Máy chủ kiểm tra nhóm và tài liệu nguồn trước khi tạo toàn bộ bản sao trong cùng giao dịch. Mỗi lần gửi thành công trả 201 cùng danh sách bộ mới, đã phát hành, giữ hạn và thời lượng của bản gốc. Gửi lại sẽ tạo thêm bản sao.

`PATCH /api/v1/study-sets/{study_set_id}` trả 409 nếu đổi câu hỏi hoặc nhóm khi đã có sinh viên nộp bài. Có thể thu hồi hoặc sửa hạn nộp. Trình soạn tạo bản nháp riêng khi phát hiện thay đổi câu hỏi hoặc nhóm của bộ đã có bài nộp.

### Ngân hàng và lịch giao bài

Các đường dẫn sau dùng tiền tố `/api/v1/study-sets` và yêu cầu đăng nhập.

- Tạo hoặc cập nhật bộ với `opens_at` (ISO 8601 có múi giờ), `attempt_limit` (1–100), `shuffle_questions` (boolean, mặc định `false` — đảo thứ tự câu hỏi và bốn phương án A–D theo từng lượt làm bài nhưng vẫn gửi chỉ số phương án gốc khi chấm) hoặc null để bỏ từng giới hạn. Sinh viên chỉ thấy bộ đã phát hành khi tới giờ mở. Danh sách trả `my_attempt_count` cho sinh viên và là nguồn dữ liệu cho chuông thông báo. Nộp trắc nghiệm khi hết lượt trả HTTP 409.
- GET và POST `/bank/{subject_id}` đọc và thêm câu vào ngân hàng cá nhân theo môn. PUT và DELETE `/bank/items/{identifier}` sửa hoặc đưa câu vào thùng rác.
- GET `/excel/template` tải mẫu. POST `/excel/import?subject_id=…&document_id=…` nhận multipart `file`, trả danh sách câu để kiểm tra trước khi lưu. POST `/rewrite?subject_id=…` nhận một StudyItem và trả đề xuất viết lại.
- GET `/{study_set_id}/versions` liệt kê phiên bản trước các lần sửa. POST `/{study_set_id}/versions/{revision}/restore` tạo bản nháp độc lập.
- GET `/trash` liệt kê mục có quyền khôi phục. POST `/trash/{identifier}/restore` phục hồi tại chỗ và giữ trạng thái chưa phát hành.
