# Kiến trúc thực tế sau khảo sát

```mermaid
flowchart TD
  UI[React TypeScript / role routes] --> API[FastAPI /api/v1]
  API --> Auth[JWT + user role/token_version from DB]
  Auth --> Services[Services / repositories]
  Services --> PG[(PostgreSQL: 8 tables)]
  Services --> Files[Private uploads / integrity / quota]
  Services --> Worker[SQL-backed document worker]
  Worker --> Extract[PyMuPDF / Word XML / LibreOffice text]
  Extract --> OCR[Tesseract vie+eng optional]
  OCR --> Chunk[TextCleaner / DocumentChunker]
  Chunk --> Embed[SentenceTransformerEmbeddingProvider]
  Embed --> Chroma[(Chroma document_chunks)]
  Services --> RAG[RAGService / SummaryService]
  RAG --> Retriever[Retriever: vector / optional BM25 + RRF]
  Retriever --> Chroma
  RAG --> Prompt[RAGPromptBuilder: untrusted context]
  Prompt --> Gemini[GeminiLLMProvider / OpenAI compatibility]
  Gemini --> Citations[Citation whitelist and validation]
  Citations --> PG
  API --> Research[ResearchService / immutable run snapshots]
  Research --> FS[(Private research JSON/CSV sidecars)]
  Research --> Evaluation[Retrieval / generation / manual score core]
  API --> Preview[Authenticated original PDF / native Word PNG]
  Preview --> Viewer[Shared DocumentViewerHeader + Toolbar]
```

## Ranh giới và giới hạn

- Route chỉ validation/authorization/response; nghiệp vụ ở service và RAG/evaluation.
- Research dataset/run không nằm trong bảng mới; `ResearchRepository` lưu atomic filesystem với coordinator một tiến trình. Không coi đây là cluster phân tán.
- DB chứa danh tính, quyền/phạm vi, trạng thái tài liệu, chunk metadata, hội thoại, message và nguồn. Tệp/vector không nhét vào SQL.
- Chat nguồn Word lưu snapshot đoạn; native Word viewer có cache PNG riêng, không tạo PDF/đổi source locator.
- Production Compose có PostgreSQL riêng, backend một worker, frontend Nginx và gateway Caddy. Domain/TLS/liveSMTP/UAT không được suy từ kiểm thử cục bộ.
- Phase1 thêm quality-sidecar/claim evaluator bên cạnh run; không thay pipeline sinh hoặc CSV/schema cũ.
