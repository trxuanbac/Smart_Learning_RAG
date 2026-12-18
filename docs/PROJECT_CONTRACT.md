# PROJECT CONTRACT — smart-learning-rag

Đề tài: **Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG**.

Tài liệu này ghi nhận quy ước do chủ dự án cung cấp. Không đổi tên repository,
folder, module, class/domain object, enum, database table hoặc API trong các bước
tiếp theo nếu không có lý do kỹ thuật bắt buộc; nếu có phải giải thích rõ.

## Phạm vi hiện tại

Theo yêu cầu tiếp tục phase 11–40 tại `docs/phase-11-40-request.txt`, phạm vi đã
mở rộng thành backend + frontend: RAG có LLMProvider/RAGPromptBuilder/RAGService,
ExperimentRunner, PostgreSQL/SQLAlchemy/Alembic, JWT và React/TypeScript.
Các module phase 0–10 giữ nguyên public interface. Authentication, database
nghiệp vụ và frontend hiện được phép triển khai; giới hạn ban đầu chỉ áp dụng
cho bước skeleton.

## Stack và API

Python 3.12, FastAPI, Pydantic, PyMuPDF, sentence-transformers, ChromaDB.
PostgreSQL, SQLAlchemy 2, Alembic cho backend nghiệp vụ; JWT authentication và
React ở giai đoạn sau. Không LangChain trong RAG core giai đoạn đầu.
API prefix duy nhất: `/api/v1`.

## Domain objects — tên và vị trí dự kiến

| Tên bắt buộc | Module |
| --- | --- |
| DocumentPage | app/rag/schemas.py |
| DocumentChunk | app/rag/schemas.py |
| RetrievedChunk | app/rag/schemas.py |
| IndexingResult | app/rag/schemas.py |
| DocumentIndexingService | app/rag/indexing_service.py |
| EmbeddingProvider | app/rag/embeddings/base.py |
| VectorStore | app/rag/vectorstores/base.py |
| Retriever | app/rag/retriever.py |
| LLMProvider | app/rag/llms/base.py |
| RAGService | app/rag/service.py |
| EvaluationQuestion | app/evaluation/schemas.py |

DocumentPage, DocumentChunk và RetrievedChunk đã được định nghĩa bằng Pydantic
tại `app/rag/schemas.py`. EmbeddingProvider đã triển khai abstract interface và
adapter SentenceTransformerEmbeddingProvider. VectorStore và ChromaVectorStore
đã triển khai. DocumentIndexingService và Retriever đã được triển khai.
LLMProvider/RAGService đã triển khai. Không tạo
signature hoặc dữ liệu giả khi chưa triển khai hành vi. Duy trì tên và public
interface qua các bước tiếp theo.

### Domain schema cố định

- `DocumentPage`: `document_id: str`, `document_name: str`, `page_number: int`, `text: str`.
- `DocumentChunk`: toàn bộ field của DocumentPage, thêm `chunk_id: str`, `chunk_index: int`.
- `RetrievedChunk`: toàn bộ field của DocumentChunk, thêm `score: float`, `rank: int`.

Tất cả field đều bắt buộc. Khi tạo object: text không rỗng hoặc chỉ chứa khoảng
trắng; page_number >= 1; chunk_index >= 0; rank >= 1. Text hợp lệ được giữ nguyên,
không tự strip hoặc làm sạch. Chưa quy định thang điểm hay khoảng giá trị score.
Validation thất bại phát sinh `pydantic.ValidationError`.

Các module RAG tiếp theo phải import các model từ `app.rag.schemas`, không định
nghĩa class trùng chức năng hay dùng dataclass thay thế. Document loader dùng
DocumentPage; chunker và tầng lưu trữ chunk dùng DocumentChunk; retrieval,
prompt_builder, RAGService và evaluation dùng RetrievedChunk cho kết quả truy xuất.

### PDF document loader

`PDFDocumentLoader` đặt tại `app/rag/document_loader.py`, với public interface:
`load(file_path: str, document_id: str) -> list[DocumentPage]`.
Kiểm tra đường dẫn, đuôi .pdf (không phân biệt hoa thường) và định dạng thực tế;
đọc từng trang bằng PyMuPDF, bỏ trang không có text hoặc chỉ chứa khoảng trắng,
giữ số trang gốc bắt đầu từ 1 và giữ nguyên text Unicode. Không cleaning, OCR,
chunking hoặc embedding ở loader. PDF cần mật khẩu được báo lỗi rõ ràng.
`DocumentLoadError` và `PDFReadError` nằm trong `app/core/exceptions.py`.

### Text cleaner

`TextCleaner` đặt tại `app/rag/text_cleaner.py`, public method:
`clean(text: str) -> str`. Hoạt động độc lập với PDFDocumentLoader, chỉ chuẩn hóa
whitespace và không thay đổi DocumentPage. Các ký tự phân cách dòng được đổi
thành `\n`; khoảng trắng/tab/Unicode whitespace trong mỗi dòng được rút về một
space ASCII; bỏ whitespace đầu/cuối mỗi dòng và toàn văn bản; giữ tối đa một
dòng trống giữa các đoạn. Chuỗi rỗng hoặc toàn whitespace trả về chuỗi rỗng.
Giữ nguyên ký tự không phải whitespace, bao gồm dấu tiếng Việt, chữ hoa/thường,
dấu câu, số và ký hiệu học thuật. Không lọc nội dung hoặc chuẩn hóa Unicode
làm đổi ký tự. Kết quả deterministic và idempotent.

### Document chunker

`DocumentChunker` đặt tại `app/rag/chunker.py`, public method:
`chunk_pages(pages: list[DocumentPage], chunk_size: int = 500, chunk_overlap: int = 100) -> list[DocumentChunk]`.
Hiện đo bằng số ký tự Python; không đo byte hoặc token. Validation:
chunk_size > 0 và 0 <= chunk_overlap < chunk_size; sai tham số phát sinh ValueError.
Các tham số được truyền khi gọi hoặc qua CLI, không phải sửa source code.

Không gộp trang; giữ document_id, document_name và page_number. chunk_index bắt
đầu từ 0 cho mỗi document_id trong lần gọi, tăng liên tục qua các trang theo thứ
tự đầu vào, kể cả các document xen kẽ. Không tạo chunk chỉ có whitespace; không
thực hiện cleaning hay sửa trang đầu vào.

Trong cửa sổ tối đa chunk_size, ưu tiên ranh giới đoạn (dòng trống), rồi ranh giới
câu (`.`, `!`, `?`, `…` cùng dấu đóng câu), rồi cắt theo chiều dài. Chọn ranh giới
cuối cùng của loại ưu tiên mà chunk dài hơn overlap để vòng lặp luôn tiến lên.
Giữ nguyên whitespace/dấu câu của text đầu vào. Trong mỗi trang, cửa sổ kế tiếp
bắt đầu tại end - chunk_overlap; không overlap qua hai trang. Cửa sổ toàn
whitespace bị bỏ qua. Không sinh cửa sổ thừa khi đã tới cuối trang.

chunk_id dùng UUID5 từ document_id, document_name, page_number, chunk_index và
text; các chunk trong một kết quả có ID khác nhau, cùng đầu vào có thứ tự và
tham số cho cùng kết quả. ID/index có thể thay đổi nếu sắp xếp lại hoặc sửa dữ
liệu nguồn. Cách tính cửa sổ được tách trong private method `_chunk_text`, để có
thể thay bằng token-based chunking mà giữ public interface DocumentChunker.

### Embedding provider

`EmbeddingProvider` tại `app/rag/embeddings/base.py` là abstract class với interface
cố định, không đổi ở các bước sau:

```python
embed_documents(texts: list[str]) -> list[list[float]]
embed_query(text: str) -> list[float]
get_dimension() -> int
```

`SentenceTransformerEmbeddingProvider` tại `app/rag/embeddings/sentence_transformer.py`
kế thừa EmbeddingProvider. Model đọc từ `EMBEDDING_MODEL_NAME` trong Settings
(`app/core/config.py`), mặc định model multilingual hỗ trợ tiếng Việt:
`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`. `EMBEDDING_BATCH_SIZE`
mặc định 32, > 0; `EMBEDDING_CACHE_DIR` mặc định backend/data/embedding_models,
đường dẫn tương đối neo theo backend/. Không hard-code model trong service.

Model lazy-load, giữ lại trên instance. Documents xử lý batch, giữ thứ tự;
query cùng model/không gian vector; cả hai chuẩn hóa L2 và trả list float hữu hạn,
dimension > 0. Danh sách hoặc text rỗng/whitespace bị từ chối bằng ValueError trước
khi tải model; lỗi model hoặc vector không hợp lệ dùng EmbeddingError.
Không phụ thuộc VectorStore hoặc Retriever. Không log nội dung text/câu hỏi.
Unit test không cố định expected similarity; CLI in cosine của từng cặp câu.

### Vector store

`VectorStore` tại `app/rag/vectorstores/base.py` là abstract class, interface cố định:

```python
add_chunks(chunks: list[DocumentChunk], embeddings: list[list[float]]) -> None
search(query_embedding: list[float], top_k: int, document_ids: list[str] | None = None) -> list[RetrievedChunk]
delete_document(document_id: str) -> None
clear() -> None
```

`ChromaVectorStore` tại `app/rag/vectorstores/chroma.py` kế thừa VectorStore, dùng
PersistentClient. Collection name bắt buộc **document_chunks**, không đọc tên
collection từ cấu hình và không đổi tên ở các bước sau. Thư mục persist đọc từ
`CHROMA_PERSIST_DIRECTORY` trong Settings; mặc định backend/data/chroma; đường
dẫn tương đối neo theo backend/.

Metadata lưu đủ chunk_id, document_id, document_name, page_number, chunk_index;
text ở trường documents. ID Chroma là chunk_id; add_chunks dùng upsert, không gọi
embedding function. Chunks/vector cùng số lượng, vector hữu hạn không rỗng/zero,
dimension thống nhất; duplicate chunk_id trong cùng lần gọi bị từ chối.

Metric cố định cosine; `score = 1 - distance`, clamp roundoff về [-1, 1], score
càng cao càng liên quan. Không để distance lộ qua public interface. Search trả
RetrievedChunk với rank từ 1; top_k nguyên dương. None tìm mọi document, [] tìm
rỗng, danh sách ID lọc theo metadata document_id.

delete_document xóa đúng document_id; clear chỉ tạo lại document_chunks và reset
dimension, không reset toàn Chroma database. Không tích hợp LLM/embedding model
trong adapter. Lỗi input dùng ValueError, lỗi storage/search dùng VectorStoreError.

### Document indexing

`DocumentIndexingService` tại `app/rag/indexing_service.py` nhận dependencies:
PDFDocumentLoader, TextCleaner, DocumentChunker, EmbeddingProvider, VectorStore.
Public method cố định:

```python
index_pdf(file_path: str, document_id: str, chunk_size: int = 500, chunk_overlap: int = 100) -> IndexingResult
```

Luồng: PDF → loader → cleaner → chunker → embedding → vector store. Không gọi
Retriever/LLM hoặc hard-code concrete embedding/store trong service. Không sửa
DocumentPage gốc. Validate document_id không rỗng/whitespace; thông số chunk do
DocumentChunker validate; số lượng và dimension vector phải khớp trước khi ghi.

`IndexingResult` là Pydantic model tại `app/rag/schemas.py`: document_id: str,
document_name: str, page_count: int >= 0, chunk_count: int >= 0,
embedding_dimension: int > 0. page_count đếm trang có text sau cleaning, theo
loader; không bao gồm trang PDF rỗng. Số trang nguồn trong chunk không bị đánh lại.
Kết quả chỉ được trả sau add_chunks thành công. PDF không có text để index hoặc
output embedding không nhất quán phát sinh DocumentIndexingError; các exception
của dependency được truyền ra nguyên loại.

Indexing sử dụng add_chunks/upsert. Cùng đầu vào lặp lại không nhân bản chunk;
thay text hoặc thông số có thể tạo ID mới và không tự xóa chunk ID cũ. Chưa có
transaction nhiều batch. Script index_document.py ghép concrete dependencies
theo Settings, in summary và chỉ báo hoàn thành khi thành công.

### Retriever

Class `Retriever` tại `app/rag/retriever.py`, dependencies EmbeddingProvider và
VectorStore. Không đổi tên class hoặc interface trong các bước sau:

```python
retrieve(question: str, top_k: int = 5, document_ids: list[str] | None = None, score_threshold: float | None = None) -> list[RetrievedChunk]
```

Question không rỗng/whitespace; top_k nguyên dương; ngưỡng nếu có phải hữu hạn.
Dùng embed_query(question), rồi search(query_embedding, top_k, document_ids).
Sau search, lọc `score >= score_threshold` nếu ngưỡng khác None; giữ thứ tự và
đánh rank liên tục từ 1 trên các bản sao RetrievedChunk. Không sửa kết quả gốc
của store; không đổi metadata/text/score. Filter áp dụng sau top_k, không lấy
thêm candidate bù vào kết quả đã lọc. Không gọi LLM, không tạo câu trả lời.

Script search_documents.py nhận câu hỏi tương tác tại `Question:`, in rank,
score, document, page, chunk ID và text. Không có kết quả in đúng
`No relevant information found.`. Hỗ trợ --top-k, --document-ids,
--score-threshold; EOF/Ctrl+C để kết thúc. Lỗi dependency truyền ra nguyên loại,
CLI báo lỗi riêng thay vì diễn giải thành không tìm thấy thông tin.

### Evaluation dataset

File chính thức `backend/data/evaluation/questions.csv`, UTF-8 (chấp nhận BOM),
delimiter dấu phẩy, tám cột bắt buộc theo header chính thức:

```text
question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes
```

Tên nhãn đáp án duy nhất là **reference_answer**, không tạo alias. Question type
chỉ nhận đúng FACTUAL, DEFINITION, COMPARISON, SYNTHESIS, OUT_OF_SCOPE.
EvaluationQuestion là Pydantic model tại app/evaluation/schemas.py. question_id
unique toàn file sau trim, phân biệt hoa/thường. question và reference_answer
phải có text, không sửa nội dung hợp lệ. notes có thể là chuỗi rỗng.

expected_document_id và expected_document_name có thể None với OUT_OF_SCOPE;
expected_page_number là int >= 1 hoặc None với OUT_OF_SCOPE. Các loại khác phải
có đủ ba nhãn nguồn. Ô CSV trống là null cho các trường nguồn; không dùng text
`null` thay số trang. Số trang theo PDF gốc.

`load_evaluation_dataset(file_path: str | Path = DEFAULT_EVALUATION_DATASET_PATH) -> list[EvaluationQuestion]`
tại app/evaluation/dataset_loader.py; đường dẫn mặc định neo theo backend.
Loader kiểm tra header chính xác (thứ tự có thể khác), uniqueness và schema;
báo EvaluationDatasetError kèm record/dòng, không trả dữ liệu từng phần.
CSV chỉ có header load thành []; CLI ghi rõ empty template. Cờ
--require-non-empty từ chối file chưa có câu hỏi trước khi chuẩn bị thí nghiệm.

Không tự tạo nhãn/câu hỏi thành dữ liệu nghiên cứu. Dataset loader không tính
metrics. Dataset ban đầu chỉ có header; gán nhãn thật và duyệt nguồn theo README tại
backend/data/evaluation/. Fixture unit test không phải dữ liệu nghiên cứu.
Validator kiểm tra cấu trúc, không khẳng định đáp án đã đúng hoặc nguồn đã tồn tại.

### Retrieval evaluation

`RetrievalEvaluator` tại app/evaluation/evaluator.py nhận Retriever, thực thi
evaluate(questions, top_k=5, output_directory=...) và trả RetrievalEvaluationSummary.
Metrics tại app/evaluation/metrics.py: Hit@1, Hit@3, Hit@5, MRR và Average
Retrieval Latency. So khớp chính xác document_id + page_number, không dùng tên
file. Không lọc query bằng nguồn kỳ vọng. Không gọi LLM hoặc chấm reference_answer.

Hit@k là tỉ lệ câu có nguồn đúng trong k chunk đầu; RR = 1/rank nguồn đúng đầu
tiên hoặc 0 nếu retrieval thực tế miss; MRR trung bình RR. Yêu cầu top_k >= 5;
MRR đo trên top_k. OUT_OF_SCOPE không thuộc mẫu số Hit/MRR, metrics dòng là
null (CSV trống). Nếu không có câu trong phạm vi thì Hit/MRR tổng hợp là null.
Latency đo perf_counter quanh Retriever.retrieve cho tất cả câu, kể cả
OUT_OF_SCOPE và lazy initialization nếu có; không warmup tự động. Summary ghi
rõ mẫu số, cutoff và timing policy. Không có dataset thì không có metrics.

Output bắt buộc backend/data/evaluation/results/retrieval_results.csv và
retrieval_summary.json, chỉ ghi sau khi tất cả retrieval thành công. CSV có ít
nhất question_id, question, expected_document_id, expected_page_number,
top_1_document_id, top_1_page_number, hit_at_1, hit_at_3, hit_at_5,
reciprocal_rank, latency_ms; bổ sung retrieved_sources để audit nguồn thực tế.
RetrievalEvaluationResult và RetrievalEvaluationSummary là schema báo cáo tại
app/evaluation/schemas.py. Lỗi run/export dùng RetrievalEvaluationError; không
diễn giải exception thành số liệu miss. Script evaluate_retrieval.py nhận
--dataset, --top-k và --output-directory. Không tạo số liệu giả hoặc chép fixture
test thành kết quả nghiên cứu. Dataset chính thức hiện trống, chưa xuất report.

## Enum cố định

| Enum | Giá trị chính xác |
| --- | --- |
| UserRole | ADMIN, LECTURER, STUDENT |
| DocumentVisibility | PRIVATE, SUBJECT, PUBLIC |
| DocumentProcessingStatus | UPLOADED, PROCESSING, READY, FAILED |
| ConversationScope | DOCUMENT, SUBJECT, PRIVATE_DOCUMENT |
| MessageRole | USER, ASSISTANT |

Các enum được khai báo thống nhất tại `backend/app/core/enums.py`.

## Database table name cố định

`users`, `majors`, `subjects`, `documents`, `document_chunks`, `conversations`,
`messages`, `message_sources`. Không chuyển thành tên số ít.
Các model tại `backend/app/models/`, engine/session tại `app/db/`; migration initial tạo đúng tám bảng trên.

## Cấu trúc bắt buộc

Root gồm `backend/`, `frontend/`, `docs/`, `README.md`.
Backend gồm `app/`, `scripts/`, `tests/`, `data/`, `alembic/`,
`requirements.txt`, `.env.example`, `README.md`.

Trong `backend/app/`:

```text
main.py
core/{config.py,logging.py,exceptions.py}
rag/{schemas.py,document_loader.py,text_cleaner.py,chunker.py}
rag/embeddings/{base.py,sentence_transformer.py}
rag/vectorstores/{base.py,chroma.py}
rag/retriever.py
rag/llms/{base.py,openai_provider.py}
rag/{prompt_builder.py,service.py}
rag/indexing_service.py
evaluation/{schemas.py,metrics.py,evaluator.py,experiment_runner.py}
evaluation/dataset_loader.py
api/v1/
models/
schemas/
repositories/
services/
db/
```

## Quy tắc code

- Python type hints bắt buộc; docstring cho class/function quan trọng.
- Chia module theo trách nhiệm, không gom toàn bộ code vào một file.
- Không đặt business logic trong FastAPI route.
- Configuration từ environment; không hard-code API key.
- Có logging, custom exception phù hợp và unit test.
- Code dễ đọc, dễ giải thích khi bảo vệ; không thêm framework không cần thiết.
- Không đổi public interface khi chuyển bước; không code giả không sử dụng được.

## Quy tắc ứng dụng phase 11–40

- LLMProvider.generate(system_prompt, user_prompt) -> str; RAGService.ask giữ Retriever và sources từ RetrievedChunk, không biết user/role/JWT.
- Không có context: `Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.`; không gọi LLM.
- Public register chỉ STUDENT. ADMIN quản lý user và danh mục Major/Subject. Không xóa/giáng vai trò admin hoạt động cuối cùng.
- STUDENT upload PRIVATE; LECTURER upload PRIVATE/SUBJECT; ADMIN thêm PUBLIC. SUBJECT cần subject_id; PRIVATE cá nhân không có subject_id.
- PRIVATE chỉ uploader/ADMIN đọc; xóa chỉ uploader/ADMIN. SUBJECT/PUBLIC cho người đã đăng nhập.
- Hội thoại chỉ chủ sở hữu được xem/chat/xóa, kể cả ADMIN không đọc của người khác. PRIVATE_DOCUMENT cần PRIVATE do chính user upload.
- SUBJECT chat chỉ dùng tài liệu SUBJECT/PUBLIC của đúng môn, READY và có quyền truy cập. ID được kiểm tra trước khi gọi RAGService.
- PostgreSQL lưu metadata/chunks/message_sources, không lưu embedding vectors. Chroma collection vẫn là `document_chunks`.
- Upload xử lý đồng bộ, lưu UPLOADED → PROCESSING → READY hoặc FAILED. Pipeline cũ không bị sao chép; adapter quan sát chunk đã ghi để lưu metadata.
- ExperimentRunner dùng index riêng, cùng corpus/dataset cho mỗi cấu hình. Hit@k không đo khi top_k < k (CSV trống); MRR@top_k. Không tạo báo cáo nghiên cứu từ fixture.
- Business API chỉ `/api/v1`; `/docs` là alias Swagger và `/health` là endpoint kiểm tra được yêu cầu thêm. URL tài liệu versioned giữ nguyên.

## Audit và nghiệm thu 2026-10-17

Yêu cầu mở rộng ở final-audit-request.txt cho phép audit/polish/evaluation/deployment, không xây lại project. Giữ nguyên mọi tên module/class/enum/table/API và public RAG method. Settings thêm defaults vận hành và ngân sách; source business response thêm text nullable, không đổi DocumentPage/DocumentChunk/RetrievedChunk. Dataset nghiên cứu bổ sung ở data/research vẫn đúng tám cột reference_answer. API.md và ARCHITECTURE.md viết hoa đúng tên yêu cầu mới; generated inventory ở API_INVENTORY.md để không ghi đè tài liệu. Không có corpus/metrics/charts học thuật giả; chưa có real data/key thì báo PARTIAL và tooling sẵn sàng.

## Research phase 2026-10-17

Spec: research-phase-request.txt. Scope limited to evaluation modules, research CLIs, tests and docs. Preserve RAG core/public names and legacy ExperimentRunner outputs; add research exports/details/diagnostics, selected-config generation/OOS/citation and conditional charts/reports. Dataset/source format remains reference_answer with one expected ID/page; no synthetic study data, automatic manual scores or production-config selection.

## Nâng cấp tương thích 21–22/10/2026

Theo yêu cầu nâng cấp ứng dụng, bổ sung khả năng tùy chọn quanh các interface hiện có; không đổi tên hoặc fields của ba domain schema, enum, tám bảng hay URL API nghiệp vụ.

- `PDFOCRProcessor` là tầng riêng được inject tùy chọn vào indexing. `PDFDocumentLoader.load` vẫn không OCR; giữ nguyên số trang và PDF gốc. OCR không tự chạy lại trên upload hoặc nghiên cứu cũ.
- `Retriever` giữ public method, thêm tùy chọn constructor tương thích cho tìm kiếm BM25/vector/RRF. `VectorStore` không thêm abstract method bắt buộc; Chroma cung cấp khả năng lexical riêng. `score` luôn là cosine; `rank` phản ánh chế độ đã chọn.
- Chat chỉ đọc câu USER gần nhất của chính hội thoại sau kiểm tra quyền, có giới hạn. Lưu nguyên nội dung người dùng; không dùng câu ASSISTANT làm bằng chứng tài liệu.
- `RAGService.ask` và `LLMProvider.generate` giữ nguyên. Khả năng stream bổ sung không giả lập delta bằng cách cắt phản hồi đã hoàn tất. Cùng POST messages hỗ trợ `Accept: text/event-stream`; client JSON cũ vẫn dùng được.
- `evidence_status` là thuộc tính response tính từ trích dẫn thật, không thêm bảng/cột hoặc thay schema RAG. Nó mô tả nguồn được dẫn, không xác nhận độ đúng ngữ nghĩa.
- Cấu hình nghiên cứu mới ghi mode, giới hạn và policy v1/v2, phục hồi từ snapshot khi chạy job. Bản cũ không bị sửa hoặc gắn lại điểm cho tính năng mới. Thí nghiệm vẫn đọc text gốc và ghi rõ không OCR.

Giới hạn: xem [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md).

## Bổ sung tương thích ngày 22–23/10/2026

Giữ tám bảng, mọi enum và domain schema. Migration `67ad48c12ef0` chỉ thêm metadata processing_stage, processing_error, processing_attempts vào documents. Upload `POST /api/v1/documents` giữ 201, có thể trả UPLOADED/QUEUED để worker xử lý nền; `POST /api/v1/documents/{id}/retry` là API bổ sung trả 200 cho chủ tài liệu/ADMIN khi FAILED. DocumentIndexingService.index_pdf không đổi chữ ký; progress_callback là keyword constructor/factory tùy chọn. Không thay đổi hoặc ghi lại kết quả nghiên cứu gốc.

## Bổ sung ngôn ngữ theo yêu cầu chủ dự án ngày 25/10/2026

Chủ dự án yêu cầu đọc tài liệu tiếng Anh và chọn trả lời bằng tiếng Anh hoặc tiếng Việt. Bổ sung `answer_language: Literal["vi", "en"] = "vi"` dạng keyword-only vào `RAGService.ask`/`stream`, cùng trường tùy chọn của `MessageCreate`; giữ nguyên bốn tham số positional của `ask`, tên class/domain object, bảng và đường dẫn API. Client cũ tiếp tục trả lời tiếng Việt. PromptBuilder, phục hồi citation và tóm tắt nhận cùng lựa chọn; không có context thì không gọi LLM và dùng câu từ chối theo ngôn ngữ đã chọn. Hằng từ chối tiếng Việt và quy tắc chấm OOS cũ giữ nguyên. Đây là phần mở rộng tương thích được yêu cầu, không đổi hoặc bổ sung số liệu thực nghiệm. Xem ANSWER_LANGUAGE.

## Mốc tải nhiều tệp và Word ngày 25/10/2026 — được thay thế về cách lưu Word

Chủ dự án cho phép tải nhiều tài liệu cùng lúc và thêm Word. UI chọn PDF/DOC/DOCX, gửi từng tệp tuần tự qua `POST /api/v1/documents` hiện có. DocumentService chuyển Word cục bộ sang PDF trước khi lưu; file_name chuẩn đổi sang đuôi `.pdf`, mime_type là application/pdf và file_size tính bản PDF. PDFDocumentLoader.load và DocumentIndexingService.index_pdf vẫn chỉ nhận PDF, không đổi tên/chữ ký hoặc domain schema. Trích dẫn theo trang PDF sau chuyển đổi; không suy ra trang Word gốc. Giữ tám bảng và các enum, không có migration. Xem MULTI_FILE_WORD_UPLOAD.

## Sửa theo yêu cầu chủ dự án: đọc nguyên bản Word trực tiếp

Chủ dự án yêu cầu giữ DOC/DOCX và hỏi trực tiếp, không chuyển PDF. Luồng hiện tại lưu byte, file_name, MIME và dung lượng tệp Word gốc. `WordDocumentLoader.load` trả cùng DocumentPage theo các đoạn/hàng bảng; DOCX đọc XML, DOC trích xuất văn bản UTF-8 cục bộ. `DocumentIndexingService.index_document` bổ sung lựa chọn loader, giữ nguyên `index_pdf` và `PDFDocumentLoader.load`. Không đổi trường domain schema: `page_number` là chỉ số đoạn logic khi nguồn Word; API nguồn thêm `location_type=SEGMENT`, UI và prompt gọi Đoạn/Segment, không gọi trang vật lý Word. PDF vẫn là `PAGE` và giữ số trang thật. Phạm vi tóm tắt dùng vị trí trang/đoạn. Endpoint file giữ đường dẫn và trả tệp/MIME gốc, endpoint `/api/v1/documents/{id}/content` bổ sung nội dung Word có kiểm tra quyền và no-store. Tám bảng và các enum không đổi, không migration. Nghiên cứu theo trang giữ PDF-only; không giả kết quả Word. PDF đã có, dữ liệu/điểm học thuật không bị sửa; tài liệu từng chuyển thành PDF cần tải lại tệp Word gốc.

## Bổ sung không gian theo vai trò ngày 17/12/2026

Chủ dự án yêu cầu thêm tính năng riêng cho giảng viên, sinh viên và quản trị viên. Tám bảng lõi, mọi enum, ba domain schema và các interface RAG giữ nguyên; các mục trên vẫn đúng cho phần lõi. Migration `1c7e4b92d5a0` (nối từ `d3f71a2c9b60`) thêm năm bảng học tập `study_sets`, `study_attempts`, `saved_citations`, `pinned_questions`, `audit_events`, chỉ có khóa ngoại trỏ tới bảng lõi. Kiểm tra hợp đồng xác nhận đúng tập 13 bảng (68 mục). API bổ sung 19 endpoint dưới `/api/v1` (`/study-sets`, `/study-sets/draft`, `/study-attempts`, `/notebook`, `/subjects/teaching`, `/subjects/{id}/insights`, `/subjects/{id}/pinned-questions`, `/admin/subject-usage`, `/audit-events`), không đổi đường dẫn cũ. Thống kê lớp chỉ trả số liệu gộp, nội dung câu hỏi chỉ khi từ ba người học; bộ ôn tập không trích tài liệu PRIVATE; nhật ký không ghi tài liệu PRIVATE.


## Bổ sung nhóm lớp, bộ có giờ và kết quả từng câu ngày 18/12/2026

Phần lõi tiếp tục giữ nguyên. Migration `7d2e9a41c3b8` (nối từ `1c7e4b92d5a0`) thêm hai bảng `class_groups`, `class_group_members` và các cột nullable của `study_sets` (`class_group_id`, `time_limit_minutes`, `due_at`) và `study_attempts` (`answers`, `duration_seconds`, `late`); kiểm tra hợp đồng xác nhận đúng tập 15 bảng (70 mục). API bổ sung 8 endpoint: `GET /study-sets/{id}/analysis`, `GET /study-sets/{id}/export`, `GET|POST /subjects/{id}/class-groups`, `GET /subjects/{id}/class-group-candidates`, `PATCH|DELETE /class-groups/{id}`, `PUT /class-groups/{id}/members`. Bộ giao cho một nhóm chỉ thành viên nhóm và người quản lý thấy; điểm của lượt làm có đáp án từng câu do server chấm lại từ bộ, không tin số do trình duyệt gửi; kết quả từng câu chỉ trả số liệu gộp từ lượt làm đầu tiên của mỗi học viên, không có tên.
