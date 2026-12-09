# Thực nghiệm Vector, BM25, Hybrid (RRF) và Reranker

Cập nhật: **2026-12-09**. Đã hoàn tất thực nghiệm đối chứng **Comparison V2** trên corpus nghiên cứu thực (2 PDF môn Máy chủ mạng, `117` trang vật lý, `104` trang trích được văn bản, `115` đoạn tại `chunk_size=500, chunk_overlap=100`). Gói kết quả lịch sử V1 tại `docs/research/results/` giữ nguyên bất biến; toàn bộ kết quả đối chứng mới được lưu độc lập tại [docs/research/results-comparison-v2/](research/results-comparison-v2/README.md).

## 1. Hai phạm vi triển khai và đo lường

| Phạm vi | Engine / mục đích |
| --- | --- |
| Ứng dụng trực tuyến | [Retriever](../backend/app/rag/retriever.py) + persistent [Chroma](../backend/app/rag/vectorstores/chroma.py) + BM25/RRF (`RAG_HYBRID_ENABLED=true`) + tầng xếp hạng lại [Reranker](../backend/app/rag/reranker.py) (`RAG_RERANKER_ENABLED=true`) |
| Comparison V2 offline | [RetrievalComparisonV2Runner](../backend/app/evaluation/retrieval_comparison_v2.py): exact cosine trong bộ nhớ, BM25 thực ($k_1=1,5; b=0,75$), hợp nhất RRF ($k=60$) và `HybridAcademicReranker` trên cùng corpus đóng băng; không ghi SQL/Chroma và không gọi LLM |

V2 chuẩn bị embedding tài liệu một lần từ mô hình local `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (snapshot `e8f8c211226b894fcb81acc59f3b34ba3efd5f42`), dùng cùng dataset, `top_k=5`, `repetitions=3` và luân phiên thứ tự phương pháp theo từng câu/lượt lặp. Độ trễ được ghi nhận là độ trễ tìm kiếm trong bộ nhớ cộng mã hóa truy vấn, không phải độ trễ I/O của Chroma hay thời gian sinh LLM.

## 2. Kết quả đối chứng thực nghiệm (`Top K = 5`, `3` lần lặp)

| Bộ dữ liệu | Chiến lược | Hit@1 | Hit@3 | Hit@5 | MRR@5 | Độ trễ TB (ms) | p50 (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Phát triển (`12` in-scope / `15` câu) | `Vector` (Cosine) | 75,00% (`9/12`) | 91,67% (`11/12`) | 91,67% (`11/12`) | 0,8333 | 6,13 | 2,17 |
| Phát triển (`12` in-scope / `15` câu) | `BM25` (Từ khóa) | 100,00% (`12/12`) | 100,00% (`12/12`) | 100,00% (`12/12`) | 1,0000 | 2,40 | 2,32 |
| Phát triển (`12` in-scope / `15` câu) | `Hybrid` (`Vector + BM25 RRF`) | 75,00% (`9/12`) | 91,67% (`11/12`) | **100,00%** (`12/12`) | 0,8500 | 4,49 | 4,41 |
| Phát triển (`12` in-scope / `15` câu) | `Hybrid + Reranker` | **83,33%** (`10/12`) | 91,67% (`11/12`) | 91,67% (`11/12`) | **0,8750** | 7,02 | 5,65 |
| Kiểm định V1 (`24` in-scope / `30` câu) | `Vector` (Cosine) | 79,17% (`19/24`) | 87,50% (`21/24`) | 91,67% (`22/24`) | 0,8438 | 6,89 | 2,20 |
| Kiểm định V1 (`24` in-scope / `30` câu) | `BM25` (Từ khóa) | 95,83% (`23/24`) | 100,00% (`24/24`) | 100,00% (`24/24`) | 0,9792 | 2,52 | 2,42 |
| Kiểm định V1 (`24` in-scope / `30` câu) | `Hybrid` (`Vector + BM25 RRF`) | 83,33% (`20/24`) | 95,83% (`23/24`) | 95,83% (`23/24`) | 0,8889 | 4,60 | 4,58 |
| Kiểm định V2 (`24` in-scope / `30` câu) | `Vector` (Cosine) | 79,17% (`19/24`) | 87,50% (`21/24`) | 91,67% (`22/24`) | 0,8438 | 6,72 | 2,15 |
| Kiểm định V2 (`24` in-scope / `30` câu) | `BM25` (Từ khóa) | 95,83% (`23/24`) | 100,00% (`24/24`) | 100,00% (`24/24`) | 0,9792 | 2,52 | 2,45 |
| Kiểm định V2 (`24` in-scope / `30` câu) | `Hybrid` (`Vector + BM25 RRF`) | 83,33% (`20/24`) | **95,83%** (`23/24`) | **100,00%** (`24/24`) | 0,8972 | 4,61 | 4,59 |
| Kiểm định V2 (`24` in-scope / `30` câu) | **`Hybrid + Reranker`** | **95,83%** (`23/24`) | **95,83%** (`23/24`) | **100,00%** (`24/24`) | **0,9667** | 7,03 | 5,83 |

## 3. Nhận xét học thuật và ranh giới diễn giải

1. **Khắc phục điểm mù từ vựng chuyên ngành của Vector thuần:** Trên bộ kiểm định V2 (`24` câu trong phạm vi), `Vector` thuần bỏ lọt 2 câu ngoài Top 5 (`TEST003` hỏi `Apache, Nginx, IIS` tại Chương 1 trang 34 và `TEST010` hỏi `Local Loop` tại Chương 2 trang 10). Hợp nhất `Hybrid (Vector + BM25 RRF)` khôi phục cả hai câu vào Top 5 (`Hit@5 = 24/24 = 100,00%`), và tầng `HybridAcademicReranker` đẩy thêm 3 trang nguồn chuẩn lên vị trí hạng 1 (`Hit@1` tăng từ `19/24 = 79,17%` lên `23/24 = 95,83%`, `MRR@5 = 0,9667`).
2. **Vì sao BM25 đạt điểm rất cao trên corpus slide kỹ thuật:** Các câu hỏi trong cùng giáo trình Máy chủ – Mạng chứa nhiều thuật ngữ kỹ thuật đặc thù (`BIOS/UEFI`, `53 byte`, `conf t`, `sh ip int br`, `Local Loop`, `Dual-homed`). Tuy nhiên, BM25 thuần không xử lý được câu hỏi diễn đạt đồng nghĩa khác từ vựng hoặc hỏi chéo ngôn ngữ Việt – Anh; do đó kiến trúc `Hybrid + Reranker` là lựa chọn cân bằng cho hệ thống sản phẩm.
3. **Ranh giới phương pháp:** Mỗi câu hiện có một trang nguồn chuẩn nên `Precision@K`, `Recall@K`, `nDCG@K` giữ `null` theo đúng thiết kế schema. Các chênh lệch là trung bình mô tả theo cặp trên `12` và `24` câu, không dùng lần lặp kỹ thuật (`repetitions=3`) làm mẫu thống kê độc lập.
