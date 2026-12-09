# Backend — smart-learning-rag

Backend sử dụng **Python 3.12**. RAG, business API, JWT và PostgreSQL đã được triển khai. Giữ nguyên naming theo
[PROJECT CONTRACT](../docs/PROJECT_CONTRACT.md).

Google sign-in được triển khai bên cạnh email/mật khẩu; bật bằng OAuth Web Client ID
ở `GOOGLE_CLIENT_ID`, sau khi migrate database. Xem [GOOGLE_AUTH_SETUP](../docs/GOOGLE_AUTH_SETUP.md).
Không dùng API key Gemini hoặc lưu Client Secret cho luồng GIS popup này.

## Tạo virtual environment và cài dependency

Chạy từ `smart-learning-rag/backend` trên macOS/Linux:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
test -f .env || cp .env.example .env
```

Trên Windows PowerShell, thay hai lệnh đầu bằng:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
```

requirements.txt gồm nền tảng web, thư viện RAG và LLM,
SQLAlchemy 2/Alembic và công cụ test. Cài sentence-transformers kéo theo PyTorch
nên lần cài đầu có thể tải nhiều dữ liệu. Model embedding chỉ tải khi gọi provider
lần đầu, không tải khi import module hoặc khởi động FastAPI.
Các khoảng version giới hạn nâng cấp major; đây chưa phải lockfile tái lập toàn bộ
dependency bắc cầu. PostgreSQL dùng psycopg 3; mật khẩu dùng Argon2id và access token dùng JWT.

## Cấu hình

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| APP_NAME | smart-learning-rag | Tên ứng dụng trên OpenAPI |
| APP_ENV | development | development, test hoặc production |
| API_V1_PREFIX | /api/v1 | Giá trị duy nhất được chấp nhận |
| LOG_LEVEL | INFO | DEBUG, INFO, WARNING, ERROR hoặc CRITICAL |
| EMBEDDING_MODEL_NAME | sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 | Model đa ngôn ngữ hoặc đường dẫn model SentenceTransformer cục bộ |
| EMBEDDING_BATCH_SIZE | 32 | Số text mỗi batch, phải > 0 |
| EMBEDDING_CACHE_DIR | backend/data/embedding_models | Cache model; đường dẫn tương đối neo theo backend/ |
| CHROMA_PERSIST_DIRECTORY | backend/data/chroma | Thư mục Chroma bền vững; đường dẫn tương đối neo theo backend/ |
| RAG_CANDIDATE_MULTIPLIER | 3 | Số lần Top K lấy ứng viên cho câu trả lời QA; không đổi phép đo raw retrieval |
| RAG_SUMMARY_MAX_CHUNKS | 1000 | Giới hạn tổng chunk cho tóm tắt toàn phạm vi |
| RAG_SUMMARY_MAX_CHARACTERS | 40000 | Giới hạn tổng ký tự text; vượt giới hạn báo lỗi trước LLM |
| RAG_SUMMARY_MAX_SOURCES | 30 | Số nguồn khác nhau tối đa cho một bản tóm tắt |
| GEMINI_THINKING_LEVEL | unset | Tùy chọn low/medium/high cho model hỗ trợ; không gửi khi để trống |
| RESEARCH_STORAGE_PATH | backend/data/research/runtime | Dataset/job/snapshot/kết quả/index nghiên cứu web; đường dẫn tương đối neo theo backend/, tách khỏi upload và Chroma ứng dụng |

`core/config.py` đọc `.env` tại backend, độc lập với thư mục gọi lệnh.
Ưu tiên: tham số Settings trực tiếp → environment → `.env` → mặc định.
`get_settings()` cache cấu hình cho mỗi process; khởi động lại sau khi đổi `.env`.
`.env` không cần để import app/xem Swagger, nhưng API nghiệp vụ cần DATABASE_URL và JWT_SECRET_KEY hợp lệ. `.env` và dữ liệu sinh ra
được bỏ qua bởi Git. `.env.example` không chứa thông tin bí mật.

## Chạy ứng dụng

```bash
python -m uvicorn app.main:app --reload
```

- Swagger: http://127.0.0.1:8000/api/v1/docs
- OpenAPI: http://127.0.0.1:8000/api/v1/openapi.json
- ReDoc: http://127.0.0.1:8000/api/v1/redoc

Các router auth/users/majors/subjects/documents/conversations/research được ghép tại
`api/v1/__init__.py`. Swagger cũng có alias http://localhost:8000/docs.
Không đặt business logic trong router.

RAGService giữ interface cũ và chuyển yêu cầu tóm tắt toàn tài liệu sang
DocumentSummaryService. Nguồn trích dẫn dùng chunk ID có thật trong context.
Xem [RAG_PIPELINE](../docs/RAG_PIPELINE.md) và
[nghiệm thu nâng cấp](../docs/ANSWER_QUALITY_ACCEPTANCE.md).

Logger ứng dụng ghi stderr; logger con theo namespace `app.*` kế thừa cấu hình.
Log khởi động không chứa nội dung Settings. Log truy cập của Uvicorn do Uvicorn
quản lý riêng. ConfigurationError báo field sai và dừng startup.

## Đọc và kiểm tra PDF

Đặt tài liệu PDF của bạn tại `data/sample.pdf`, rồi chạy từ `backend/` sau khi
kích hoạt virtual environment:

```bash
python scripts/inspect_pdf.py data/sample.pdf
```

CLI hiển thị tên tài liệu, tổng số trang PDF, số trang có text và tối đa 500 ký tự
preview cho mỗi trang có text. Ví dụ với PDF 3 trang, trang 2 rỗng:

```text
Document: sample.pdf
Total PDF pages: 3
Pages containing text: 2

Preview page 1:
Nội dung trang đầu...

Preview page 3:
Nội dung trang thứ ba...
```

Trong code Python, dùng đúng interface:

```python
from app.rag.document_loader import PDFDocumentLoader

pages = PDFDocumentLoader().load("data/sample.pdf", document_id="document-1")
```

Mỗi phần tử là `DocumentPage`; `document_name` là tên file có phần mở rộng,
`page_number` giữ nguyên số trang gốc bắt đầu từ 1. Nội dung Unicode trích xuất
được giữ nguyên, bao gồm khoảng trắng và xuống dòng. Chỉ dùng `strip()` để kiểm
tra trang không có nội dung, không thay đổi text trả về. Chưa có OCR: trang scan
chỉ chứa ảnh sẽ bị bỏ qua nếu không có lớp text. PDF có lớp text/font mapping
không hợp lệ có thể không trích xuất được nội dung chính xác.

Loader ghi log `total_pages` và `pages_with_text`, không log nội dung tài liệu.
CLI dùng tên file không có đuôi làm document_id phục vụ kiểm tra; khi tích hợp
ingestion, bên gọi phải truyền document_id tương ứng với tài liệu của mình.

`DocumentLoadError` báo file thiếu, đường dẫn không phải file hoặc đuôi không
phải PDF. `PDFReadError` báo nội dung không phải PDF, PDF hỏng, cần mật khẩu hoặc
lỗi đọc trang; đây là lớp con của DocumentLoadError. File luôn được đóng khi đọc
xong hoặc có lỗi; lỗi giữa chừng không trả kết quả thiếu trang. CLI báo lỗi qua
stderr và trả exit code 1. Cleaning được xử lý riêng tại `text_cleaner.py`.

Tham khảo API: [PyMuPDF Document](https://pymupdf.readthedocs.io/en/latest/document.html)
và [Page.get_text](https://pymupdf.readthedocs.io/en/latest/page.html#Page.get_text).

## Chuẩn hóa text

`PDFDocumentLoader` chịu trách nhiệm đọc file và trả từng trang cùng metadata,
giữ nguyên text trích xuất. `TextCleaner` chỉ nhận một chuỗi và trả chuỗi đã chuẩn
hóa whitespace; không đọc file, gộp trang hoặc thay đổi DocumentPage. Bên gọi
chọn thời điểm clean sau khi load:

```python
from app.rag.text_cleaner import TextCleaner

cleaned_text = TextCleaner().clean("  Định lý  1.2:\tP(A) = 0.5.\n\n\nChứng minh.  ")
assert cleaned_text == "Định lý 1.2: P(A) = 0.5.\n\nChứng minh."
```

Quy tắc cố định: chuẩn hóa kiểu xuống dòng thành `\n`, gộp whitespace trong mỗi
dòng thành một space ASCII, bỏ whitespace đầu/cuối và giữ tối đa một dòng trống
giữa các đoạn. Chuỗi rỗng hoặc toàn whitespace cho kết quả `""`. Giữ dấu tiếng
Việt, chữ hoa/thường, dấu câu, số và công thức; không lọc nội dung học thuật.
Hàm không có trạng thái, không dùng model/API ngoài và clean lặp lại không đổi
kết quả. Ký tự không phải whitespace không bị xóa hoặc thay đổi.

## Chia chunk và chạy thực nghiệm

Chạy từ `backend/` với PDF của bạn:

```bash
python scripts/inspect_chunks.py data/sample.pdf \
  --chunk-size 500 \
  --chunk-overlap 100
```

CLI gọi PDFDocumentLoader → TextCleaner → DocumentChunker, hiển thị:

```text
Total pages:
Total chunks:
Average chunk length:
Min chunk length:
Max chunk length:
```

`Total pages` là số trang thực trong PDF, kể cả trang không có text; thống kê độ
dài tính bằng ký tự trên các chunk sau cleaning. Sau thống kê là tối đa 5 chunk
đầu, kèm ID, tên tài liệu, số trang gốc, chunk_index và text. Khi PDF không có
text, tổng chunk và các thống kê độ dài đều bằng 0. Lỗi được in ra stderr cùng
exit code 1. Có thể thay `--chunk-size` bằng 300, 500, 800 hoặc 1000 và
`--chunk-overlap` bằng 50, 100 hoặc 150 mà không sửa source.

Trong code Python:

```python
from app.rag.chunker import DocumentChunker

chunks = DocumentChunker().chunk_pages(pages, chunk_size=500, chunk_overlap=100)
```

Chunker không tự clean text. Giới hạn chunk_size và overlap hiện là số ký tự
Python, không phải byte hoặc token. Tham số phải thỏa `chunk_size > 0` và
`0 <= chunk_overlap < chunk_size`, nếu sai sẽ phát sinh ValueError.

Chunk luôn nằm trong một trang; ưu tiên ranh giới đoạn, rồi câu, rồi cắt theo
chiều dài. Trong mỗi loại chọn ranh giới cuối cùng phù hợp, với chunk dài hơn
overlap để bảo đảm tiến lên. Phần còn lại vừa giới hạn được giữ nguyên. Ranh
giới câu dùng heuristic dấu kết câu, không phải mô hình ngôn ngữ nhận biết mọi
viết tắt. Không gộp trang hoặc chuyển overlap qua trang mới.

Window kế tiếp bắt đầu tại `end - chunk_overlap`; window toàn whitespace bị bỏ.
Metadata không mất; chỉ số bắt đầu từ 0 và tăng riêng theo document_id xuyên
qua các trang trong một lần gọi. UUID5 dựa trên metadata/index/text giúp ID lặp
lại ổn định cho cùng đầu vào có thứ tự và khác nhau giữa các chunk trong kết
quả. Đổi thứ tự trang hoặc text có thể làm thay đổi ID/index. `_chunk_text`
tách phần tính cửa sổ khỏi tạo DocumentChunk để sau này hỗ trợ token-based
chunking mà giữ nguyên public method. Chunker không gọi embedding hoặc vector database.

## Embedding provider

Interface `EmbeddingProvider` là abstract class có ba public method cố định:

```python
embed_documents(texts: list[str]) -> list[list[float]]
embed_query(text: str) -> list[float]
get_dimension() -> int
```

`SentenceTransformerEmbeddingProvider` triển khai interface, đọc model từ Settings
và biến môi trường `EMBEDDING_MODEL_NAME`, không phụ thuộc VectorStore/Retriever.
Model mặc định là paraphrase-multilingual-MiniLM-L12-v2, hỗ trợ tiếng Việt và cho
384 chiều. Khi đổi model, dimension được đọc từ model chứ không hard-code.
Xem [danh sách ngôn ngữ của Sentence Transformers](https://www.sbert.net/docs/sentence_transformer/pretrained_models.html#multilingual-models)
và [model card](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2).

Provider tạo model một lần trên mỗi instance, tại lần đầu gọi embedding hoặc
get_dimension. Khi cần, model được tải về EMBEDDING_CACHE_DIR; các lần sau dùng
cache. Model đã lưu cục bộ có thể được chọn bằng EMBEDDING_MODEL_NAME. FastAPI
hiện chưa tạo provider hoặc tải model khi startup. Nội dung tài liệu không được
gửi đến dịch vụ embedding; inference chạy qua model trên máy.

```python
from app.rag.embeddings.sentence_transformer import SentenceTransformerEmbeddingProvider

provider = SentenceTransformerEmbeddingProvider()
vectors = provider.embed_documents([
    "Trí tuệ nhân tạo là gì?",
    "Khái niệm về trí tuệ nhân tạo",
])
query_vector = provider.embed_query("Trí tuệ nhân tạo là gì?")
dimension = provider.get_dimension()
```

Documents được encode theo batch (EMBEDDING_BATCH_SIZE), giữ thứ tự đầu vào.
Query và documents dùng cùng model, cùng `encode` và chuẩn hóa L2
(`normalize_embeddings=True`), trả list float Python. Phiên bản này dùng model
đối xứng; nếu thay bằng model yêu cầu query/passage prefix hoặc prompt riêng,
cần bổ sung xử lý trong adapter, giữ nguyên interface EmbeddingProvider.
Tokenizer áp dụng giới hạn độ dài của model; chunk_size theo ký tự không phải
giới hạn token của model.

Danh sách texts rỗng, text rỗng hoặc chỉ chứa whitespace phát sinh ValueError
trước khi tải model. EmbeddingError báo lỗi tải/encode, dimension không hợp lệ,
vector sai shape, NaN/Inf hoặc vector zero. Logging chỉ ghi model, dimension,
batch size và số text; không ghi nội dung tài liệu/câu hỏi.

CLI dùng đúng ba câu tiếng Việt đã yêu cầu và tính cosine từng cặp:

```bash
python scripts/inspect_embeddings.py
```

CLI hiển thị model, dimension, ba câu và `Similarity (1, 2)`, `(1, 3)`, `(2, 3)`.
Không cần API key cho model mặc định công khai. Lần chạy kiểm chứng với model
mặc định cho dimension 384 và similarities xấp xỉ 0.922551, 0.026611, 0.021444.
Đây là kết quả quan sát, không phải điểm kỳ vọng hay ngưỡng để kiểm thử.

## Vector store

`VectorStore` tại `app/rag/vectorstores/base.py` là abstract class với interface
cố định, chỉ trao đổi DocumentChunk, vector và RetrievedChunk:

```python
add_chunks(chunks: list[DocumentChunk], embeddings: list[list[float]]) -> None
search(query_embedding: list[float], top_k: int, document_ids: list[str] | None = None) -> list[RetrievedChunk]
delete_document(document_id: str) -> None
clear() -> None
```

`ChromaVectorStore` dùng PersistentClient và collection duy nhất **document_chunks**.
Thư mục đọc từ `CHROMA_PERSIST_DIRECTORY`; mặc định `backend/data/chroma`.
Collection không đăng ký embedding function: bên gọi cung cấp vector, adapter
không tải model embedding hoặc gọi LLM. Không mở Chroma khi startup FastAPI hiện tại.

Ví dụ nối các đối tượng đã có trong code của bên gọi:

```python
from app.rag.vectorstores.chroma import ChromaVectorStore

store = ChromaVectorStore()
embeddings = provider.embed_documents([chunk.text for chunk in chunks])
store.add_chunks(chunks, embeddings)
query_embedding = provider.embed_query("Trí tuệ nhân tạo là gì?")
results = store.search(query_embedding, top_k=5, document_ids=["document-1"])
```

ID Chroma là chunk_id. Metadata lưu đủ chunk_id, document_id, document_name,
page_number và chunk_index; text nằm ở trường documents. Thêm lại chunk_id sẽ
upsert (cập nhật text, metadata và vector), không tạo bản sao. Duplicate ID trong
cùng một lần gọi bị từ chối. Chunks và embeddings phải cùng số phần tử; vector
phải không rỗng, hữu hạn, không zero và cùng dimension trong batch. Input không
hợp lệ phát sinh ValueError; lỗi lưu/tìm kiếm được bọc thành VectorStoreError.
Các lần ghi lớn được chia theo giới hạn batch Chroma. Nhiều batch không phải
một transaction chung; lỗi backend giữa chừng có thể để lại batch đã ghi.

Collection cố định metric cosine. Theo
[định nghĩa Chroma](https://docs.trychroma.com/docs/collections/configure),
`distance = 1 - cosine_similarity`; adapter trả `score = 1 - distance`, giới hạn
roundoff về [-1, 1]. Score cao hơn nghĩa là liên quan hơn, không phải xác suất.
Chroma distance không xuất hiện trong public interface hoặc domain schema.
Collection có sẵn dùng metric khác bị từ chối để tránh diễn giải sai score.

Search luôn trả list[RetrievedChunk], xếp theo relevance giảm dần, rank từ 1;
top_k phải là số nguyên dương. Kết quả có thể ít hơn top_k nếu không đủ chunk.
`document_ids=None` tìm mọi tài liệu; `[]` không tìm tài liệu nào; danh sách có
ID dùng metadata filter `$in`. Không có dữ liệu hoặc không có kết quả trả `[]`.

`delete_document` chỉ xóa chunk đúng document_id; gọi lại khi tài liệu không tồn
tại là hợp lệ. `clear` xóa và tạo lại document_chunks, reset dimension của
collection, giữ nguyên các collection khác. Các instance cùng thư mục làm mới
handle mỗi thao tác để dùng được sau clear. Không có transaction phối hợp clear
với truy vấn/ghi đồng thời từ process khác. Muốn thay model embedding phải đảm
bảo cùng không gian vector với dữ liệu đã lưu; cùng dimension không có nghĩa là
cùng model. Rebuild collection và nạp lại chunk khi đổi model.

Test dùng Chroma thật trong thư mục tạm, vector số nhỏ có cosine tính tay để
kiểm chứng score và ranking; không tải model, không dùng embedding service/LLM.
Persistence được kiểm tra bằng subprocess mới, không chỉ instance cùng process.

## Index tài liệu PDF

`DocumentIndexingService` nằm trong `app/rag/indexing_service.py`, nhận năm
dependency qua constructor: PDFDocumentLoader, TextCleaner, DocumentChunker,
EmbeddingProvider và VectorStore. Service chỉ điều phối các component, không
chọn model, không khởi tạo concrete store và không gọi Retriever/LLM.

Public method cố định:

```python
index_pdf(
    file_path: str,
    document_id: str,
    chunk_size: int = 500,
    chunk_overlap: int = 100,
) -> IndexingResult
```

Service load từng trang, tạo DocumentPage mới với text đã clean, chunk theo
tham số, embed toàn bộ chunk theo batch của provider, kiểm tra số vector và
dimension rồi gọi `VectorStore.add_chunks`. Không thay đổi trang/schema nguồn.
`IndexingResult` là Pydantic model trong `app/rag/schemas.py` với các field:

| Field | Ý nghĩa |
| --- | --- |
| document_id | ID do bên gọi cung cấp, không được rỗng/whitespace |
| document_name | Tên file PDF có phần mở rộng |
| page_count | Số trang có text sau cleaning được đưa vào index, không tính trang rỗng |
| chunk_count | Số chunk được truyền thành công vào vector store |
| embedding_dimension | Dimension do EmbeddingProvider công bố và khớp các vector |

page_count/chunk_count không âm, embedding_dimension > 0. PDF không có nội dung
để index phát sinh DocumentIndexingError trước khi tải model. Lỗi loader,
embedding và store được truyền về bên gọi; service chỉ trả kết quả sau khi
add_chunks thành công. Log ghi ID/tên tài liệu và số trang/chunk/dimension.

Script `scripts/index_document.py` ghép các dependency từ Settings/environment:

```bash
python scripts/index_document.py data/sample.pdf \
  --document-id sample-001 \
  --chunk-size 500 \
  --chunk-overlap 100
```

Với PDF có hai trang text và một trang rỗng, mỗi trang text vừa một chunk,
model mặc định 384 chiều, output là:

```text
Document: sample.pdf
Pages: 2
Chunks: 2
Embedding dimension: 384
Indexing completed.
```

Script cần `--document-id`; hai tham số chunk mặc định 500/100. Dùng các biến
EMBEDDING_MODEL_NAME, EMBEDDING_BATCH_SIZE, EMBEDDING_CACHE_DIR và
CHROMA_PERSIST_DIRECTORY đã mô tả ở trên. Lỗi in ra stderr, exit code 1, không in
thông báo hoàn thành. Lần chạy đầu có thể cần mạng tải model; các lần sau dùng cache.

Storage theo semantics upsert của VectorStore. Cùng file, document_id và tham
số sẽ cập nhật cùng chunk ID, không nhân bản. Nếu đổi nội dung hoặc tham số
chunking, ID mới không tự xóa chunk cũ: bên gọi cần `delete_document(document_id)`
trước khi nạp lại toàn bộ tài liệu. Pipeline chưa có transaction rollback nhiều
batch Chroma. Lỗi ở bước chuẩn bị/embedding không ghi hoặc xóa dữ liệu cũ.

Integration test dùng PDF thật có tiếng Việt/trang rỗng, model SentenceTransformer
BoW cục bộ và Chroma persistent trong thư mục tạm; không cần mạng/API key/LLM.
Fixture model dùng chung tại `tests/rag/conftest.py`.

## Truy xuất tài liệu

`Retriever` tại `app/rag/retriever.py` nhận EmbeddingProvider và VectorStore qua
constructor. Public method cố định:

```python
retrieve(
    question: str,
    top_k: int = 5,
    document_ids: list[str] | None = None,
    score_threshold: float | None = None,
) -> list[RetrievedChunk]
```

Question phải có ký tự không phải whitespace; top_k phải là số nguyên dương.
Ngưỡng nếu có phải là số hữu hạn. Validation diễn ra trước embedding. Question
hợp lệ được truyền nguyên chuỗi vào `embed_query`, rồi vector đưa vào
`VectorStore.search` cùng top_k/document_ids. Không dùng embed_documents cho câu
hỏi. None tìm mọi document; danh sách ID giới hạn nguồn; [] cho kết quả rỗng
theo hợp đồng VectorStore.

Sau search, giữ những chunk có `score >= score_threshold` nếu ngưỡng được cung
cấp, bao gồm trường hợp ngưỡng 0. Không đặt ngưỡng mặc định hoặc chuyển đổi
distance lần nữa. Giữ thứ tự store trả về và đánh rank liên tục 1..N trên bản sao
RetrievedChunk, không thay đổi metadata/text/score hoặc object gốc của store.
Filter áp dụng trên top_k đã lấy, vì vậy kết quả có thể ít hơn top_k; không gọi
search bổ sung để bù số lượng. Exception embedding/storage được truyền ra bên
gọi và phân biệt với kết quả rỗng. Log ghi số candidate/kết quả, không ghi câu hỏi.

Sau khi index vào cùng CHROMA_PERSIST_DIRECTORY và dùng cùng embedding model:

```bash
python scripts/search_documents.py
```

Có thể cấu hình trong command, ví dụ:

```bash
python scripts/search_documents.py \
  --top-k 5 \
  --document-ids sample-001 \
  --score-threshold 0.5
```

Ngưỡng 0.5 ở ví dụ là tham số minh họa, không phải ngưỡng mặc định hoặc đã được
đánh giá cho tài liệu của bạn. CLI nhập liên tiếp tại `Question:` và hiển thị:

```text
Result 1
Rank:
Score:
Document:
Page:
Chunk ID:
Text:
```

Nếu không có chunk phù hợp, hiển thị đúng `No relevant information found.`.
Câu hỏi rỗng báo lỗi và cho nhập lại. Lỗi model/storage báo stderr, exit code 1;
không trình bày lỗi này như kết quả rỗng. Ctrl+D/EOF hoặc Ctrl+C kết thúc với
exit code 0. Trên Windows console có thể dùng Ctrl+Z rồi Enter để gửi EOF.
Retriever/CLI chỉ trả chunk nguồn, không gọi LLM hoặc tạo câu trả lời.

Tests unit cô lập logic ngưỡng/rank bằng dữ liệu kiểm soát; integration tests
dùng SentenceTransformer cục bộ và Chroma thật để kiểm tra query embedding,
top_k, document filter và CLI tương tác. Không cố định similarity của model.

## Dataset đánh giá cho luận văn

File chính thức: `data/evaluation/questions.csv`. Hiện chỉ có tám cột header,
chưa có câu hỏi hoặc kết quả nghiên cứu. File CSV và hướng dẫn trong thư mục
này được giữ trong Git; cache model, Chroma và kết quả sinh ra vẫn được ignore.

```text
question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes
```

`EvaluationQuestion` tại `app/evaluation/schemas.py` là Pydantic model tương ứng
tám field. question_type chỉ nhận FACTUAL, DEFINITION, COMPARISON, SYNTHESIS hoặc
OUT_OF_SCOPE. question_id/question/reference_answer không rỗng hoặc whitespace.
question_id được trim và phải unique toàn dataset, phân biệt chữ hoa/thường.
reference_answer là văn bản nhãn chuẩn do người biên soạn gán/duyệt, có thể chứa
dấu phẩy, nháy kép, tiếng Việt và nhiều dòng; không tự lowercase hoặc sửa text.

Với câu trong phạm vi, nguồn gồm expected_document_id, expected_document_name và
expected_page_number >= 1 là bắt buộc. Với OUT_OF_SCOPE, cả ba trường nguồn được
để trống; số trang nếu điền vẫn phải >= 1. Null trong CSV là ô trống. notes có
thể trống nhưng cột luôn phải tồn tại. Số trang là số gốc của PDF, không phải
thứ tự trang sau khi loader bỏ trang rỗng.

Loader riêng tại `app/evaluation/dataset_loader.py`:

```python
from app.evaluation.dataset_loader import load_evaluation_dataset

questions = load_evaluation_dataset()
# Hoặc load_evaluation_dataset("data/evaluation/questions.csv")
```

Đường dẫn mặc định neo theo backend, độc lập cwd. CSV phải UTF-8/UTF-8 BOM, phân
cách bằng dấu phẩy, quote đúng chuẩn khi text có dấu phẩy/nháy kép/xuống dòng.
Thứ tự cột được phép đổi nhưng tám tên phải chính xác, không có alias/cột dư
hoặc header trùng. Record thừa/thiếu field, type sai hoặc ID trùng đều bị từ
chối. EvaluationDatasetError báo vị trí record/dòng; không trả dataset dở dang.
File chỉ có header trả []; file không có header là lỗi.

```bash
python scripts/validate_evaluation_dataset.py
python scripts/validate_evaluation_dataset.py data/evaluation/questions.csv --require-non-empty
```

CLI in trạng thái kiểm tra cấu trúc, tổng số câu và số câu theo loại. Template
rỗng được thông báo rõ; --require-non-empty trả exit code 1 khi chưa có mẫu.
Lỗi cũng trả code 1 và in stderr, không có traceback. Không tính hoặc công bố
chỉ số nghiên cứu, không gọi model để sinh nhãn, không xác minh nội dung đáp án.
Quy trình gán nhãn và duyệt nguồn tại [data/evaluation/README.md](data/evaluation/README.md).

## Đánh giá retrieval

Chạy sau khi gán nhãn dataset và index corpus bằng cùng cấu hình model/store:

```bash
python scripts/evaluate_retrieval.py \
  --dataset data/evaluation/questions.csv \
  --top-k 5
```

`RetrievalEvaluator` tại `app/evaluation/evaluator.py` nhận Retriever qua
constructor. Method `evaluate(questions, top_k=5, output_directory=...)` thực thi
retrieval cho từng câu, đo latency, tính metrics bằng `evaluation/metrics.py`,
ghi báo cáo và trả RetrievalEvaluationSummary. Có thể đổi thư mục qua
`--output-directory`; mặc định neo theo backend/data/evaluation/results.
Không lọc retrieval bằng expected_document_id, không gọi LLM và không sử dụng
reference_answer để tính metric retrieval.

Nguồn đúng khi **cả document_id và page_number đều bằng nhãn kỳ vọng**. Không
so tên file hoặc fallback sang tên file. Nhiều chunk của cùng nguồn chỉ tạo một
hit; reciprocal rank dùng lần xuất hiện đầu tiên trong danh sách đã xếp hạng.

| Metric | Định nghĩa |
| --- | --- |
| Hit@1, Hit@3, Hit@5 | Trung bình chỉ báo 0/1 nguồn đúng nằm trong k chunk đầu |
| MRR | Trung bình 1/rank nguồn đúng đầu tiên; không tìm thấy trong top_k cho RR = 0 |
| Average Retrieval Latency | Trung bình thời gian đo quanh Retriever.retrieve, đơn vị ms |

top_k phải >= 5 để đo đầy đủ Hit@5. MRR tính trên toàn bộ top_k đã chọn; summary
ghi top_k để diễn giải cutoff. Hit/MRR ở thang [0, 1], không phải phần trăm.
Câu OUT_OF_SCOPE vẫn chạy retrieval nhưng không đưa vào mẫu số Hit/MRR vì không
có nguồn đúng để chấm; các ô Hit/RR của câu này trống trong CSV. Nếu toàn bộ câu
đều OUT_OF_SCOPE, Hit/MRR trong JSON là null, CLI in N/A thay vì tạo giá trị 0.
Latency tính trên mọi câu đã chạy, kể cả OUT_OF_SCOPE; summary ghi rõ hai mẫu số.

Latency dùng perf_counter, tính cả embed_query, vector search và xử lý trong
Retriever.retrieve. Lần gọi đầu gồm lazy model initialization nếu model chưa
được load; không có warmup tự động. Điều kiện này được ghi trong summary; cần
giữ nhất quán trạng thái model/cache khi so sánh các lần chạy. Mỗi câu hiện đo
một lần; ExperimentRunner chạy nhiều cấu hình, chưa phân tích độ bất định thống kê.

Output sau khi mọi câu retrieval đều thành công:

```text
data/evaluation/results/retrieval_results.csv
data/evaluation/results/retrieval_summary.json
```

CSV có đủ question_id, question, expected_document_id, expected_page_number,
top_1_document_id, top_1_page_number, hit_at_1, hit_at_3, hit_at_5,
reciprocal_rank, latency_ms. Các cột bổ sung question_type, is_scored,
retrieved_count, first_relevant_rank và retrieved_sources giúp audit.
retrieved_sources là JSON trong ô CSV, lưu rank/chunk ID/document ID/page/score
thực tế của mọi kết quả, không chép nguyên text chunk vào báo cáo.

JSON có generated_at_utc, top_k, total_questions, scored_questions,
out_of_scope_questions, hit_at_1/3/5, mrr, average_retrieval_latency_ms,
latency_question_count và mô tả chính sách matching/timing/OUT_OF_SCOPE.
Các measurement được ghi với độ chính xác float, không hard-code hoặc round
latency trước khi tính trung bình. CLI chỉ làm tròn phần hiển thị.

Dataset rỗng bị từ chối trước khi khởi tạo store/model, không xuất metrics giả.
Retriever lỗi ở một câu sẽ dừng run với RetrievalEvaluationError, không chuyển
lỗi thành miss/RR = 0 và không ghi kết quả từng phần. Hai file được staging sau
khi có đủ measurement rồi thay từng file đích; đây không phải transaction
atomic cho cả cặp file nếu hệ điều hành lỗi giữa hai lần thay. Tên file cố định
nên một run thành công thay báo cáo cũ; dùng --output-directory riêng để giữ
các lần thí nghiệm. Kết quả sinh ra được Git ignore; .gitkeep giữ thư mục.

Dataset chính thức hiện chỉ có header nên chưa tạo báo cáo nghiên cứu. Unit
tests dùng tình huống tính tay; integration tests thực thi PDF → index →
Retriever → evaluator/CLI với model và Chroma cục bộ, chỉ ghi vào thư mục tạm.
Số liệu của fixture test không phải kết quả luận văn.

## Chạy test

```bash
python -m pytest -q
python -m pytest tests/rag/test_document_loader.py -q
python -m pytest tests/rag/test_text_cleaner.py -q
python -m pytest tests/rag/test_chunker.py -q
python -m pytest tests/rag/test_embedding_provider.py -q
python -m pytest tests/rag/test_vector_store.py -q
python -m pytest tests/rag/test_indexing_service.py -q
python -m pytest tests/rag/test_retriever.py -q
python -m pytest tests/evaluation/test_dataset_loader.py -q
python -m pytest tests/evaluation/test_metrics.py tests/evaluation/test_evaluator.py -q
python -m pytest tests/rag/test_retrieval_evaluation.py -q
python -m pytest -m integration -q
python -m pip check
```

Tests kiểm tra environment/.env, validation cấu hình, che giá trị không hợp lệ
trong thông báo lỗi, lọc/không nhân đôi log, khởi động FastAPI và validation
ba domain schema RAG trong `tests/test_rag_schemas.py`.
Không cần API key, kết nối mạng hoặc database để chạy tests sau khi cài dependency.
Tests embedding tạo/lưu một SentenceTransformer BoW nhỏ bằng thư viện thật để
kiểm tra adapter offline: số vector, dimension, float hữu hạn, norm L2, validation
input và CLI. Không dùng similarity cụ thể hoặc thứ tự semantic làm assertion.
BoW này chỉ là fixture kiểm thử, không phải model sử dụng trong provider thực tế;
CLI mặc định chạy model đa ngôn ngữ pretrained theo Settings.

## Trách nhiệm các folder

| Folder | Nhiệm vụ |
| --- | --- |
| app/ | Python package ứng dụng; main.py ghép ứng dụng |
| app/core/ | Cấu hình, logging, custom exception |
| app/rag/ | Domain schema, xử lý tài liệu, retrieval, prompt, RAGService |
| app/rag/embeddings/ | EmbeddingProvider và adapter sentence-transformers |
| app/rag/vectorstores/ | VectorStore và adapter ChromaDB |
| app/rag/llms/ | LLMProvider, adapter Gemini/OpenAI và factory chọn provider |
| app/evaluation/ | Dataset/schema, retrieval metrics và RetrievalEvaluator; ExperimentRunner |
| app/api/v1/ | Router HTTP với prefix /api/v1 |
| app/models/ | Tám ORM model nghiệp vụ |
| app/schemas/ | Request/response schema nghiệp vụ |
| app/repositories/ | Truy cập dữ liệu nghiệp vụ |
| app/services/ | Authorization và điều phối nghiệp vụ |
| app/db/ | Engine/session PostgreSQL lazy |
| scripts/ | CLI inspect, index, search, validate dataset và evaluate_retrieval.py |
| tests/ | Unit tests và smoke test ứng dụng |
| data/ | Cache model, Chroma; evaluation/questions.csv chính thức được version control |
| alembic/ | Migration PostgreSQL initial và môi trường Alembic |

`app/rag/schemas.py` đã định nghĩa ba Pydantic model dùng chung: DocumentPage
(trang tài liệu), DocumentChunk (đoạn văn bản kèm nguồn), RetrievedChunk
(đoạn truy xuất có score và rank). Tất cả field đều bắt buộc; text không được rỗng
hoặc chỉ chứa khoảng trắng, page_number >= 1, chunk_index >= 0, rank >= 1.
Text hợp lệ được giữ nguyên; score chưa bị giới hạn thang điểm.

`app/rag/document_loader.py` triển khai PDFDocumentLoader dùng các schema trên;
`app/rag/text_cleaner.py` triển khai TextCleaner độc lập để chuẩn hóa whitespace.
`app/rag/chunker.py` triển khai DocumentChunker trả DocumentChunk theo từng trang.
`app/rag/embeddings/` triển khai EmbeddingProvider và adapter sentence-transformers.
`app/rag/vectorstores/` triển khai VectorStore và adapter ChromaVectorStore.
`app/rag/indexing_service.py` triển khai DocumentIndexingService và trả IndexingResult.
`app/rag/retriever.py` triển khai Retriever trả RetrievedChunk đã lọc và đánh rank.
`app/evaluation/` triển khai EvaluationQuestion và load_evaluation_dataset.
`app/evaluation/metrics.py` và `evaluator.py` tính/xuất metrics từ retrieval đã chạy.
Các domain objects tiếp tục được import từ app.rag.schemas; không tạo class
thay thế. Model DocumentChunk trong app.models.document_chunk là ORM metadata,
khác trách nhiệm với DocumentChunk thuộc RAG.

## PostgreSQL, JWT và khởi động đầy đủ

Cài PostgreSQL 18 bằng Homebrew (`brew install postgresql@18`, `brew services
start postgresql@18`) hoặc bộ cài của hệ điều hành. Tạo role có mật khẩu và DB:

```bash
createuser --pwprompt smart_learning_rag
createdb --owner=smart_learning_rag smart_learning_rag
test -f .env || cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Sửa DATABASE_URL và JWT_SECRET_KEY trong .env, rồi chạy:

```bash
alembic upgrade head
alembic check
python scripts/seed_dev_data.py
python -m uvicorn app.main:app --reload
```

Seed yêu cầu APP_ENV=development và DEV_SEED_PASSWORD dài 10–128 ký tự trong
.env. Tạo admin@example.com / lecturer@example.com / student@example.com với
mật khẩu từ env, hai ngành/ba môn minh họa development. Không ghi đè mật khẩu
hoặc nâng quyền tài khoản đã có. Không dùng seed cho production.

Mở terminal khác, chạy frontend:

```bash
cd ../frontend
npm ci
test -f .env || cp .env.example .env
npm run dev
```

### Environment bổ sung

| Biến | Ý nghĩa |
| --- | --- |
| DATABASE_URL | postgresql+psycopg://role:password@host:port/smart_learning_rag |
| LLM_PROVIDER | gemini hoặc openai; mặc định openai để tương thích cấu hình cũ |
| GEMINI_API_KEY | Key Google Gemini, chỉ backend dùng khi chọn gemini |
| OPENAI_API_KEY | Key OpenAI, chỉ backend dùng khi chọn openai |
| LLM_MODEL_NAME | ID API model thuộc provider đã chọn; xem GEMINI_SETUP |
| LLM_TIMEOUT_SECONDS | Timeout mỗi request LLM, mặc định 45 giây |
| LLM_MAX_RETRIES | Tối đa 2 retry mặc định; chỉ retry lỗi tạm thời |
| LLM_MAX_OUTPUT_TOKENS | Giới hạn token đầu ra, mặc định 1024, tối đa 8192 |
| JWT_SECRET_KEY | Secret ký HS256, tối thiểu 32 ký tự, không có mặc định sử dụng được |
| JWT_ALGORITHM | HS256 |
| JWT_ACCESS_TOKEN_EXPIRE_MINUTES | Access token, mặc định 60 phút |
| CORS_ORIGINS | JSON array origin frontend |
| UPLOAD_DIRECTORY | File PDF cục bộ, mặc định data/uploads |
| RESEARCH_STORAGE_PATH | Research web: mặc định data/research/runtime; lưu bền vững và tách khỏi UPLOAD_DIRECTORY/CHROMA_PERSIST_DIRECTORY |
| MAX_UPLOAD_SIZE_MB | Giới hạn file lưu, mặc định 20 MB |
| DEV_SEED_PASSWORD | Chỉ development seed, 10–128 ký tự |

Không log Settings, token hoặc API key. Lỗi validation HTTP không echo input,
đặc biệt password. Không bật SQL echo cho môi trường có dữ liệu người dùng.

### Dịch vụ nghiệp vụ

Route → Service → Repository. get_current_user xác minh JWT và đọc role/status
hiện tại từ users; require_admin/require_roles bảo vệ endpoint. Register công
khai từ chối field role và luôn tạo STUDENT.

Upload chỉ PDF, lưu tên vật lý UUID để tránh path traversal. Pipeline đồng bộ
UPLOADED → PROCESSING → READY/FAILED; metadata chunk chỉ lưu sau indexing thành
công. IndexingVectorStore quan sát chunk ghi qua pipeline cũ và giữ tên PDF gốc,
không sao chép logic loader/chunker/embedding. FAILED không được đưa vào chat.
PDF scan chưa có text sẽ FAILED, không tự OCR. Không public static thư mục uploads.

Khi xóa, xóa vector/chunk, chuyển file sang tên tạm để có thể phục hồi khi SQL
lỗi, xóa DB rồi xóa file tạm. SQL rollback sau khi vector đã xóa sẽ chuyển record
sang FAILED thay vì để READY. Không có transaction phân tán giữa ba storage;
lỗi cleanup được ghi log để xử lý thủ công. Xóa document cascade hội thoại gắn
trực tiếp với document và nguồn tham chiếu; hội thoại SUBJECT vẫn giữ message.

Chat chỉ chủ hội thoại được xem/chat/xóa; ADMIN không đọc hội thoại người khác.
SUBJECT chỉ dùng READY SUBJECT/PUBLIC của đúng môn; PRIVATE_DOCUMENT cần PDF
PRIVATE do chính user upload. Cả hai message và message_sources được commit cùng
nhau sau khi LLM thành công, rollback khi lỗi. Nguồn FK map bằng chunk_id, không
bằng file name. Nội dung lịch sử được lưu nhưng hiện chưa đưa vào prompt đa lượt.

Thông báo không đủ context giữ nguyên tiếng Việt theo contract. RAGService
không biết JWT/user/role và nguồn trả về luôn từ RetrievedChunk. Factory chọn
`GeminiLLMProvider` hoặc `OpenAILLMProvider` từ `LLM_PROVIDER`; cả hai giữ interface
`LLMProvider`, timeout/retry có giới hạn, lỗi API được che chi tiết nhạy cảm.
Xem [cấu hình Gemini](../docs/GEMINI_SETUP.md) để dùng native REST Google với key
riêng; không cần key OpenAI khi chọn Gemini. Các test không cần key thật.

CLI `python scripts/chat_rag.py` dành cho corpus cục bộ không có phân quyền;
không coi CLI là API nghiệp vụ. CLI index_document cũng không tạo record users/
documents/document_chunks trong PostgreSQL. Dùng upload API nếu cần liên kết chat.

## ExperimentRunner

```bash
python scripts/run_experiments.py \
  --document sample-001=data/sample.pdf \
  --dataset data/evaluation/questions.csv \
  --config data/evaluation/experiments.yaml
```

Có thể lặp --document cho nhiều PDF. Mọi run sử dụng cùng documents và questions.
Chroma thí nghiệm là data/experiments/chroma, khác index app; mỗi cấu hình clear
index riêng rồi index lại. Không gọi LLM. Config YAML chứa bốn exp_001…exp_004.
CSV experiment_results.csv chứa config/Hit@1/3/5/MRR/average_latency_ms, kèm
experiment_audit.json để đối chiếu retrieval thực tế.

Giữ nguyên top_k của mỗi experiment. Nếu top_k < k thì Hit@k để trống vì chưa
đo đủ; đặc biệt exp_001 top_k=3 không có Hit@5. MRR được hiểu là MRR@top_k.
OUT_OF_SCOPE không nằm trong mẫu số Hit/MRR nhưng nằm trong latency. Latency
chỉ bao quanh retrieve (không gồm reindex); embedding đã được dùng lúc reindex.
Dataset rỗng bị từ chối; không ghi metric nếu retrieval lỗi giữa run. Không tạo
kết quả từ fixture vào thư mục dataset chính thức.

## Kiểm thử PostgreSQL bổ sung

Bộ test mặc định dùng SQLite cô lập có foreign keys, local SentenceTransformer,
Chroma và HTTP mock cho LLM. Không cần key ngoài. Migration phải kiểm tra riêng
trên PostgreSQL bằng alembic upgrade head/alembic check; có thể kiểm tra vòng
upgrade/downgrade trên DB test trống. Không downgrade database có dữ liệu thật.

Xem [validation.md](../docs/validation.md) để chạy business suite và browser test
với PostgreSQL cục bộ; các test này dùng DB/storage riêng và mock LLM rõ ràng.

## Audit, nghiên cứu và triển khai

Lệnh vận hành hiện tại: [RUNBOOK](../docs/RUNBOOK.md). Đã bổ sung env RAG_CHUNK_SIZE, RAG_CHUNK_OVERLAP, RAG_TOP_K, RAG_SCORE_THRESHOLD, RAG_MAX_CONTEXT_CHARACTERS, RAG_MAX_QUESTION_CHARACTERS và LLM_MAX_OUTPUT_TOKENS; xem .env.example. Defaults chỉ là cấu hình vận hành, chưa được chọn bằng corpus thật. API upload/chat truyền cấu hình này vào pipeline, không đổi public RAG interfaces.

[Research guide](data/research/README.md), [evaluation](../docs/EVALUATION.md), [performance](../docs/PERFORMANCE.md), [security](../docs/SECURITY_CHECKLIST.md), [deployment](../docs/DEPLOYMENT.md), [final acceptance](../docs/FINAL_ACCEPTANCE_REPORT.md). plot_experiment_results.py không tạo chart từ CSV rỗng; measure_performance.py dùng index tạm, chỉ gọi LLM với --with-llm. Hai thư mục data/evaluation và data/research/evaluation cùng dùng format reference_answer; truyền đúng dataset cho đợt nghiên cứu, không giả định tự đồng bộ.

## Nghiên cứu RAG trên web

ADMIN mở frontend `/admin/research`, chọn PDF đã upload `READY`, tạo bộ dữ liệu,
nhập CSV tám cột hoặc sửa câu hỏi/nguồn qua editor. Tên PDF, môn học, số trang
và UUID lấy từ dữ liệu ứng dụng; không yêu cầu copy file sang thư mục corpus
CLI. Khi CSV thiếu ID, chỉ tự nối bằng tên gốc khớp chính xác và duy nhất trong
các PDF đã chọn. Nhãn sai được giữ để sửa, nhưng chưa được chạy retrieval.
Validation format/nguồn/trang không thay thế duyệt nội dung nhãn của con người.

`/api/v1/research` chỉ ADMIN, gồm dataset/version, import/export CSV, validation,
job retrieval/generation/OOS, kết quả, điểm và download. Router gọi
`ResearchService`/`ResearchDatasetService`; `ResearchRepository` lưu JSON/CSV
atomic dưới `RESEARCH_STORAGE_PATH`, không thêm/đổi tám bảng nghiệp vụ.
`app/evaluation/web_runner.py` gọi lại `ExperimentRunner`, `evaluate_answers`,
citation/scoring/chart helpers; giữ nguyên các interface RAG/evaluation hiện có.

Mỗi run lưu `runs/<UUID>/run.json`, `questions.csv`, `experiments.json`,
`corpus/<document UUID>/<tên PDF gốc>`, `results/`, `figures/` và `index/`.
Snapshot là bản copy bất biến giữ UUID ứng dụng, tên gốc và SHA256; index từng
run tách khỏi `CHROMA_PERSIST_DIRECTORY`. `UPLOAD_DIRECTORY` tiếp tục lưu PDF
nghiệp vụ. Không dùng `discover_research_documents` để thay UUID của web.

Job được lưu `PENDING` trước khi queue, rồi `RUNNING`, `COMPLETED` hoặc `FAILED`.
Một executor xử lý nối tiếp, một lượt đang hoạt động cho mỗi dataset. File lock
giữ quyền sở hữu storage cho một backend coordinator; dùng một worker cho storage
này. Khi process bị dừng và coordinator mở lại, job còn PENDING/RUNNING chuyển
FAILED với lý do gián đoạn; không tự replay lời gọi trả phí. Giữ thư mục/volume
nghiên cứu và backup trước thao tác vận hành.

Retrieval không gọi LLM. Generation/OOS cần key/model hợp lệ của provider đã chọn
(`LLM_PROVIDER=gemini` dùng `GEMINI_API_KEY`; `openai` dùng `OPENAI_API_KEY`) và
người dùng chọn rõ `source_run_id` retrieval đã hoàn thành cùng dataset revision
cùng `experiment_id` thuộc lượt đó; snapshot lượt nguồn được dùng lại. Thiếu
key hoặc cấu hình lựa chọn thì chưa thể chạy thật, không sinh answer/metric giả.
Khởi động lại backend sau khi cấu hình `.env`; không đưa key vào frontend.

Điểm người chấm là integer 0–2 hoặc null, CSV trống là chưa chấm; trung bình có
mẫu số riêng. Citation tự động chỉ match document ID/page; OOS dùng exact-refusal
rule. Hit@5 với Top K = 3 là chưa đo và không tham gia ranking chính. Chart chỉ
có khi dữ liệu tương ứng đã đo/chấm. Download CSV/JSON summary/PNG qua API
ADMIN allowlist, không public static storage hay export đường dẫn vật lý/audit
fulltext tùy ý. Xem [API](../docs/API.md),
[hướng dẫn sử dụng](../docs/USER_GUIDE.md) và [demo](../docs/FINAL_DEMO_GUIDE.md).

## Research phase — CLI legacy

Từ backend với virtualenv đã kích hoạt và PDF/nhãn do bạn chuẩn bị. Đây là workflow
corpus thư mục: mặc định đọc `data/research/documents` và sinh UUID5 theo relative
path, khác UUID của upload web. CLI không tự đọc danh sách document trong database.
Không dùng default folder discovery để đánh giá CSV đang gắn UUID ứng dụng:

```bash
python scripts/index_research_documents.py
python scripts/validate_evaluation_dataset.py data/research/evaluation/questions.csv --require-non-empty
python scripts/validate_research_citations.py
python scripts/run_experiments.py --research
python scripts/analyze_retrieval_errors.py
python scripts/rank_experiments.py
# Tự đặt SELECTED_EXPERIMENT theo cấu hình bạn chọn sau khi xem bảng, rồi đặt key thật.
python scripts/evaluate_generation.py --experiment-id "${SELECTED_EXPERIMENT:?Hãy đặt ID cấu hình bạn chọn}"
python scripts/evaluate_citations.py
python scripts/evaluate_out_of_scope.py --experiment-id "${SELECTED_EXPERIMENT:?Hãy đặt ID cấu hình bạn chọn}"
# Chấm results/answer_evaluation.csv thủ công trước khi cần biểu đồ correctness.
python scripts/generate_research_charts.py
python scripts/summarize_research_results.py
```

[RESEARCH_GUIDE](../docs/RESEARCH_GUIDE.md) giải thích cả web và CLI, ID ổn định,
directory isolation, output columns, null/unmeasured metrics, human rubric,
latency boundaries và fingerprints. CLI cần corpus thư mục/dataset tương ứng;
web chọn trực tiếp tài liệu READY. Kết quả chất lượng chỉ được công bố từ các
lượt đã đo thật, không suy ra từ unit/integration fixtures.
