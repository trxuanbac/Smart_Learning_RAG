# Kiến trúc smart-learning-rag

RAG core độc lập với HTTP, tài khoản và PostgreSQL. Business service xác định
quyền truy cập rồi truyền danh sách document_id đã cho phép vào RAGService.

- PDFDocumentLoader → DocumentPage: đọc nguyên từng trang, bỏ trang không text.
- PDFOCRProcessor tùy chọn sau loader: bổ sung text nhận dạng cục bộ từ trang scan/ảnh, giữ text gốc và số trang; không thay đổi loader.
- TextCleaner → DocumentChunker → DocumentChunk: clean whitespace, chia theo ký tự và giữ nguồn.
- EmbeddingProvider → VectorStore: embedding batch, Chroma cosine collection document_chunks.
- DocumentIndexingService điều phối pipeline; IndexingVectorStore ở business layer quan sát chunk thực đã ghi để lưu metadata SQL.
- Retriever → RetrievedChunk: embed query, search/filter/rank; tùy chọn BM25 trong phạm vi có giới hạn và hợp nhất thứ hạng bằng RRF, score vẫn là cosine.
- RAGPromptBuilder + LLMProvider → RAGAnswer: câu trả lời từ context, sources do backend cung cấp.
- EvaluationQuestion/loader → RetrievalEvaluator hoặc ExperimentRunner: đo retrieval, không gọi LLM và không tự tạo nhãn nghiên cứu.

API router chỉ đọc request, gọi service và serialize response. Services kiểm tra
ownership/visibility/scope, quản lý file và transaction. Repositories chỉ query,
flush/persist; service commit. PostgreSQL lưu UUID/FK/enum/metadata, không vectors.

```mermaid
erDiagram
    users ||--o{ documents : uploads
    users ||--o{ conversations : owns
    majors ||--o{ subjects : contains
    subjects ||--o{ documents : groups
    subjects ||--o{ conversations : scopes
    documents ||--o{ document_chunks : contains
    documents ||--o{ conversations : scopes
    conversations ||--o{ messages : contains
    messages ||--o{ message_sources : cites
    documents ||--o{ message_sources : identifies
    document_chunks o|--o{ message_sources : links
```

JWT chỉ mang identity/expiry/issuer/audience; role/is_active đọc từ DB mỗi request.
Mật khẩu dùng Argon2id. PRIVATE đọc bởi uploader/ADMIN; xóa bởi uploader/ADMIN.
Hội thoại luôn chỉ chủ sở hữu, không có ngoại lệ ADMIN. Sources được kiểm tra
thuộc phạm vi được phép trước khi lưu/serialize, không dùng metadata LLM tạo ra.

Frontend AuthContext quản lý profile/token, ProtectedRoute/RoleGuard điều hướng.
HTTP client gắn Bearer, xử lý lỗi và phân trang. Trang UI dùng sáu API modules;
source card chỉ render metadata backend. React escape nội dung câu trả lời,
không render HTML tùy ý từ tài liệu/LLM.

Giới hạn hiện tại: OCR tùy chọn cần tài nguyên và không hiểu ngữ nghĩa hình ảnh;
chưa enrollment môn học hoặc refresh token. Hàng đợi upload dùng SQL và một worker
cục bộ, không có bảo đảm queue phân tán. Job nghiên cứu chạy nền nối tiếp và phục
hồi trạng thái dang dở thành FAILED; hàng đợi tài liệu phục hồi theo cơ chế riêng
mô tả dưới đây. File, Chroma và SQL không có distributed transaction; có
compensation và trạng thái FAILED, cần audit/log khi lỗi storage hoặc process bị
dừng.


## Thành phần triển khai

Frontend React/TypeScript/Vite có ba workspace theo role, AuthContext và sáu API clients. API dùng FastAPI, Pydantic, dependency injection. Provider embedding lazy-load; cache model và Chroma adapter được dùng lại theo cấu hình. Không dùng LangChain. File PDF nằm trên disk/volume, không phục vụ qua thư mục static công khai.

PostgreSQL quản lý nghiệp vụ và nguồn lịch sử; Chroma chỉ giữ text/vector/metadata tìm kiếm. Vì cùng có tên DocumentChunk theo contract, model Pydantic RAG nằm ở app.rag.schemas và ORM entity ở app.models.document_chunk; đây là hai dạng lưu trữ khác nhau, không tạo thêm domain class thay thế.

Chat dùng phản hồi JSON hoặc native streaming, giữ cùng transaction message/source. ConversationService giữ ownership/history; ChatService kiểm tra quyền trước khi đọc ngữ cảnh và trước khi lưu, đồng thời kiểm tra lại quyền tài liệu trước mỗi delta hiển thị. JWT không mang role làm nguồn quyền lâu dài. SUBJECT/PUBLIC đọc bởi mọi tài khoản hoạt động đã đăng nhập; hiện chưa có enrollment hay kiểm tra giảng viên được phân công môn.

## Xử lý tài liệu nền

Đợt cập nhật ngày 22/10/2026 thay upload/indexing đồng bộ bằng hàng đợi bền vững
trong bảng `documents` hiện có. `POST /api/v1/documents` vẫn trả HTTP 201 sau khi
kiểm tra và lưu PDF cùng metadata SQL; mặc định tài liệu bắt đầu ở
`processing_status=UPLOADED`, `processing_stage=QUEUED`, `processing_attempts=0`.
Phản hồi upload không xác nhận indexing thành công. Ở chế độ nền, upload và đọc metadata không
khởi tạo embedding/Chroma; các provider chỉ được nạp khi cần xử lý vector.

`DocumentProcessingWorker` được tạo trong lifespan của backend, dùng thread và
SQLAlchemy session riêng. SQL là nguồn hàng đợi; thông báo đánh thức chỉ giúp xử
lý sớm hơn. Worker quét `UPLOADED`/`PROCESSING` theo thời điểm tạo và ID, xử lý một
tài liệu mỗi lần. Trước mỗi lần xử lý, worker tăng `processing_attempts`, commit
`PROCESSING`/`CLEANUP`, xóa vector và SQL chunk cũ rồi xây lại từ PDF gốc.
Vì vậy gián đoạn có thể được phục hồi sau khi process mở lại, kể cả khi thông báo
đánh thức bị mất. `READY` không được tự reindex và `FAILED` không tự thử lại.

Callback của `DocumentIndexingService` lưu công đoạn thực tế trước khi bắt đầu:
`LOADING` → `OCR` nếu được bật → `CLEANING` → `CHUNKING` → `EMBEDDING` → `STORING`.
`STORING` chưa có nghĩa là tài liệu đã sẵn sàng; worker chỉ commit `READY` sau khi
vector và metadata chunk SQL được ghi thành công. Khi lỗi, worker cố dọn vector/
chunk dở rồi lưu `FAILED` cùng thông báo an toàn trong `processing_error`; lỗi
chi tiết và đường dẫn server nằm trong log. Nếu SQL đang lỗi nên chưa lưu được
`FAILED`, trạng thái bền vững còn `PROCESSING` để phục hồi khi database trở lại.
Chat và nguồn nghiên cứu vẫn yêu cầu `READY` cùng quyền truy cập hiện tại.

`POST /api/v1/documents/{document_id}/retry` trả HTTP 200, chỉ cho uploader hoặc
ADMIN khi tài liệu là `FAILED`. Service giữ nguyên ID/PDF/quyền chia sẻ, xóa thông
báo lỗi, commit `UPLOADED`/`QUEUED` rồi báo worker. Trạng thái khác hoặc khóa tài
liệu đang được giữ trả HTTP 409; số lần xử lý chỉ tăng khi worker bắt đầu. Retry
và delete dùng chung khóa từng tài liệu với worker để tránh xóa/ghi đồng thời.
Delete ghi trạng thái phục hồi trước khi dọn vector và giữ PDF gốc đến khi commit
xóa SQL; lỗi có thể cần thử xóa hoặc xử lý lại sau khi kiểm tra storage.

Khóa POSIX nằm trong `UPLOAD_DIRECTORY/.processing-locks`: khóa worker giới hạn
một coordinator xử lý tại một thời điểm, khóa từng tài liệu phối hợp process,
retry và delete. Các process liên quan phải dùng cùng database, upload storage
và Chroma. Triển khai được hỗ trợ là một backend process với embedded Chroma;
khóa filesystem không biến kiến trúc này thành queue đa host hoặc distributed
transaction. Khi shutdown, worker dừng lấy việc mới, chờ việc đang chạy theo thời
gian cấu hình; nếu process bị ngắt, SQL giữ trạng thái để lần mở sau phục hồi.

`DOCUMENT_PROCESSING_ENABLED` khi không đặt sẽ bật worker ở development/
production và giữ xử lý đồng bộ ở `APP_ENV=test`; đặt `false` chọn luồng đồng bộ
để tương thích. `DOCUMENT_PROCESSING_POLL_SECONDS` mặc định 1 giây,
`DOCUMENT_PROCESSING_SHUTDOWN_SECONDS` mặc định 30 giây. Migration
`67ad48c12ef0` sau `4e24e92a8f36` thêm `processing_stage` (nullable, 32 ký tự),
`processing_error` (nullable, 500 ký tự), `processing_attempts` (mặc định 0,
không âm) vào `documents`. API bổ sung ba trường này; giữ bốn enum trạng thái
`UPLOADED`/`PROCESSING`/`READY`/`FAILED` và tám bảng, không thêm bảng job thứ chín.
Cần chạy migration trước khi dùng backend mới; hướng dẫn vận hành tại
[RUNBOOK](RUNBOOK.md).

Frontend dùng GET metadata từng tài liệu đang chờ/đang xử lý khoảng hai giây một
lần, tối đa bốn request đồng thời; dừng polling khi tab ẩn và tiếp tục khi hiện
lại. Polling cập nhật từng dòng, giữ bộ lọc, dừng theo dõi khi tài liệu vào trạng
thái cuối và loại dòng khi mất quyền/không còn tài liệu. Lỗi mạng tạm thời giữ dữ
liệu đã nhận và tự thử lại; request retry/delete không tự phát lại. Giao diện
hiển thị công đoạn và số lần xử lý, không suy ra phần trăm tiến độ. Đóng tab không
hủy việc xử lý trên server.

Giữ đồng bộ PostgreSQL, PDF, Chroma và dữ liệu nghiên cứu khi sao lưu/khôi phục
ngoại tuyến theo [BACKUP_RESTORE](BACKUP_RESTORE.md). Khóa worker không thay thế
việc dừng dịch vụ theo quy trình này.

## Hỏi đáp và phạm vi nâng cấp

ChatService nhận diện một số câu tiếp nối bằng quy tắc xác định và bổ sung chủ
đề từ USER của cùng hội thoại đã xác thực, mặc định tối đa ba câu/2.000 ký tự.
Không có lượt gọi LLM để viết lại; lịch sử ASSISTANT không làm evidence. RAG nhận
câu hỏi đã bổ sung chủ đề cùng context tài liệu; database giữ nội dung câu hỏi
gốc. Đây là hỗ trợ tham chiếu có giới hạn, chưa phải giải quyết đồng tham chiếu
ngữ nghĩa đầy đủ.

`MessageResponse.evidence_status` được tính từ nội dung và nguồn trả về, không
thêm bảng hoặc trạng thái lưu DB. `CITED` đòi hỏi mọi nguồn trả về đều có citation
rõ hợp lệ; còn nguồn nhưng không đạt là `RETRIEVED_ONLY`, không nguồn là
`NO_SOURCES`. Kiểm tra định danh không chứng minh tính đúng hoặc mức hỗ trợ cho
từng khẳng định. `RAG_REQUIRE_CITATIONS=false` giữ fallback context của QA cũ;
bật lên sẽ từ chối câu trả lời QA có nội dung mà thiếu citation. Tóm tắt luôn
kiểm tra citation và bao phủ từng tài liệu.

Gemini cung cấp delta native qua capability bổ sung; `LLMProvider.generate(...)`
vẫn giữ interface. Cùng `POST /api/v1/conversations/{conversation_id}/messages`
thương lượng `Accept: text/event-stream`, phát các event `status`, `delta`,
`complete` hoặc `error`. Provider không có capability hoặc cấu hình streaming
tắt dùng JSON. Câu trả lời chỉ được lưu khi hoàn tất, kiểm tra nguồn và quyền;
lỗi/hủy trước commit rollback cặp message. Frontend render delta như text tạm,
chỉ render Markdown/liên kết từ kết quả hoàn tất. Sau hủy hoặc lỗi kết nối,
frontend đối chiếu lịch sử vì kết nối có thể mất sau commit, giữ câu hỏi để thử
lại và không tự gửi lại POST.

`MessageCreate.answer_language` là lựa chọn tin cậy `vi`/`en` (mặc định `vi`) được truyền qua ChatService vào RAGService và dịch vụ tóm tắt. Cả JSON/SSE dùng cùng field và endpoint; chỉ prompt, hướng dẫn phục hồi citation, câu từ chối và chú thích phạm vi dùng ngôn ngữ được chọn. Câu hỏi, embedding truy vấn, nội dung gốc và metadata nguồn giữ nguyên. Không thêm bảng hoặc cột database; các phép đo học thuật cũ tiếp tục dùng mặc định tiếng Việt. Xem [ANSWER_LANGUAGE](ANSWER_LANGUAGE.md).

Word được lưu nguyên bản và đi qua `WordDocumentLoader` → pipeline làm sạch/chia đoạn/embedding chung bằng entry point bổ sung `index_document`. DOCX đọc XML trực tiếp, DOC trích xuất văn bản cục bộ, không tạo PDF. Với Word, `page_number` nội bộ là đoạn logic; prompt và API nguồn phân biệt `SEGMENT` với `PAGE` của PDF. `GET /api/v1/documents/{id}/content` trả các đoạn Word đã kiểm tra quyền/no-store để xem nguồn; tải file vẫn trả nguyên bản. Tóm tắt ngắn/dài và giới hạn vị trí phân biệt đoạn Word/trang PDF; giao thức đánh giá theo trang chỉ nhận PDF. Xem [hướng dẫn Word](MULTI_FILE_WORD_UPLOAD.md).

Ngày26/10 bổ sung `WordImageOCRProcessor` cho raster DOCX bằng OCR device cục bộ, child process giới hạn tài nguyên/deadline. `DocumentIndexingService.word_source_pages` ghi nguyên văn vị trí đã dùng; worker lưu `documents.word_source_segments` cùng transaction READY/chunks. Preview đọc snapshot, kiểm tra original hash/quyền, không chạy OCR lại; legacy NULL dùng native-only. `content_sha256` phục vụ dò tải trùng cùng chủ/phạm vi trong khóa tải. `AnswerFeedbackService` cập nhật nullable opinion trên `messages`, kiểm tra cùng quyền scope với đọc lịch sử. Sidecar nghiên cứu Word/Việt–Anh tách khỏi protocol PDF gốc; xem [hướng dẫn](SUPPLEMENTAL_EVALUATION.md).

Hybrid là tùy chọn vector + BM25/RRF, quét lexical trong phạm vi tài liệu được
phép và giới hạn `RAG_LEXICAL_MAX_CHUNKS` mặc định 5.000. Vượt giới hạn trả lỗi
rõ thay vì tìm trên corpus thiếu. `RetrievedChunk.rank` mang thứ tự hợp nhất,
`score` giữ cosine thật, kể cả ứng viên chỉ xuất hiện ở nhánh lexical. QA giữ
thứ tự ứng viên hợp nhất khi chọn context, đồng thời giảm trùng/ưu tiên trang.
Nguồn hiển thị/lưu lịch sử vẫn sắp cosine để đối chiếu; đây không phải bảng thứ
hạng retrieval thô.

Mặc định mã nguồn giữ `OCR_ENABLED=false`, `RAG_HYBRID_ENABLED=false`,
`RAG_FOLLOWUP_ENABLED=true`, `RAG_STREAMING_ENABLED=true` và
`RAG_REQUIRE_CITATIONS=false`. OCR dùng tài nguyên `vie+eng` cài bằng
`backend/scripts/setup_ocr.py`; xem [OCR_SETUP](OCR_SETUP.md). Upload và lần thử lại
tài liệu `FAILED` dùng cấu hình OCR của lần xử lý; thay cấu hình không tự reindex
tài liệu `READY` hoặc corpus nghiên cứu cũ.

Bổ sung ngày 21/10/2026 được ghi tại [nghiệm thu nâng cấp](GRADUATION_FEATURE_UPGRADE_ACCEPTANCE.md).
Trong đợt ngày 21/10/2026, tám bảng, domain fields, public methods, API prefix và
collection `document_chunks` giữ nguyên; ba trường metadata và endpoint retry
được bổ sung trong đợt xử lý nền ngày 22/10/2026 nêu trên. V1 Top 5 = 22/24,
MRR = 0,84375 là số đo trước nâng cấp; corpus benchmark chưa OCR,
dataset/study/protocol gốc không thay đổi.
V2 chưa đo, chưa duyệt nhãn độc lập; chưa có Gemini generation/OOS mới hoặc số
liệu chứng minh hiệu quả của các khả năng bổ sung.

[System diagram](report_assets/system_architecture.mmd), [upload sequence](report_assets/sequence_document_upload.mmd), [QA sequence](report_assets/sequence_question_answer.mmd). Sơ đồ upload là luồng đồng bộ trước cập nhật ngày 22/10/2026; luồng xử lý nền hiện tại được mô tả ở mục trên. Mermaid source có thể render bằng extension/CLI Mermaid của môi trường báo cáo; chưa tạo hình xuất bản giả từ dữ liệu nghiên cứu.

Docker Compose đề xuất một backend process vì embedded Chroma; PostgreSQL và backend không publish cổng ra host, frontend reverse proxy localhost:8080. Ghi nhận trước đợt cập nhật vận hành ngày 22/10/2026: chưa xác nhận container runtime khi Docker daemon tắt. Trạng thái kiểm tra và cách triển khai xem [DEPLOYMENT](DEPLOYMENT.md).
