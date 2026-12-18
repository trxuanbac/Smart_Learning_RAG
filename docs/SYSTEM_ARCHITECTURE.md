# Kiến trúc hệ thống

Cập nhật: **2026-12-18**; phản ánh module đang có. [PROJECT_CONTRACT](PROJECT_CONTRACT.md) giữ tên API `/api/v1`, domain schemas, enum và tám bảng nghiệp vụ lõi; bảy bảng học tập theo vai trò (gồm nhóm lớp) được thêm riêng (xem [DATABASE_DESIGN](DATABASE_DESIGN.md#bảng-học-tập-theo-vai-trò)).

## Thành phần và ranh giới

```mermaid
flowchart TB
  UI[React / TypeScript SPA] --> API[FastAPI /api/v1]
  API --> Auth[JWT + role + resource ownership]
  Auth --> Services[Document / Chat / Research services]
  Services --> SQL[(PostgreSQL: 8 core + 7 learning tables)]
  Services --> Files[(Private originals / snapshots / sidecars)]
  Services --> Index[DocumentIndexingService]
  Index --> Emb[SentenceTransformerEmbeddingProvider]
  Index --> Store[ChromaVectorStore: document_chunks]
  Services --> RAG[RAGService / DocumentSummaryService]
  RAG --> Retrieve[Retriever: vector / optional BM25 + RRF]
  Retrieve --> Emb
  Retrieve --> Store
  RAG --> LLM[LLMProvider: Gemini / OpenAI]
  Services --> Quality[AnswerQualityService / independent judge]
  Quality --> Files
  Quality --> LLM
```

Routes thực hiện validation/quyền và gọi service. Repository quản lý SQL; RAG core không biết JWT hoặc vai trò. `ChatService` xác định document IDs được phép trước khi gọi RAG. Collection Chroma chỉ chứa vector/text/chunk metadata, PostgreSQL không lưu vector. [main.py](../backend/app/main.py), [API router](../backend/app/api/v1/__init__.py), [ChatService](../backend/app/services/chat_service.py) và [RAGService](../backend/app/rag/service.py) là các điểm ghép chính.

Worker tài liệu cục bộ quan sát hàng đợi trên `documents`, xử lý tuần tự và dùng khóa filesystem; test mode mặc định đồng bộ. PostgreSQL, file gốc và Chroma không nằm trong một distributed transaction. Không diễn giải leader lock cục bộ thành khả năng horizontal scale.

## Lưu trữ nghiên cứu và vận hành

`ResearchService` dùng private research runtime, bản chụp corpus/dataset/config và artifacts của từng run. `AnswerQualityService` lưu review/judge theo fingerprint đầu vào; không ghi đè câu trả lời, CSV hay điểm cũ. Retrieval comparison V2 là exact cosine trong bộ nhớ trên corpus frozen, độc lập Chroma production. UAT là ghi nhận offline do facilitator cung cấp. Không có các bảng SQL ngầm mang tên EvaluationRuns, AIRequestLogs hay UserReadingProgress.

Telemetry provider giữ metadata quan sát được; câu trả lời đã lưu có `messages.generation_metadata`, lượt lỗi/hủy chưa commit có bounded private journal. Các score ngữ nghĩa chưa chấm và chi phí chưa có bảng giá xác minh giữ NULL. Phase 5 cần đối chiếu trạng thái kiểm thử cuối ở [TEST_REPORT](TEST_REPORT.md).

## Mô hình triển khai đã chuẩn bị

```mermaid
flowchart LR
  Browser[Trình duyệt] --> Edge[HTTPS edge khi triển khai thật]
  Edge --> Web[Frontend Nginx / SPA]
  Web --> Backend[FastAPI: một worker theo cấu hình Compose]
  Backend --> DB[(PostgreSQL volume)]
  Backend --> Data[(Uploads / Chroma / research / model cache)]
  Backend --> Provider[Gemini hoặc OpenAI khi được cấu hình]
  Backend --> SMTP[SMTP khi được cấu hình]
```

Đây là sơ đồ topology từ [Compose production](../docker-compose.production.yml) và hướng dẫn, không phải bằng chứng một public deployment đang chạy. HTTPS/domain, SMTP, restore và throughput phải được kiểm chứng ở môi trường đích. [DEPLOYMENT_GUIDE](DEPLOYMENT_GUIDE.md) ghi quy trình; [DATABASE_DESIGN](DATABASE_DESIGN.md) chứa ERD.
