# Kết quả đối chứng Retrieval Comparison V2 (Vector vs BM25 vs Hybrid RRF vs Hybrid + Reranker)

Thư mục này lưu các bản tóm tắt đo lường thực tế từ `RetrievalComparisonV2Runner` trên corpus 2 PDF môn Máy chủ mạng đã xác minh SHA-256 (`117` trang vật lý, `104` trang có văn bản, `115` chunks với `chunk_size=500, chunk_overlap=100`, `top_k=5`, `repetitions=3`), chạy offline 100% với mô hình local `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (snapshot `e8f8c211226b894fcb81acc59f3b34ba3efd5f42`).

Gói kết quả lịch sử V1 tại `docs/research/results/` được giữ nguyên bất biến.

## Tóm tắt kết quả chính (`Top K = 5`, `3` lần lặp luân phiên)

| Bộ dữ liệu | Chiến lược truy xuất | Hit@1 | Hit@3 | Hit@5 | MRR@5 | Độ trễ TB trong bộ nhớ (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Phát triển (`12` in-scope / `15` câu) | `Vector` (Cosine) | 75,00% (`9/12`) | 91,67% (`11/12`) | 91,67% (`11/12`) | 0,8333 | 6,13 |
| Phát triển (`12` in-scope / `15` câu) | `BM25` (Từ khóa) | 100,00% (`12/12`) | 100,00% (`12/12`) | 100,00% (`12/12`) | 1,0000 | 2,40 |
| Phát triển (`12` in-scope / `15` câu) | `Hybrid` (`Vector + BM25 RRF`) | 75,00% (`9/12`) | 91,67% (`11/12`) | **100,00%** (`12/12`) | 0,8500 | 4,49 |
| Phát triển (`12` in-scope / `15` câu) | `Hybrid + Reranker` | **83,33%** (`10/12`) | 91,67% (`11/12`) | 91,67% (`11/12`) | **0,8750** | 7,02 |
| Kiểm định V1 (`24` in-scope / `30` câu) | `Vector` (Cosine) | 79,17% (`19/24`) | 87,50% (`21/24`) | 91,67% (`22/24`) | 0,8438 | 6,89 |
| Kiểm định V1 (`24` in-scope / `30` câu) | `BM25` (Từ khóa) | 95,83% (`23/24`) | 100,00% (`24/24`) | 100,00% (`24/24`) | 0,9792 | 2,52 |
| Kiểm định V1 (`24` in-scope / `30` câu) | `Hybrid` (`Vector + BM25 RRF`) | 83,33% (`20/24`) | 95,83% (`23/24`) | 95,83% (`23/24`) | 0,8889 | 4,60 |
| Kiểm định V2 (`24` in-scope / `30` câu) | `Vector` (Cosine) | 79,17% (`19/24`) | 87,50% (`21/24`) | 91,67% (`22/24`) | 0,8438 | 6,72 |
| Kiểm định V2 (`24` in-scope / `30` câu) | `BM25` (Từ khóa) | 95,83% (`23/24`) | 100,00% (`24/24`) | 100,00% (`24/24`) | 0,9792 | 2,52 |
| Kiểm định V2 (`24` in-scope / `30` câu) | `Hybrid` (`Vector + BM25 RRF`) | 83,33% (`20/24`) | **95,83%** (`23/24`) | **100,00%** (`24/24`) | 0,8972 | 4,61 |
| Kiểm định V2 (`24` in-scope / `30` câu) | **`Hybrid + Reranker`** | **95,83%** (`23/24`) | **95,83%** (`23/24`) | **100,00%** (`24/24`) | **0,9667** | 7,03 |

Ghi chú diễn giải học thuật:
- Độ trễ trên là phép đo tìm kiếm chính xác trong bộ nhớ (`IN_MEMORY_EXACT_COSINE` + BM25 cục bộ + thời gian embed câu hỏi), không phải độ trễ I/O của Chroma persistent hoặc thời gian sinh LLM.
- Trên bộ kiểm định V2 (`24` câu trong phạm vi), `Hybrid (Vector + BM25 RRF)` khôi phục hoàn toàn cả hai câu lỗi của `Vector`-only (`TEST003` và `TEST010`), nâng `Hit@5` từ `22/24` (`91,67%`) lên `24/24` (`100,00%`). Khi bổ sung tầng `HybridAcademicReranker`, `Hit@1` tăng từ `19/24` (`79,17%`) lên `23/24` (`95,83%`) và `MRR@5` đạt `0,9667`.
