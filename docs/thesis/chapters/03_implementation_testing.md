# CHƯƠNG 3. TRIỂN KHAI VÀ KIỂM THỬ HỆ THỐNG

Chương này mô tả cách thiết kế ở Chương 2 được hiện thực thành phần mềm: môi trường phát triển và triển khai, pipeline xử lý tài liệu, dịch vụ truy xuất và sinh câu trả lời, giao diện cho từng vai trò, cùng chiến lược và kết quả kiểm thử. Các số liệu kiểm thử trong chương là bằng chứng về hành vi kỹ thuật của phần mềm, không phải số đo chất lượng học thuật của câu trả lời; phần đó được trình bày riêng ở Chương 4.

## 3.1. Môi trường phát triển, tổ chức mã nguồn và triển khai hệ thống

### 3.1.1. Tổ chức mã nguồn

Mã nguồn nằm trong repository `smart-learning-rag`, gồm ba thư mục chính `backend`, `frontend` và `docs`. Backend dùng Python 3.12 và FastAPI, tổ chức theo lớp: `app/api` khai báo route, `app/services` xử lý nghiệp vụ và transaction, `app/repositories` truy vấn dữ liệu, `app/models` ánh xạ bảng SQL qua SQLAlchemy 2, `app/rag` chứa lõi hỏi đáp, `app/evaluation` chứa công cụ thực nghiệm và `app/operations` chứa sao lưu, phục hồi, giám sát. Schema cơ sở dữ liệu được quản lý bằng Alembic. Cách tổ chức này giúp lần theo một request từ route tới pipeline mà không phải đi qua lớp trừu tượng trung gian.

Frontend dùng React 19, TypeScript và Vite 7, giao diện dựng bằng Tailwind CSS v4 và các thành phần Radix. Thư mục `src/pages` chứa các trang theo vai trò, `src/components` chứa thành phần dùng chung như `AnswerContent`, `SourceList`, `SourceCard`, `src/api` đóng gói lời gọi HTTP có kiểu, `src/contexts` giữ trạng thái xác thực, ngôn ngữ và giao diện. PDF được hiển thị bằng PDF.js ngay trong ứng dụng.

### 3.1.2. Môi trường phát triển và quy trình chất lượng mã

Môi trường phát triển được chuẩn hóa để một máy mới có thể chạy hệ thống bằng ba lệnh. Thư viện Python được khóa chính xác trong `backend/requirements-dev.lock` (135 gói) và cài bằng `uv` vào môi trường ảo riêng; `uv` cũng tự tải đúng Python 3.12. PostgreSQL 18 chạy trong Docker qua `docker-compose.dev.yml` tại cổng `127.0.0.1:55432`, kèm script khởi tạo hai cơ sở dữ liệu kiểm thử tách biệt. Frontend cài theo `package-lock.json` với Node.js 24. Toàn bộ thao tác được gom vào `Makefile` (Bảng 3.1).

*Bảng 3.1. Các lệnh phát triển chính.*

| Lệnh | Tác dụng |
| --- | --- |
| `make setup` | Tạo `.env` với khóa ngẫu nhiên, cài backend/frontend theo lock, bật git hook, khởi động PostgreSQL và chạy migration |
| `make seed` | Tạo tài khoản minh họa cho ba vai trò |
| `make dev` | Chạy đồng thời backend (cổng 8000) và frontend (cổng 5173) |
| `make check` | Ruff, ESLint, Prettier, kiểm tra kiểu TypeScript, kiểm tra hợp đồng dự án, kiểm thử backend và frontend |
| `make test-backend-db` | Kiểm thử nghiệp vụ trên PostgreSQL thật |
| `make test-e2e` | Kiểm thử trình duyệt Playwright với backend kiểm thử cô lập |
| `make thesis`, `make package` | Dựng lại luận văn, slide và gói mã nguồn nộp |

Chất lượng mã được kiểm soát ở ba lớp. Ruff kiểm tra mã Python; ESLint và Prettier kiểm tra mã TypeScript. Git hook `pre-commit` chặn commit tệp `.env` hoặc chuỗi có dạng khóa bí mật và chạy các công cụ trên tệp đã stage. Quy trình CI trên GitHub Actions kiểm tra hash của tệp khóa thư viện, cài đúng phiên bản đã khóa, chạy lint, kiểm tra hợp đồng 63 mục và các bộ kiểm thử.

### 3.1.3. Cấu hình hệ thống

Lớp `Settings` đọc biến môi trường, kiểm tra kiểu và ràng buộc trước khi ứng dụng khởi động; cấu hình sai bị từ chối ngay thay vì gây lỗi muộn. Khóa API và JWT secret chỉ tồn tại phía server, không xuất hiện trong frontend, CSV hay manifest. Tên provider, model, thư mục cache, đường dẫn Chroma và ngân sách sinh được cấu hình tập trung. Không gian lưu thực nghiệm tách khỏi thư mục upload và chỉ mục ứng dụng để thao tác nghiên cứu không ảnh hưởng dữ liệu đang phục vụ người dùng. Bảng 3.2 liệt kê các giá trị cơ sở.

*Bảng 3.2. Cấu hình cơ sở và giới hạn xử lý.*

| Tham số | Giá trị cơ sở hoặc giới hạn đang dùng |
| --- | --- |
| Chunk size / overlap | 500 / 100 ký tự |
| Top K / score threshold | 5 / 0,3 |
| Ứng viên QA | Mặc định 3 lần Top K, tối đa 60 |
| Context QA | Mặc định 20.000 ký tự |
| Tóm tắt | Tối đa 1.000 đoạn, 200.000 ký tự và 30 nguồn toàn phạm vi; một lượt sinh tối đa 40.000 ký tự, dài hơn chia tối đa 20 nhóm rồi tổng hợp |
| Timeout / retries LLM | 45 giây / tối đa 2 lần thử lại |
| Câu hỏi | Tối đa 10.000 ký tự |
| Hạn mức mặc định | 100 lượt hỏi/ngày (tối đa 10 lượt tóm tắt), 50 tài liệu và 200 MiB mỗi tài khoản |

Đây là cấu hình cơ sở của triển khai, chưa phải cấu hình tối ưu được chứng minh. Khi vận hành với Gemini, ứng dụng dùng ngân sách đầu ra 8.192 token và mức suy luận `low`; các giá trị thực tế của mỗi lượt thực nghiệm được ghi vào manifest của lượt đó thay vì suy ra từ giá trị mặc định trong mã. Chính sách tóm tắt hiện hành được ghi là `scoped-summary-and-context-v4`; các snapshot thực nghiệm cũ giữ nguyên giới hạn tại thời điểm chạy.

### 3.1.4. Triển khai bằng Docker Compose

Bản triển khai đầy đủ dùng `docker-compose.yml` với ba dịch vụ: `postgres`, `backend` và `frontend`. Dịch vụ frontend là Nginx phục vụ giao diện đã build và chuyển tiếp `/api/v1` tới backend, công bố tại cổng 8080. Backend tự chạy migration trước khi khởi động và không tự tạo dữ liệu mẫu. Dữ liệu được giữ trong các volume riêng cho PostgreSQL, tệp tải lên, Chroma, cache model, dữ liệu nghiên cứu và tài nguyên OCR. Ba dịch vụ đã được quan sát ở trạng thái healthy trong cấu hình dùng embedding thay thế và không có khóa LLM; cấu hình này kiểm chứng khả năng khởi động và luồng HTTP, chưa kiểm chứng model nghiên cứu hay LLM thật chạy trong container.

Quy trình triển khai liên tục (CD) được tự động hóa bằng workflow `cd.yml`. Sau khi CI trên nhánh `main` đạt, GitHub Actions build hai image backend và frontend, gắn nhãn theo mã commit và đẩy lên GitHub Container Registry. Khi được bật, workflow kết nối SSH tới máy chủ và chạy `scripts/deploy_production.sh`: checkout đúng commit, kéo image, chạy kiểm tra cấu hình production bên trong image mới, khởi động lại dịch vụ và chờ tất cả ở trạng thái khỏe; nếu phiên bản mới không khỏe, script tự quay về phiên bản trước. Cơ chế này đã được diễn tập trên một máy chủ giả lập với registry cục bộ, gồm cả trường hợp image lỗi và tự động quay về; hệ thống chưa được triển khai lên máy chủ công khai.

Sao lưu và phục hồi được cung cấp dưới dạng công cụ dòng lệnh. Bản sao lưu gồm dump PostgreSQL, tệp tải lên, Chroma, dữ liệu nghiên cứu và manifest hash; mọi tiến trình ghi phải dừng trước khi sao lưu. Phục hồi chỉ nhận cơ sở dữ liệu và thư mục đích rỗng, kiểm tra đường dẫn, kích thước và hash trước khi ghi, rồi ánh xạ lại đường dẫn tệp. Công cụ không ghi đè dữ liệu đang chạy và không tự chuyển lưu lượng. Bản sao lưu chứa dữ liệu riêng tư nên được bảo vệ quyền đọc và không đưa vào gói mã nguồn.

## 3.2. Cài đặt pipeline xử lý tài liệu, lập chỉ mục và dịch vụ truy xuất/LLM

### 3.2.1. Đọc tài liệu PDF, Word và OCR

`PDFDocumentLoader.load` dùng PyMuPDF đọc từng trang và giữ số trang PDF bắt đầu từ 1. `TextCleaner` chỉ chuẩn hóa khoảng trắng. `DocumentChunker` chia cửa sổ trong phạm vi một trang và kiểm tra `0 ≤ overlap < chunk_size` để luôn tiến tới cuối văn bản. Đầu vào được kiểm tra trước các bước nặng; tài liệu không có văn bản hợp lệ không được báo là đã lập chỉ mục thành công.

`WordDocumentLoader` dùng lại `DocumentPage`, `DocumentChunk` và `RetrievedChunk` theo hợp đồng. Bộ đọc DOCX giữ Unicode và thứ tự bảng/đoạn, bỏ nội dung đã xóa, không chạy macro và không tải ảnh từ ngoài. DOC nhị phân được chuyển văn bản qua LibreOffice; DOCX không cần công cụ này. `DocumentIndexingService.index_pdf` giữ nguyên interface, còn `index_document` chọn loader theo loại tệp.

OCR là tùy chọn, tắt mặc định (`OCR_ENABLED=false`). Khi bật, `PDFOCRProcessor` chạy sau loader để nhận dạng trang scan hoặc chữ trong ảnh, giữ văn bản sẵn có và số trang PDF. Ảnh raster trong DOCX được OCR trong tiến trình riêng với giới hạn dung lượng, số điểm ảnh, số ảnh và thời gian; môi trường của tiến trình này không chứa khóa ứng dụng. Tài nguyên ngôn ngữ `vie+eng` được chuẩn bị bằng `backend/scripts/setup_ocr.py`. Bật OCR chỉ ảnh hưởng tài liệu tải lên sau đó, không lập chỉ mục lại tài liệu cũ hay corpus thực nghiệm. OCR có thể sai dấu, số, thuật ngữ và thứ tự đọc; nhận dạng chữ không đồng nghĩa hiểu quan hệ trong hình, bảng hoặc sơ đồ.

### 3.2.2. Hàng đợi xử lý nền và phục hồi

`DocumentProcessingWorker` dùng chính các bản ghi `documents` ở trạng thái `UPLOADED` hoặc `PROCESSING` làm hàng đợi bền vững, xử lý tuần tự với session cơ sở dữ liệu riêng và chỉ tải model khi có việc. Migration `67ad48c12ef0` thêm ba cột `processing_stage`, `processing_error`, `processing_attempts` vào bảng sẵn có, giữ nguyên tám bảng và bốn giá trị trạng thái; hệ thống không dùng thêm Celery, Redis hay bảng job. Khi worker bật, `POST /api/v1/documents` trả 201 ngay sau khi lưu tệp và metadata ở giai đoạn `QUEUED`.

Khi khởi động, worker đọc lại các công việc chưa kết thúc, dọn vector và đoạn ghi dở rồi lập chỉ mục lại từ tệp gốc; tài liệu chỉ chuyển `READY` khi đã lưu đầy đủ. Tài liệu `READY` không bị lập chỉ mục lại và tài liệu `FAILED` không tự thử lại. `POST /api/v1/documents/{document_id}/retry` cho phép người tải hoặc ADMIN đưa tài liệu `FAILED` trở lại hàng đợi. Khóa `flock` trên thư mục lưu trữ phối hợp xử lý, thử lại và xóa để hai thao tác không cùng sửa một tài liệu. Khi tắt, worker ngừng nhận việc mới và chờ trong giới hạn cấu hình. Cơ chế này phục vụ một tiến trình điều phối dùng chung cơ sở dữ liệu, thư mục upload và Chroma; khóa trên hệ thống tệp không phải cơ chế điều phối nhiều máy.

Pipeline báo giai đoạn thực sự đang chạy (đọc tệp, OCR, chuẩn hóa, chia đoạn, embedding, lưu vector) thay vì phần trăm ước lượng. Giao diện thư viện theo dõi các tài liệu đang xử lý ngay cả khi người dùng đổi bộ lọc, giới hạn bốn request đồng thời, bỏ phản hồi cũ và dừng polling khi tài liệu kết thúc, tab bị ẩn hoặc người dùng rời trang.

### 3.2.3. Embedding, kho vector và truy xuất lai

`SentenceTransformerEmbeddingProvider` tải model khi cần, dùng lại trên cùng instance và lưu đệm LRU 128 truy vấn gần nhất (trả bản sao để tránh sửa ngoài ý muốn). `ChromaVectorStore` kiểm tra độ dài danh sách đoạn và vector, vector hữu hạn, khác không và cùng số chiều, rồi lưu văn bản cùng metadata vào collection cố định `document_chunks`. Truy xuất nhận `document_ids=None` để tìm toàn kho, còn danh sách rỗng nghĩa là không có tài liệu nào được phép; phân biệt này ngăn phạm vi rỗng bị hiểu nhầm thành tìm tất cả.

Truy xuất lai được bật bằng `RAG_HYBRID_ENABLED`. BM25 cục bộ ($k_1=1{,}5$, $b=0{,}75$) chạy trên các đoạn trong phạm vi được phép, giới hạn 5.000 đoạn; tập văn bản cho BM25 được lưu đệm theo dấu thời gian thư mục Chroma. Hai danh sách được hợp nhất bằng $\sum_r 1/(60+\operatorname{rank}_r)$. `RetrievedChunk.rank` phản ánh thứ tự hợp nhất, còn `score` vẫn là cosine thật kể cả với ứng viên chỉ đến từ nhánh từ vựng. Khi bật `RAG_HEADING_CONTEXT_ENABLED`, hàm `enrich_pages_with_headings` gắn tiền tố đề mục chương/mục vào đoạn lúc lập chỉ mục. Khi bật `RAG_RERANKER_ENABLED`, `HybridAcademicReranker` chấm lại ứng viên theo sáu đặc trưng đã nêu ở mục 1.3.1 trước khi chọn ngữ cảnh.

Với câu hỏi cụ thể, `select_qa_context` lấy số ứng viên gấp ba Top K, giảm đoạn chỉ có tiêu đề, loại trùng, ưu tiên các trang khác nhau và đảm bảo độ phủ đa tài liệu khi hội thoại môn học truy vấn đồng thời trên nhiều giáo trình. Các hằng số trong bước này là quyết định cài đặt, chưa phải trọng số được học. Bộ đo truy xuất thuần gọi trực tiếp `Retriever` để không trộn kết quả đo với bước chọn ngữ cảnh.

### 3.2.4. Sinh câu trả lời và kiểm chứng nguồn

`RAGService` giữ nguyên interface `ask` và chuyển yêu cầu tóm tắt tổng quan sang `DocumentSummaryService`. `RAGPromptBuilder` đóng gói câu hỏi và bằng chứng dưới dạng JSON giữ Unicode, tách chỉ dẫn hệ thống khỏi văn bản tài liệu được coi là dữ liệu không tin cậy. `GeminiLLMProvider` gọi API qua HTTP phía backend, dùng chung một `httpx.Client` để tái sử dụng kết nối; adapter OpenAI giữ cùng interface. Provider giới hạn thời gian chờ, chỉ thử lại lỗi tạm thời và không trả nguyên nội dung lỗi nhạy cảm cho client. Phản hồi bị chặn, rỗng hoặc dừng do hết token bị coi là lỗi; lượt hội thoại khi đó được rollback thay vì lưu câu trả lời dở dang.

`resolve_answer_sources` phân tích Markdown theo CommonMark, lấy các liên kết `source:chunk_id` và đối chiếu với ngữ cảnh thật đã gửi cho mô hình; liên kết trong code hoặc ảnh không được tính là trích dẫn. Frontend dùng cùng quy tắc để một văn bản Markdown không bị hiểu thành hai tập nguồn khác nhau. Metadata nguồn luôn lấy từ backend; tên tài liệu hay số trang do mô hình viết không được dùng để quyết định trang PDF. Trường `evidence_status` cho biết mức ràng buộc: `CITED` khi mọi nguồn trả về đều được dẫn hợp lệ, `RETRIEVED_ONLY` khi có nguồn nhưng chưa đạt điều kiện đó, `NO_SOURCES` khi không có nguồn. Khi bật `RAG_REQUIRE_CITATIONS`, câu trả lời có nội dung nhưng thiếu trích dẫn hợp lệ được yêu cầu sửa định dạng trong tối đa `RAG_CITATION_REPAIR_ATTEMPTS` lượt. Hàm `is_insufficient_context_refusal` nhận diện các biến thể câu từ chối tiếng Việt và tiếng Anh để không kích hoạt nhầm lượt sửa khi tài liệu thực sự thiếu thông tin.

Với câu hỏi tiếp nối, sau khi kiểm tra quyền sở hữu, `ChatService` bổ sung tối đa ba câu hỏi USER gần nhất trong cùng hội thoại (giới hạn 2.000 ký tự) khi câu hỏi chứa đại từ hoặc lược chủ đề. Bước này theo quy tắc xác định, không gọi LLM viết lại và không dùng câu trả lời trước làm bằng chứng; câu hỏi gốc vẫn được lưu nguyên.

Streaming dùng delta native của Gemini qua capability bổ sung, giữ nguyên `LLMProvider.generate`. Client gửi `Accept: text/event-stream` tới cùng endpoint `POST /api/v1/conversations/{conversation_id}/messages`; provider không hỗ trợ hoặc cấu hình tắt streaming thì trả JSON. Giao diện chỉ hiển thị văn bản tạm trong lúc nhận; sau khi kiểm tra nguồn và quyền, server lưu cặp tin nhắn cùng nguồn rồi gửi kết quả hoàn chỉnh. Lỗi hoặc hủy trước commit được rollback. Khi mất kết nối, frontend đối chiếu lại lịch sử đã lưu thay vì tự gửi lại request.

### 3.2.5. Tóm tắt tài liệu dài và tạo đề ôn tập

`DocumentSummaryService` dùng một lượt sinh cho ngữ cảnh tối đa 40.000 ký tự. Tài liệu dài hơn được chia nhóm theo trang (mặc định 12.000 ký tự mỗi nhóm), sinh từng nhóm rồi tổng hợp, trong trần 200.000 ký tự, 1.000 đoạn, 20 nhóm và 30 nguồn. Phần vượt ngân sách được báo rõ, không bị cắt âm thầm. Nội dung trung gian và lần sửa trích dẫn được giữ nội bộ khi streaming; chỉ kết quả cuối đã qua kiểm tra mới được lưu.

`app/rag/quiz_generator.py` và `StudyQuizService` hiện thực `POST /api/v1/conversations/{conversation_id}/quiz`. Dịch vụ chọn các đoạn giàu thông tin trong phạm vi hội thoại, yêu cầu mô hình trả JSON gồm câu hỏi, bốn phương án, chỉ số đáp án, lời giải thích và `source_chunk_id`, rồi kiểm tra cấu trúc (đúng bốn phương án khác nhau, chỉ số đáp án từ 0 đến 3) và đối chiếu từng `source_chunk_id` với ngữ cảnh đã cấp. Nếu có câu sai cấu trúc hoặc trỏ tới nguồn không thuộc ngữ cảnh, toàn bộ phản hồi bị từ chối và mô hình được yêu cầu sửa tối đa một lần; nếu vẫn sai, yêu cầu trả lỗi thay vì hiển thị đề chưa kiểm chứng.

## 3.3. Xây dựng giao diện học tập, quản trị và không gian thực nghiệm

### 3.3.1. Tổ chức giao diện theo vai trò

Frontend có `AuthContext`, route bảo vệ và guard theo vai trò. Sinh viên dùng không gian học tập gồm thư viện, môn học, hội thoại, chat, góc ôn tập và sổ tay trích dẫn; giảng viên có thêm trang tổng quan “Môn tôi phụ trách” và trang “Lớp của tôi”; quản trị viên dùng trang quản lý tài khoản, danh mục, tài liệu, nhật ký thao tác, vận hành và nghiên cứu. Giao diện hỗ trợ chế độ sáng/tối, chuyển ngôn ngữ giao diện và ngôn ngữ trả lời Việt–Anh từ thanh công cụ, trung tâm trợ giúp và bố cục co giãn cho màn hình 1.440 px và 390 px. Trang đăng nhập phát hiện truy cập qua `127.0.0.1` và hướng dẫn chuyển sang `localhost` để tránh lỗi origin khi đăng nhập Google. Bộ chuyển nhanh ba tài khoản minh họa chỉ xuất hiện khi `APP_ENV=development`. Mã frontend được tách gói theo trang để giảm dung lượng tải ban đầu. Giao diện tuân theo một bộ quy tắc thiết kế ghi trong `frontend/DESIGN.md`: một màu nhấn duy nhất, một họ màu xám, thang bo góc cố định và các token thời lượng chuyển động. Từ 1.024 px trở xuống, thanh bên mặc định thu gọn thành dải biểu tượng để nội dung bắt đầu ngay đầu màn hình. Chuyển động chỉ dùng khi có mục đích (phản hồi thao tác, liên tục không gian, đổi trạng thái), kéo dài dưới 300 ms với hầu hết thao tác và tự tắt khi hệ điều hành bật chế độ giảm chuyển động.

![Hình 3.1. Giao diện câu trả lời có trích dẫn từ một lượt nghiệm thu với Gemini; đây là minh họa giao diện, không phải số liệu đánh giá](docs/report_assets/answer_quality_real_1440.png)

### 3.3.2. Không gian học tập và đối chiếu nguồn

Thư viện tài liệu và lịch sử hội thoại có tìm kiếm, bộ lọc và phân trang phía server qua tham số `q`, `offset`, `limit` và header `X-Total-Count`; điều kiện quyền được áp dụng cho cả dữ liệu và tổng số. Giao diện hủy request cũ khi người dùng đổi bộ lọc. Người dùng có thể tải tối đa 20 tệp một lần kèm thanh tiến trình xử lý sáu bước trực quan (`LOADING` → `OCR` → `CLEANING` → `CHUNKING` → `EMBEDDING` → `STORING`), thao tác chọn hàng loạt để thử lại hoặc xóa, và chỉnh sửa trực tiếp môn học hoặc phạm vi chia sẻ mà không cần tải lại tệp. Trong hội thoại môn học, người học có thể hỏi chung toàn bộ tài liệu của môn hoặc dùng bộ chọn nguồn `ChatSourcePicker` để bật/tắt từng bộ tài liệu ngay trên thanh tiêu đề phòng chat. Hội thoại có thể đổi tên, xuất Markdown/JSON và sao chép câu trả lời kèm nguồn, không kèm đường dẫn lưu trữ nội bộ.

Trong lúc chờ câu trả lời, `ReplyProgress` hiển thị bốn bước Tìm nguồn → Viết câu trả lời → Kiểm chứng trích dẫn → Lưu hội thoại; mỗi bước chỉ chuyển trạng thái khi backend thực sự gửi sự kiện giai đoạn tương ứng qua luồng stream, nên giao diện không mô phỏng tiến độ chưa xảy ra. `AnswerContent`, `SourceList` và `SourceCard` trình bày câu trả lời Markdown cùng nguồn. Khi người dùng rê chuột hoặc chuyển focus tới một chip trích dẫn, thẻ nguồn có cùng `chunk_id` được làm nổi bật và ngược lại, giúp thấy ngay câu nào dựa trên đoạn nào; điểm tương đồng vẫn hiển thị nguyên giá trị số để bảo đảm tính minh bạch. Khi chọn một nguồn, `ChatEvidenceWorkspace` mở khung đối chiếu song song với thanh chia kéo được (32–62% chiều rộng) và dải chuyển nhanh giữa các nguồn. PDF được tải qua API có xác thực, hiển thị bằng PDF.js ở đúng trang, mặc định vừa trang và hỗ trợ chuyển trang, thu phóng, tìm kiếm. Đoạn trích chỉ được tô sáng khi văn bản khớp thực với lớp chữ PDF sau chuẩn hóa Unicode và khoảng trắng; không tự tô khi không khớp hoặc khớp nhiều vị trí. Nguồn Word mở phần văn bản đã lập chỉ mục theo đoạn và cho tải tệp gốc; Word không được chuyển sang PDF.js.

`StudyQuizStudio` cung cấp hai chế độ ôn tập trên cùng bộ câu hỏi đã kiểm chứng nguồn: trắc nghiệm chấm điểm ngay và thẻ ghi nhớ lật. Dưới mỗi câu trả lời đã lưu, người học có thể đánh dấu hữu ích hoặc chưa hữu ích, kèm lý do và ghi chú tối đa 1.000 ký tự; phản hồi được lưu qua `PUT`/`DELETE` có kiểm tra quyền và tải lại cùng lịch sử.

### 3.3.3. Tài khoản, quản trị và phân quyền lớp học phần

Các route `/auth/account`, `PATCH /auth/me` và `/auth/change-password` cho phép đọc thông tin, đổi họ tên và đổi mật khẩu. Migration `c4f8a1d92e70` thêm `token_version` vào `users` để vô hiệu JWT cũ sau khi đổi mật khẩu. Đăng nhập Google xác minh ID token ở backend và yêu cầu chứng minh quyền sở hữu trước khi liên kết với email đã tồn tại. Luồng quên mật khẩu dùng token lưu dạng hash, có thời hạn, dùng một lần và không tiết lộ email có tồn tại hay không. Gửi thư phụ thuộc cấu hình SMTP; khi chưa cấu hình, giao diện báo chưa khả dụng thay vì báo đã gửi.

`SubjectMembershipService` cùng các endpoint `GET /api/v1/subjects/memberships`, `POST|DELETE /api/v1/subjects/{subject_id}/enroll` và `PUT /api/v1/subjects/{subject_id}/policy` cho phép quản trị viên phân công giảng viên, bật kiểm soát lớp học phần và quản lý danh sách sinh viên. `SubjectsPage` có bộ lọc môn đã đăng ký hoặc phụ trách và thao tác đăng ký một chạm; `SubjectManagementPage` có hộp thoại `SubjectPolicyDialog` cho quản trị viên.

Phía API, Pydantic kiểm tra dữ liệu vào, còn quyền sở hữu và phạm vi được service xác nhận trước khi gọi pipeline. Chat lưu cặp tin nhắn người dùng, trợ lý và nguồn trong một transaction. Lỗi nội bộ trả thông báo an toàn; frontend chuyển các mã lỗi đã biết thành thông báo tiếng Việt mà không lộ stack hay cấu hình.

### 3.3.4. Không gian thực nghiệm và vận hành

Trang nghiên cứu cho quản trị viên chọn tài liệu `READY`, nhập bộ câu hỏi tám cột và sửa lỗi theo từng dòng. Bộ kiểm tra xác nhận cấu trúc, loại câu, UUID, tên và số trang nhưng không chứng nhận `reference_answer` đúng ngữ nghĩa. Mỗi lần sửa tạo một revision mới. Khi tạo lượt chạy, server chụp tài liệu, câu hỏi, hash và cấu hình, rồi dùng chỉ mục riêng; client không thể truyền đường dẫn tùy ý hay API key. Lượt sinh câu trả lời và lượt đo từ chối chỉ chạy từ một lượt truy xuất đã hoàn tất, cùng revision và cấu hình. Câu trả lời tham chiếu không bao giờ được đưa vào prompt.

`ResearchReviewService` phục vụ việc duyệt nhãn trên web tại `/api/v1/research/datasets/{dataset_id}/review`, chỉ dành cho ADMIN. Mỗi quyết định `ACCEPTED` hoặc `NEEDS_REVISION` được gắn danh tính và thời điểm do server ghi; revision, SHA-256 của CSV và dấu vân tay PDF phải khớp trạng thái hiện tại, nếu không trả 409. Bộ dữ liệu chỉ đạt `APPROVED` khi mọi câu được xác nhận. Công cụ đối chứng truy xuất xuất kết quả theo cặp cùng manifest; panel web kiểm tra và tính lại chỉ số từ gói kết quả nhập nhưng luôn gắn nhãn `IMPORTED_UNVERIFIED`, vì hash nội bộ chỉ phát hiện sai lệch dữ liệu chứ không xác nhận lượt chạy đã thực sự diễn ra.

`UsageService` đếm hạn mức trong một ledger tệp riêng, dùng khóa tệp và ghi nguyên tử, không thêm bảng nghiệp vụ. Lượt hỏi đã được chấp nhận vẫn tính vào hạn mức kể cả khi sinh lỗi; request không đủ quyền thì không. Vượt hạn mức trả HTTP 429 kèm `Retry-After`. `GET /api/v1/auth/usage` trả hạn mức của tài khoản hiện tại; `GET /api/v1/operations/metrics` chỉ dành cho ADMIN. Middleware ghi số request đang chạy, hoàn tất, gián đoạn và độ trễ theo route template, gắn `X-Request-ID` cho mọi phản hồi và không lưu nội dung người học hay thông tin xác thực. Các cơ chế này phục vụ mô hình một backend dùng chung lưu trữ, chưa giải quyết hạn mức phân tán hay ngân sách chi phí toàn hệ thống.

### 3.3.5. Không gian riêng theo vai trò

Migration `1c7e4b92d5a0` tạo năm bảng `study_sets`, `study_attempts`, `saved_citations`, `pinned_questions`, `audit_events`; migration `7d2e9a41c3b8` thêm `class_groups`, `class_group_members` và các cột cho bộ có giờ, hạn, đáp án từng câu (mục 2.4.7), cả hai không đổi bảng lõi. Các service tương ứng là `StudySetService`, `ClassGroupService`, `NotebookService`, `PinnedQuestionService`, `InsightsService` và `AuditLog`; router `learning.py` được đăng ký trước router môn học để đường dẫn `/subjects/teaching` không bị hiểu nhầm thành một `subject_id`.

Trang tổng quan của giảng viên (`LecturerHome`) sắp theo nhịp làm việc: bốn số liệu giảng dạy, khung “Cần chú ý” do hàm thuần `attentionTasks` xếp theo mức gấp (tài liệu xử lý lỗi, bộ đến hạn trong ba ngày, bản nháp, bộ vừa hết hạn, môn chưa có bộ ôn tập hoặc tài liệu sẵn sàng), mỗi việc có liên kết tới đúng nơi xử lý; tiếp theo là danh sách bộ ôn tập với trạng thái, hạn và số học viên đã làm (`taker_count`, đếm bằng một truy vấn gộp và chỉ trả cho người quản lý môn), cùng cột môn phụ trách và hỏi đáp gần đây. Trang còn gộp thống kê của mọi môn phụ trách (hàm `mergeInsights` cộng số liệu từ `GET /api/v1/subjects/{id}/insights` trong 14 ngày) thành biểu đồ câu hỏi theo ngày kèm tỉ lệ câu trả lời có nguồn và hữu ích, dải “7 ngày tới” do hàm `weekAhead` đánh dấu ngày có hạn nộp, và khung từ khóa cùng trang được trích nhiều nhất. Trang tổng quan của sinh viên (`StudentHome`) được trình bày như một trang vở thay vì bảng điều khiển: tên mục đặt ở cột lề có đường kẻ, mục “Hôm nay” là danh sách đánh dấu do hàm thuần `studentTasks` xếp theo thứ tự bộ quá hạn, bộ đến hạn trong ba ngày, lượt ôn cách quãng đến hạn và bộ mới (các bộ đã làm trong ngày được tích xanh kèm nhãn điểm); số liệu học tập viết thành một dòng, kèm hàng ô đánh dấu số bộ đã làm và ba lượt luyện gần nhất; danh sách bộ được giao hiện điểm cao nhất của chính người học (`my_best_percent`, cùng `my_attempt_count` lấy bằng một truy vấn gộp trong `GET /api/v1/study-sets`); tiếp theo là hội thoại gần đây và môn học; dải bảy ngày tới và sổ tay trích dẫn được ghim thành hai tờ giấy ở cột bên khi màn đủ rộng (truy vấn `@container`), màn hẹp đưa xuống cuối trang. Trang tổng quan của giảng viên và quản trị viên giữ bố cục hai cột có khung; trang của quản trị viên dùng lại bố cục của giảng viên với khung “Cần chú ý” (tài khoản bị khóa, môn ít được đánh giá hữu ích, môn chưa có tài liệu, tài liệu đang chờ), biểu đồ hỏi đáp gộp mọi môn, bảng mức sử dụng và các thao tác gần đây lấy từ nhật ký; trang Người dùng lọc theo vai trò và trạng thái ngay ở máy chủ để phân trang và tổng số vẫn đúng. Trang “Lớp của tôi” (`ClassesPage`) gồm bốn ô số liệu, biểu đồ cột câu hỏi theo ngày (một chuỗi, một màu, có tooltip theo cột và bảng số liệu thay thế cho trình đọc màn hình), danh sách trang được trích nhiều nhất, từ khóa, câu trả lời bị đánh giá chưa hữu ích và câu hỏi gần đây; khi chưa đủ ba người học, hai danh sách câu hỏi được thay bằng thông báo về ngưỡng ẩn danh. Cùng trang có trình soạn câu hỏi ghim (tối đa tám câu, đổi thứ tự được) và danh sách bộ ôn tập với thao tác xem trước, sửa, phát hành, thu hồi và xóa. Nút “Soạn bộ ôn tập” mở `StudySetEditorPage`: khung bên phải sinh câu hỏi bằng `POST /api/v1/study-sets/draft` từ tài liệu chia sẻ của môn, có thể giới hạn theo tài liệu, chủ đề và khoảng trang; mỗi lần sinh 5–30 câu, chia thành các lượt gọi mô hình tối đa mười câu; lượt sau ưu tiên đoạn tài liệu chưa được trích và nhận danh sách câu đã có để không hỏi lại, câu trích sai nguồn bị loại riêng lẻ. Giảng viên chọn mức độ câu hỏi (trộn các mức, ghi nhớ, hiểu hoặc vận dụng); khi chọn một mức, mọi câu được gắn đúng mức đó. Hàm `is_front_matter` bỏ các đoạn bìa, mục lục, mục tiêu học tập, giới thiệu chương và thông tin liên hệ giảng viên trước khi chọn đoạn, và prompt cấm hỏi về tác giả, giảng viên hay nhà trường. Câu mới gần trùng nghĩa với câu đã có (cosine embedding từ 0,95, hoặc từ 0,85 khi cùng tập từ viết tắt và con số) bị loại. Câu sinh ra được nối vào danh sách (tối đa 100 câu mỗi bộ) để giảng viên đọc lại, sửa câu hỏi, bốn phương án, đáp án đúng, giải thích và trang nguồn, đổi thứ tự, xóa hoặc tự viết câu mới. Đổi trang nguồn sẽ bỏ đoạn trích cũ để không giữ trích dẫn sai. Phần thông tin bộ cho chọn nhóm lớp nhận bộ (hoặc cả môn), giờ mở tự động (`opens_at`), thời gian làm bài 1–180 phút, số lượt làm tối đa (`attempt_limit`), tùy chọn đảo ngẫu nhiên thứ tự câu hỏi và bốn phương án A–D theo từng sinh viên (`shuffle_questions`, migration `a2f8c4e19d53`) và hạn hoàn thành. Bộ được lưu nháp hoặc phát hành; khi sửa câu hỏi của bộ đã có bài nộp, hệ thống tách bản nháp mới và lưu bản chụp phiên bản cũ để không làm sai lệch kết quả đã chấm. Bên cạnh trình soạn, giảng viên có trang “Quản lý bộ ôn tập” (`StudySetLibraryPage`) để lọc theo năm trạng thái, giao bản sao hàng loạt cho nhiều nhóm lớp, khôi phục phiên bản trước hoặc khôi phục từ thùng rác, cùng trang “Ngân hàng câu hỏi” (`QuestionBankPage`) hỗ trợ kho câu hỏi riêng theo môn, nhập hàng loạt từ tệp Excel (`.xlsx`), nhờ AI viết lại từng câu lẻ và mở xem trang PDF/Word nguồn ngay tại chỗ. Mỗi bộ trong danh sách có thêm nút “Kết quả” mở `StudySetResultsPage` (thẻ số liệu, mỗi câu có thanh tỉ lệ đúng và số lần chọn từng phương án, sắp câu khó trước, lọc theo nhóm, xuất bảng thống kê Excel `.xlsx` không công thức) và nút “Xuất”: tệp Word do `study_set_export.build_docx` dựng trực tiếp bằng WordprocessingML (đề hoặc có đáp án, giải thích, nguồn và bảng đáp án), hoặc trang in A4 để lưu PDF. Khung “Nhóm lớp của môn” (`ClassGroupsPanel`) tạo, đổi tên, xóa nhóm và chọn học viên trong hộp thoại có tìm kiếm. Ở phía sinh viên, thanh công cụ có thêm chuông thông báo bài tập mới (`AssignmentBell`) dựa trên danh sách bộ đã đến giờ mở mà chưa làm. Trong `StudyQuizStudio`, giảng viên và quản trị viên vẫn có nút “Lưu thành bộ ôn tập”; môn của hội thoại được chọn sẵn. Khi giảng viên tải tài liệu lên, mức chia sẻ mặc định là theo môn, môn đang lọc được chọn sẵn và các môn phụ trách được xếp đầu danh sách.

Sinh viên có “Góc ôn tập” (`StudyPage`) để luyện bộ ôn tập đã phát hành theo chế độ trắc nghiệm hoặc thẻ nhớ; kết quả mỗi lượt kèm đáp án từng câu được gửi về `POST /api/v1/study-attempts`. Bộ có thời gian chạy ở chế độ bài kiểm tra: đồng hồ đếm ngược dính ở đầu trang, đáp án chỉ hiện sau khi nộp, hết giờ thì tự nộp và câu bỏ trống tính sai. Các câu làm sai vào lịch ôn lại ngắt quãng; khung tiến độ báo số câu đến hạn hôm nay, số câu sẽ ôn vào các ngày tới và số câu đã nhớ chắc, còn nút “Ôn lại ngay” mở đúng các câu đến hạn và ghi lượt với `mode=review`. Đề sinh trong hội thoại cũng được ghi tiến độ, bên cạnh lịch sử cục bộ sẵn có. Mỗi thẻ nguồn trong hội thoại có nút dấu trang lưu vào “Sổ tay trích dẫn” (`NotebookPage`), nơi người học tìm kiếm, ghi chú, mở lại hội thoại gốc và xuất toàn bộ đoạn trích theo từng giáo trình thành đề cương ôn tập Markdown (`.md`) hoặc bản in A4/PDF. Khi mở hội thoại mới của một môn, câu hỏi ghim của giảng viên thay cho các gợi ý chung.

Trang tổng quan của quản trị viên hiện cảnh báo tài liệu xử lý lỗi kèm lý do và nút xử lý lại tuần tự, cùng bảng mức sử dụng theo môn (câu hỏi, tỷ lệ câu trả lời có nguồn, tỷ lệ hữu ích, tài liệu lỗi, bộ ôn tập). Trang “Nhật ký thao tác” (`AuditPage`) lọc theo nhóm thao tác (gồm bộ ôn tập và nhóm lớp), tìm theo nội dung hoặc người thực hiện và phân trang bằng `X-Total-Count`.

## 3.4. Kiểm thử chức năng, phân quyền và tính đúng đắn của trích dẫn nguồn

### 3.4.1. Chiến lược kiểm thử

Kiểm thử được tổ chức theo bốn mức. Kiểm thử đơn vị và tích hợp backend (pytest) dùng dependency thay thế có kiểm soát cho embedding và LLM, nên chạy không cần mạng và không gọi Gemini thật; các ca dùng model thật hoặc OCR thật tự bỏ qua khi máy thiếu tài nguyên tương ứng. Nhóm kiểm thử nghiệp vụ chạy thêm trên PostgreSQL thật, mỗi ca dùng một schema tạm riêng trong cơ sở dữ liệu `*_test`. Kiểm thử frontend (Vitest, Testing Library) kiểm tra thành phần và trang. Kiểm thử đầu–cuối (Playwright, Chromium) chạy giao diện thật ở hai kích thước màn hình với hai nguồn dữ liệu: fixture HTTP có kiểm soát và một backend kiểm thử thật (`tests/browser_server.py`) trên cơ sở dữ liệu riêng với LLM giả lập có gắn nhãn. Ngoài ra, `audit_project_contract.py` kiểm tra 70 mục của hợp đồng kiến trúc: tên lớp, chữ ký phương thức, đúng tập bảng SQL (tám bảng lõi và bảy bảng học tập), tiền tố API và collection vector.

### 3.4.2. Kết quả kiểm thử

Bảng 3.3 tổng hợp lượt kiểm thử đầy đủ trên phiên bản nộp, chạy ngày 18/12/2026 bằng các lệnh ở Bảng 3.1.

*Bảng 3.3. Kết quả kiểm thử phần mềm trên phiên bản nộp.*

| Nhóm | Phạm vi | Kết quả |
| --- | --- | --- |
| Lõi RAG (`tests/rag`) | Loader, chunker, embedding, vector store, truy xuất lai, reranker, prompt, trích dẫn, tóm tắt, ôn tập | 641 ca |
| Nghiệp vụ (`tests/business`) | Xác thực, phân quyền, tài liệu, hội thoại, lớp học phần, hạn mức, bộ ôn tập, nhóm lớp, bài có giờ, kết quả từng câu, lịch ôn lại, sổ tay, thống kê lớp, nhật ký | 673 ca, đạt cả trên SQLite và PostgreSQL 18 |
| Đánh giá (`tests/evaluation`) | Bộ đo truy xuất/sinh/OOS, snapshot, xuất luận văn và gói nộp | 454 ca |
| Vận hành (`tests/operations`) | Sao lưu, phục hồi, Docker Compose, giám sát | 156 ca |
| Toàn bộ backend | Gồm thêm cấu hình, schema và hợp đồng | 2.010 đạt, 1 bỏ qua (diễn tập sao lưu Docker tùy chọn) |
| Frontend (Vitest) | 96 tệp kiểm thử thành phần và trang | 595 đạt |
| Đầu–cuối (Playwright) | 37 tệp kịch bản, gồm hai luồng với backend thật | 214 đạt, 2 bỏ qua |
| Chất lượng mã | Ruff, ESLint, Prettier, TypeScript, hợp đồng 70 mục | Không lỗi; 70/70 mục đúng |

### 3.4.3. Kiểm thử phân quyền

Các ca kiểm thử phân quyền tạo dữ liệu cho nhiều tài khoản rồi kiểm tra từng đường truy cập: tài liệu `PRIVATE` không xuất hiện trong danh sách, kết quả truy xuất hay tổng số `X-Total-Count` của người khác; hội thoại chỉ chủ sở hữu đọc, gửi câu hỏi hoặc xóa; sinh viên chưa đăng ký lớp bị từ chối khi đọc, hỏi đáp hoặc tạo đề ôn tập trên học liệu của môn kiểm soát lớp; giảng viên chưa được phân công không tải được học liệu `SUBJECT` vào môn đó. Các tính năng theo vai trò có ca riêng: sinh viên không tạo hoặc sửa được bộ ôn tập và không thấy bản nháp; sinh viên ngoài nhóm không thấy bộ giao cho nhóm; chỉ người quản lý môn đọc được kết quả từng câu, xuất Word và quản lý nhóm, và chỉ thêm được sinh viên được học môn vào nhóm; điểm do trình duyệt gửi bị server chấm lại từ đáp án; bộ ôn tập trích tài liệu `PRIVATE` bị từ chối; người khác không lưu được nguồn trong hội thoại không thuộc mình; thống kê lớp không tính câu hỏi của giảng viên và không trả nội dung câu hỏi khi dưới ba người học; môn kiểm soát lớp ẩn câu hỏi ghim với người ngoài lớp; mức sử dụng và nhật ký chỉ dành cho quản trị viên, và tài liệu riêng tư không được ghi vào nhật ký. Quyền được kiểm tra lại sau khi bị thu hồi, ví dụ một nguồn trong lịch sử không mở được nữa khi người dùng mất quyền đọc tài liệu. Kịch bản đầu–cuối với backend thật đi qua ba vai trò: quản trị viên tạo danh mục và nâng quyền, giảng viên tải tài liệu môn học, sinh viên hỏi đáp theo môn và thấy nguồn được lưu.

### 3.4.4. Kiểm thử tính đúng đắn của trích dẫn nguồn

Bộ kiểm thử trích dẫn đưa vào các câu trả lời có liên kết hợp lệ, liên kết có tiêu đề, reference link, autolink, liên kết nằm trong code hoặc ảnh, chunk ID không thuộc ngữ cảnh và chunk ID thuộc tài liệu ngoài phạm vi. Chỉ liên kết hợp lệ trỏ tới ngữ cảnh thật mới trở thành nguồn; nguồn bịa hoặc ngoài phạm vi làm lượt trả lời bị từ chối trước khi lưu. Các ca khác kiểm tra câu từ chối chuẩn đi kèm danh sách nguồn rỗng, tóm tắt phải có nguồn cho từng tài liệu, đề ôn tập có `source_chunk_id` không hợp lệ bị từ chối, và thứ tự nguồn ổn định sau khi tải lại lịch sử. Ở mức giao diện, Playwright kiểm tra việc mở PDF đúng trang từ thẻ nguồn, tô sáng đoạn khớp và trạng thái nguồn đã bị xóa.

### 3.4.5. Kiểm chứng vận hành

Quy trình sao lưu và phục hồi đã được thực hiện với PostgreSQL thật vào cơ sở dữ liệu và thư mục cô lập: số dòng của tám bảng khớp, hai PDF giữ nguyên hash, hai đường dẫn được ánh xạ lại, 97 hash tệp được đối chiếu trước khi mở Chroma khôi phục, sau đó collection 115 đoạn với vector 384 chiều truy vấn được bình thường. Một kiểm thử khởi động lại Docker chuẩn bị sẵn tài liệu `PROCESSING` có đoạn SQL và vector ghi dở; sau khởi động, worker dọn dữ liệu dở, chuyển tài liệu sang `READY`, tăng số lần xử lý từ 1 lên 2 và giữ tập chunk ID khớp giữa SQL và Chroma. Kiểm thử HTTP qua Nginx xác nhận luồng tải lên nền, thử lại, tải xuống và xóa; 50 request đọc metadata có điều tiết (khoảng 6,7 request/giây) đều trả 200. Đây không phải phép đo tải cực đại.

### 3.4.6. Giới hạn của bằng chứng kiểm thử

Các con số trên đo hành vi kỹ thuật trên dữ liệu cô lập và dependency thay thế, không tương đương số câu hỏi học thuật được trả lời đúng. Bộ kiểm thử không gọi LLM thật, nên không đánh giá nội dung câu trả lời do mô hình sinh. Kiểm tra chunk ID chỉ bảo đảm nguồn tồn tại trong ngữ cảnh đã gửi; việc nguồn có thực sự hỗ trợ từng khẳng định vẫn cần người đọc đối chiếu. Hệ thống chưa được kiểm chứng gửi thư SMTP thật, triển khai công khai hay tải người dùng thực. Chất lượng câu trả lời được đánh giá bằng thực nghiệm riêng ở Chương 4.
