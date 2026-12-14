# RAG pipeline

Cập nhật đối chiếu source: **2026-11-04**. Giữ các giải thích và liên kết nghiệm thu lịch sử bên dưới; các số đo có ngày cũ không phải kết quả nâng cấp mới. [DOCUMENT_PROCESSING](DOCUMENT_PROCESSING.md) mô tả Word original/structure; [HYBRID_SEARCH_EXPERIMENT](HYBRID_SEARCH_EXPERIMENT.md) tách comparison V2 khỏi Chroma production; [AI_EVALUATION](EVALUATION.md) mô tả semantic review độc lập.

```mermaid
sequenceDiagram
  participant UI as Browser
  participant Chat as ChatService
  participant RAG as RAGService
  participant Ret as Retriever / Chroma
  participant LLM as LLMProvider
  participant SQL as SQL transaction
  UI->>Chat: Question + answer_language + conversation ID
  Chat->>Chat: Validate owner and allowed READY document IDs
  Chat->>RAG: ask(question, scoped IDs)
  RAG->>Ret: Query embedding + scoped retrieval
  Ret-->>RAG: Trusted chunks / real locators
  alt No qualifying evidence
    RAG-->>Chat: Local refusal; no LLM request
  else Evidence available
    RAG->>RAG: Context bounds + untrusted source prompt
    RAG->>LLM: Generate / optional native stream
    LLM-->>RAG: Answer + observed provider metadata
    RAG->>RAG: Validate citations and answer policy
    RAG-->>Chat: Validated answer and sources
  end
  Chat->>SQL: Persist messages / trusted sources / optional telemetry
  Chat-->>UI: Committed response / source locators
```

## Indexing

DocumentIndexingService nhận PDFDocumentLoader, TextCleaner, DocumentChunker, EmbeddingProvider và VectorStore qua constructor. `index_pdf` giữ interface PDF; `index_document` chọn thêm WordDocumentLoader cho DOC/DOCX gốc, không chuyển Word sang PDF. PDFDocumentLoader dùng PyMuPDF kiểm tra PDF, giữ tiếng Việt/số trang PDF từ 1, bỏ trang không text và không nối trang. Word dùng SEGMENT theo paragraph/hàng bảng; snapshot và structure cùng lượt đọc được ghim SHA-256. TextCleaner chỉ chuẩn hóa whitespace; không lower-case, bỏ dấu câu, số hay nội dung học thuật.

Bổ sung ngày 21/10/2026: `PDFOCRProcessor` riêng có thể chạy sau loader, giữ text gốc và số trang, thêm chữ nhận dạng từ trang scan/ảnh. OCR mặc định tắt; tài nguyên `vie+eng` được cài bằng `backend/scripts/setup_ocr.py` theo [OCR_SETUP](OCR_SETUP.md). Chỉ upload mới dùng cấu hình OCR hiện hành; không reindex tài liệu cũ hoặc thay corpus benchmark. OCR có thể sai dấu, số và bố cục, không hiểu quan hệ ngữ nghĩa trong hình.

DocumentChunker chia theo số ký tự Python; ưu tiên paragraph boundary, sentence boundary rồi cắt độ dài. Không qua trang, overlap chính xác trong trang, không chunk rỗng. chunk_index từ 0 liên tục cho mỗi document. chunk_id UUID5 deterministic theo metadata và text; không dùng một class TextSplitter khác. Public signature mặc định 500/100 được giữ; API truyền Settings.rag_chunk_size/overlap. Khi đổi cấu hình cần reindex có kiểm soát, không tự đổi model/index hiện có.

SentenceTransformerEmbeddingProvider đọc EMBEDDING_MODEL_NAME, batch32 mặc định và normalize L2. Model mặc định đa ngôn ngữ, hỗ trợ tiếng Việt; lần kiểm chứng workspace lịch sử ghi vector384 chiều, không suy rằng runtime/model cache hiện tại đã kiểm lại. Test unit không hard-code similarity phụ thuộc model. Query/document phải cùng model và dimension. Đổi model yêu cầu tạo lại toàn bộ index có kiểm soát, kể cả khi dimension trùng nhau; không tự reindex dữ liệu nghiên cứu cũ.

ChromaVectorStore dùng persistent collection duy nhất document_chunks, cosine distance. Text ở documents, metadata gồm chunk_id/document_id/document_name/page_number/chunk_index. Adapter trả score = clamp(1 - distance, -1, 1): càng lớn càng liên quan; đây không phải xác suất đúng. PostgreSQL chỉ lưu chunk metadata/text, không vectors. IndexingVectorStore của business layer giữ tên file gốc khi PDF vật lý dùng tên UUID.

## Question answering

ChatService kiểm tra chủ sở hữu hội thoại và phân giải document_ids trước RAG. DOCUMENT chọn đúng tài liệu PDF/Word READY có quyền đọc. SUBJECT chọn mọi tài liệu READY thuộc đúng môn với visibility SUBJECT/PUBLIC, loại PRIVATE kể cả của chính người hỏi. PRIVATE_DOCUMENT bắt buộc tài liệu PRIVATE do người hỏi sở hữu. Admin cũng không đọc được hội thoại người khác; quyền đọc tài liệu PRIVATE của Admin vẫn theo contract riêng.

Với follow-up nhận diện bằng quy tắc, ChatService bổ sung chủ đề từ USER gần nhất của cùng hội thoại đã xác thực, mặc định tối đa ba câu/2.000 ký tự lịch sử. Không gọi LLM viết lại hoặc lấy ASSISTANT làm evidence; câu hỏi gốc được lưu. Cơ chế này chưa giải quyết đồng tham chiếu ngữ nghĩa đầy đủ. `RAG_FOLLOWUP_ENABLED=true` là mặc định mã nguồn.

Retriever gọi embed_query rồi VectorStore.search với allowed document_ids; filter score_threshold và đánh lại rank từ1. RAGService giữ ask interface cũ, giới hạn top_k1–20, câu hỏi theo env tối đa10000 ký tự. Với câu hỏi cụ thể, RAGService lấy thêm ứng viên (mặc định 3 lần Top K, tối đa 60), ưu tiên nội dung có thông tin, giảm tiêu đề/lời cảm ơn và trùng lặp rồi chọn tối đa Top K đoạn. Điểm cosine gốc không bị thay bằng điểm xếp hạng nội bộ. Evidence context tối đa20000 ký tự mặc định; đoạn cuối có thể bị cắt. Prompt JSON giữ Unicode và coi chỉ dẫn trong tài liệu là untrusted. Đây là giảm thiểu prompt injection, không phải bảo đảm tuyệt đối từ LLM.

`RAG_HYBRID_ENABLED=false` giữ vector-only làm mặc định. Khi bật, BM25 cục bộ quét trong phạm vi cho phép, tối đa 5.000 chunks mặc định, rồi hợp nhất thứ hạng vector/lexical bằng RRF. Vượt giới hạn lexical trả lỗi thay vì tìm trên corpus thiếu. `rank` phản ánh thứ tự hợp nhất; `score` vẫn là cosine thật, cả với ứng viên từ nhánh lexical. QA giữ thứ tự ứng viên hợp nhất khi chọn context, cùng giảm trùng/ưu tiên trang. Nguồn hiển thị và lịch sử vẫn sắp theo cosine để đối chiếu; thứ tự thẻ không phải thứ hạng retrieval thô.

Nếu không có nguồn vượt ngưỡng: `Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.` và sources=[]; không gọi LLM. `answer_language=en` dùng câu từ chối tiếng Anh tương ứng. Nếu LLM trả đúng câu từ chối theo ngôn ngữ đã chọn dù có context, sources cũng rỗng để không trình bày nguồn không hỗ trợ. Khi sinh câu trả lời, factory chọn GeminiLLMProvider hoặc OpenAILLMProvider theo env, mặc định timeout45s/retries2. Output budget và Gemini thinking level từ Settings; không có generation provider thật mới được chạy để nghiệm thu trong đợt này. Backend chỉ chấp nhận liên kết `source:chunk_id` thuộc context; khi có citation rõ, nguồn trả về là các chunk được trích dẫn. Câu trả lời QA theo chế độ tương thích không có trích dẫn vẫn nhận context làm nguồn dự phòng. Không suy ra tên file/trang từ nhãn LLM. Backend xác nhận allowed IDs, gắn message_sources và lịch sử theo transaction. API source.text từ chunk SQL là toàn chunk, có thể dài hơn phần cắt cuối trong prompt; nullable khi chunk đã không còn.

`RAG_REQUIRE_CITATIONS=false` giữ fallback QA tương thích; bật lên yêu cầu citation rõ cho câu trả lời có nội dung. `evidence_status` được tính từ answer và nguồn: `CITED` chỉ khi mọi nguồn trả về đều được dẫn rõ hợp lệ, `RETRIEVED_ONLY` khi có nguồn nhưng chưa đạt, `NO_SOURCES` khi không nguồn. Đây là kiểm tra cấu trúc, không xác nhận mức hỗ trợ cho từng khẳng định.

Gemini native streaming được thương lượng bằng `Accept: text/event-stream` trên cùng `POST /api/v1/conversations/{conversation_id}/messages`; `LLMProvider.generate(...)` giữ nguyên. `RAG_STREAMING_ENABLED=true` là mặc định; provider không có capability hoặc tắt streaming dùng JSON. Frontend hiện delta dưới dạng text tạm, chỉ render Markdown/liên kết khi hoàn tất kiểm tra và lưu. Lỗi/hủy trước commit rollback; sau dừng hoặc mất kết nối, frontend đối chiếu lịch sử vì server có thể đã commit, giữ câu hỏi để thử lại và không tự gửi lại POST.

## Tóm tắt theo tài liệu

Yêu cầu tổng quan toàn tài liệu được chuyển sang [DocumentSummaryService](../backend/app/rag/summary_service.py); yêu cầu tóm tắt một khái niệm cụ thể vẫn dùng QA. Service lấy tối đa `summary_max_chunks + 1` để phát hiện vượt giới hạn, mặc định1001, trong đúng scope và không áp ngưỡng cosine. Context được sắp tài liệu/trang hoặc đoạn/chunk, bỏ boilerplate rõ ràng; không lấy mẫu đầu/cuối thay toàn bộ. Range yêu cầu phải có đủ text ở từng locator trong mỗi tài liệu.

Tối đa mặc định1000chunks và200000ký tự đầu vào. Đến40000ký tự dùng một lần generation; dài hơn chia lô theo [summary_planning](../backend/app/rag/summary_planning.py), mặc định12000ký tự/lô và tối đa20lô, tạo ghi chú có citation rồi synthesize với registry nguồn gốc. Ghi chú trung gian không thành nguồn evidence mới; fragment giữ original chunk ID. Giới hạn nguồn cuối30 và output12000ký tự theo Settings; mỗi tài liệu cần nguồn thật. Vượt giới hạn hoặc citation bịa/thiếu bị từ chối, không commit câu trả lời dở. Đầu answer công bố số tài liệu/trang PDF/đoạn Word có text và phần ảnh chưa nhận dạng. Semantic coverage vẫn cần người đối chiếu; không có phép đo mới chứng minh tóm tắt luôn đủ ý.

Frontend render Markdown an toàn, bỏ HTML/ảnh từ xa, chỉ mở trích dẫn đã đối chiếu
với source backend bằng API PDF có xác thực. Chunk ID ổn định khi nguồn đổi thứ tự
sau tải lại lịch sử. Nghiên cứu dùng PDF bản chụp của run, không dùng PDF live.

Backend dùng CommonMark để đọc link đích, gồm title/reference/autolink; ảnh và
code không được tính là trích dẫn. Scheme `source:` không phân biệt hoa thường,
ID URL được decode một lần trên cả hai phía. Frontend hiển thị nhãn Trang từ
metadata backend, không dùng nhãn số trang hay UUID do LLM viết.

Generation manifest ghi policy từ [answer_policy_metadata](../backend/app/rag/answer_policy.py): v1 compatibility, v2 khi bật citation/hybrid, v3 khi bật citation repair, v4 khi bật bounded long summaries theo cấu hình. Giữ các giới hạn xử lý, model/provider/output budget và Gemini thinking level. CLI/report không ghép generation/OOS khác policy; kết quả cũ cùng định dạng vẫn đọc được.
Public interfaces của Retriever/VectorStore và định nghĩa Hit/MRR trực tiếp không thay đổi. Các study V1 dùng luồng trước nâng cấp; hybrid mới cần phép đo riêng.

## Defaults chưa phải kết luận nghiên cứu

RAG_CHUNK_SIZE=500, RAG_CHUNK_OVERLAP=100, RAG_TOP_K=5, RAG_SCORE_THRESHOLD=0.3. Threshold0.3 chỉ là mốc vận hành ban đầu, cần hiệu chỉnh trên held-out corpus; không cam kết mọi câu OOS đều bị loại. Không chọn cấu hình tốt nhất trước khi thực nghiệm. RAG core defaults trong public methods không đổi; business API sử dụng env tập trung. CLI có tham số explicit theo từng thí nghiệm, không sửa source.

Các giới hạn hiện tại: chất lượng OCR phụ thuộc tài liệu, follow-up có cửa sổ/quy tắc hữu hạn, không distributed transaction SQL/file/Chroma. [Document worker](../backend/app/services/document_processing.py) xử lý nền mặc định ngoài test, khôi phục UPLOADED/PROCESSING theo quy trình cục bộ và có khóa; FAILED cần retry. Cấu hình tắt worker giữ indexing đồng bộ. Không coi cơ chế này là distributed queue hoặc phục hồi mọi sự cố. Job nghiên cứu dang dở được đánh dấu FAILED khi coordinator mở lại. Lưu đồ lịch sử: [rag_pipeline.mmd](report_assets/rag_pipeline.mmd).

## Bổ sung chất lượng và telemetry ngày 2026-11-04

[AnswerQualityService](../backend/app/services/answer_quality_service.py) đọc frozen GENERATION outputs đã xác minh để tạo review sidecar theo fingerprint/reviewer/revision. Judge độc lập và opt-in không sửa answer generation, CSV hoặc điểm cũ; exact quote/claim/source ID được kiểm trước tính nullable metrics và Kappa. **CHƯA CÓ DỮ LIỆU** judge hoặc human scores thật mới cho đợt nâng cấp.

[Provider telemetry](../backend/app/rag/llms/telemetry.py) giữ adapter observations/actual usage trong metadata không chứa prompt/answer. Legacy message giữ NULL; lượt lỗi/hủy chưa commit dùng bounded [GenerationJournal](../backend/app/services/generation_journal.py). Token không trả từ provider và chi phí chưa có verified pricing giữ NULL. Telemetry không đo faithfulness/correctness. Aggregate admin cần trạng thái kiểm thử cuối tại [TEST_REPORT](TEST_REPORT.md).

V1 Top 5 = 22/24, MRR = 0,84375 là số đo trước nâng cấp trên corpus chưa OCR; dataset, study và protocol gốc được giữ nguyên. V2 chưa đo, chưa được con người duyệt độc lập và không phải tập kiểm định độc lập mới. Không chạy thêm Gemini generation/OOS trong đợt này; chưa có số đo cải thiện chất lượng của tính năng mới.

---

## Cơ chế trích dẫn và kiểm chứng nguồn

Cập nhật: **2026-11-04**. Nguồn thật bắt đầu từ [RetrievedChunk](../backend/app/rag/schemas.py), không từ tên file/số trang do LLM tự viết.

```mermaid
flowchart TD
  Scope[ChatService kiểm owner và allowed document IDs] --> Retrieve[Retriever trả chunk IDs và locator thật]
  Retrieve --> Context[Context selection có giới hạn]
  Context --> Prompt[Prompt chứa trusted IDs + untrusted source text]
  Prompt --> LLM[Provider sinh Markdown source:chunk_id]
  LLM --> Validate[Parse link / kiểm ID thuộc context / answer policy]
  Validate -->|hợp lệ| Persist[SQL message + message_sources]
  Validate -->|bịa / policy không đạt| Reject[Từ chối commit hoặc xử lý theo policy]
  Persist --> Client[Safe Markdown đối chiếu source backend]
  Client --> PDF[PDF.js: trang thật + evidence highlight khi xác định được]
  Client --> Word[Word: SEGMENT / exact extracted text]
```

### Backend và các mức bằng chứng

[answer_generation](../backend/app/rag/answer_generation.py), [answer_policy](../backend/app/rag/answer_policy.py) và [ChatService](../backend/app/services/chat_service.py) giới hạn nguồn được lưu theo kết quả retrieval và policy. Backend dùng CommonMark để đọc citation, không coi ảnh/code là citation. Metadata source/document/locator lấy từ backend; nhãn liên kết của LLM không có quyền sửa locator.

`CITED` mô tả citation cấu trúc hợp lệ; `RETRIEVED_ONLY` mô tả nguồn được lấy nhưng chưa đủ citation rõ; `NO_SOURCES` là không có nguồn. `RAG_REQUIRE_CITATIONS=false` giữ fallback QA tương thích, không được mô tả toàn hệ thống luôn bắt buộc citation. Tóm tắt có quy tắc nguồn/phạm vi riêng. Similarity cao hoặc citation tồn tại chưa chứng minh từng claim được hỗ trợ; semantic review nằm ở [AI_EVALUATION](EVALUATION.md).

`message_sources.document_chunk_id` có thể NULL khi chunk đã bị xóa; source text cũng có thể không còn. UI cần báo không có evidence để đối chiếu, không tái tạo text bằng AI. Hội thoại chỉ chủ sở hữu truy cập; việc ADMIN được xem aggregate không cấp quyền đọc hội thoại người khác.

### Locator và viewer

PDF dùng `PAGE`, số trang vật lý từ file gốc; highlight evidence chỉ khi thuật toán xác định vị trí đủ rõ, có trạng thái không khớp/đa nghĩa. Search PDF.js đọc text ở các trang, literal Unicode, next/previous và highlight; trang scan, lỗi đọc hoặc vượt giới hạn được công bố. Tối đa 1.000 trang / 4.000.000 ký tự / 1.000 kết quả cho search, không phải lời hứa tìm toàn bộ mọi PDF.

Word dùng `SEGMENT`; paragraph/table/row/heading anchors thuộc extracted structure. Native Word PNG được dựng bằng LibreOffice chưa có mapping segment-to-page đáng tin cậy. Search trả snippet đã highlight và mã đoạn, **không tự nhảy tới một số trang ảnh suy đoán**. File gốc được tải nguyên định dạng.

Reading progress chỉ lưu khi opt-in, theo user/document/file version/locator kind trên thiết bị. Reader mở mặc định 100%; Resume là thao tác rõ ràng. Mở citation luôn ưu tiên target citation; saved position không thay target đó. Ctrl/Cmd+F chỉ thuộc reader đang focus; Escape đóng tool trước dialog.

### Nguồn nghiên cứu frozen

[ResearchSourceEvidence](../frontend/src/components/research/ResearchSourceEvidence.tsx) dùng loader của run, không đọc PDF live để thay thế snapshot. Với frozen Word chưa có trusted full-text endpoint, UI báo chưa có văn bản đầy đủ đã xác minh. [useSourcePreview](../frontend/src/hooks/useSourcePreview.ts) không fallback sang live Word content khi loader frozen bị thiếu. Kiểm hash của snapshot không phải chứng nhận answer correctness.

Bằng chứng viewer mới: [thư mục ảnh synthetic](verification/master-upgrade-2026-11-04/viewer), [browser spec](../frontend/e2e/document-search-progress.spec.ts); không ghi đè ảnh hoặc kết quả nghiên cứu lịch sử.
