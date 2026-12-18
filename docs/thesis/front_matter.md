# THÔNG TIN KHÓA LUẬN TỐT NGHIỆP

- **Trường:** Trường Đại học Đại Nam
- **Khoa:** Khoa Công nghệ thông tin
- **Ngành đào tạo:** Hệ thống thông tin
- **Sinh viên thực hiện:** Trần Xuân Bắc
- **Mã sinh viên:** `1771020068` — **Lớp:** `CNTT 17-05`
- **Giảng viên hướng dẫn:** *(Điền học hàm, học vị và họ tên Giảng viên hướng dẫn theo quyết định giao đề tài trước khi in nộp)*
- **Tên đề tài:** Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG
- **Tên repository:** `smart-learning-rag` — **Năm hoàn thành:** `2026`

Khóa luận được tổ chức theo cấu trúc bốn chương của đề cương đã duyệt, kèm trích dẫn đánh số IEEE/ACM. Toàn bộ thông tin trường, khoa, ngành, họ tên sinh viên, mã sinh viên và lớp được đồng bộ từ Đề cương Đồ án tốt nghiệp chính thức; bản điện tử không tạo chữ ký giả hoặc xác nhận thay giảng viên hướng dẫn.

Phần thực nghiệm giữ nguyên hồ sơ lịch sử V1 (truy xuất vector thuần trên hai PDF học liệu) và bổ sung đầy đủ thực nghiệm V2 gồm đối chứng `Vector` – `BM25` – `Hybrid (RRF)` – `Hybrid + Reranker` cùng đánh giá bước sinh câu trả lời, khớp nguồn trích dẫn và từ chối câu hỏi ngoài phạm vi (`OOS`) trên mô hình `gemini-3.5-flash-lite`. Các ô chấm điểm ngữ nghĩa thủ công (`correctness_score`, `faithfulness_score`, `citation_score`) tiếp tục được giữ trống trung thực để hội đồng hoặc người chấm độc lập đánh giá theo rubric.

# TÓM TẮT

Đề tài xây dựng hệ thống quản lý học liệu, hỏi đáp có trích dẫn nguồn, tóm tắt tài liệu dài và ôn tập chủ động trên tài liệu PDF, DOC và DOCX ứng dụng mô hình ngôn ngữ lớn (LLM) kết hợp sinh tăng cường bằng truy xuất (RAG). Hệ thống bảo toàn nguyên vẹn tệp gốc, định vị nguồn theo trang vật lý đối với PDF và theo đoạn logic đối với Word, hỗ trợ lựa chọn ngôn ngữ trả lời tiếng Việt hoặc tiếng Anh, đồng thời cung cấp phân quyền ba vai trò (`ADMIN`, `LECTURER`, `STUDENT`) mở rộng tới kiểm soát đăng ký lớp học phần và phân công giảng viên phụ trách (`SUBJECT RBAC`). Kiến trúc tách biệt rõ tầng giao diện React/TypeScript, tầng dịch vụ nghiệp vụ FastAPI/PostgreSQL (8 bảng nghiệp vụ lõi và 7 bảng học tập theo vai trò, đều chuẩn hóa) và lõi RAG/ChromaDB thông qua các interface cố định, bổ sung chia đoạn giữ ngữ cảnh đề mục (`Heading-aware Chunking`), truy xuất lai hai giai đoạn (`Vector + BM25 RRF + Reranker`), không gian đối chiếu nguồn song song và phòng tạo đề trắc nghiệm / thẻ ghi nhớ Flashcards 3D gắn chặt với `chunk_id` nguồn thật. Mỗi vai trò có không gian riêng: giảng viên soạn bộ ôn tập theo mức độ câu hỏi, giao cho lớp hoặc nhóm lớp với thời gian làm bài và hạn nộp, xem kết quả từng câu, xuất Word/PDF, ghim câu hỏi gợi ý và xem thống kê lớp ẩn danh (chỉ hiện nội dung câu hỏi khi đủ ba người học); sinh viên có sổ tay trích dẫn, tiến độ ôn tập và lịch ôn lại câu sai ngắt quãng; quản trị viên có nhật ký thao tác và thống kê sử dụng theo môn.

Thực nghiệm nghiên cứu trường hợp sử dụng hai học liệu PDF môn Máy chủ mạng (117 trang vật lý, 104 trang có lớp văn bản, tạo 115 đoạn với cấu hình cố định 500 ký tự, overlap 100, Top K = 5), gồm bộ phát triển 15 câu (12 trong phạm vi, 3 ngoài phạm vi) và bộ kiểm định 30 câu (24 trong phạm vi, 6 ngoài phạm vi). Ở baseline truy xuất vector thuần (V1), bộ kiểm định đạt `Hit@1 = 19/24` (`79,17%`), `Hit@3 = 21/24` (`87,50%`), `Hit@5 = 22/24` (`91,67%`) và `MRR@5 = 0,8438`. Trong thực nghiệm đối chứng V2 trên bộ kiểm định V2, truy xuất lai `Hybrid (Vector + BM25 RRF)` nâng `Hit@5` lên `24/24` (`100,00%`), và khi kết hợp tầng xếp hạng lại `HybridAcademicReranker`, `Hit@1` đạt `23/24` (`95,83%`) với `MRR@5 = 0,9667`. Đánh giá bước sinh trực tiếp với `gemini-3.5-flash-lite` đạt độ chính xác khớp tài liệu và trang nguồn chuẩn `11/12` (`91,67%`) trên bộ phát triển và `23/24` (`95,83%`) trên bộ kiểm định V2, đồng thời từ chối đúng `3/3` và `6/6` câu hỏi ngoài phạm vi (`OOS`) dù bước truy xuất vẫn trả về ứng viên vượt ngưỡng cosine 0,3. Với mẫu 24 câu, chênh lệch Hit@1 giữa vector thuần và `Hybrid + Reranker` chưa có ý nghĩa thống kê (McNemar chính xác, $p = 0{,}125$), và bộ kiểm định V2 không còn độc lập với quá trình thiết kế tầng xếp hạng lại. Luận văn trình bày rõ nguồn gốc bộ nhãn do trợ lý hỗ trợ đối chiếu, các ca từ chối thận trọng trong phạm vi và bước chấm rubric độc lập còn cần thực hiện.

**Từ khóa:** hỏi đáp tài liệu, RAG, LLM, truy xuất lai BM25–Vector, reranker, nguồn trích dẫn, phân quyền lớp học phần, ôn tập chủ động.

# ABSTRACT

This graduation project develops an academic learning material management, source-grounded question-answering, long-document summarization, and active-learning system for PDF, DOC, and DOCX courseware using large language models (LLMs) and retrieval-augmented generation (RAG). Built for the Information Systems curriculum at Dai Nam University, the application preserves original files, addresses PDF pages and logical Word segments deterministically, supports bilingual Vietnamese/English responses, and enforces role-based access control (`ADMIN`, `LECTURER`, `STUDENT`) extended with course-section enrollment and lecturer assignment governance (`SUBJECT RBAC`) over a PostgreSQL schema of eight invariant core tables plus five role-feature tables. Its modular backend integrates heading-aware chunking, two-stage hybrid retrieval (`Vector + BM25 Reciprocal Rank Fusion + Academic Reranker`), CommonMark source-link verification, grounded multiple-choice quiz and 3D flashcard generation, and a resizable split-screen evidence workspace. Each role has its own workspace: lecturers publish class study sets, pin starter questions and read anonymised class insights (question texts appear only once three learners have asked); students keep a citation notebook and study progress; administrators review an audit log and per-subject usage.

Empirical evaluation conducts a reproducible within-corpus case study on two Computer Server & Networking PDFs (117 physical pages, 104 text-bearing pages, 115 chunks under the frozen 500-character / 100-overlap / Top-K = 5 configuration) using a 15-question development split (12 in-scope, 3 out-of-scope) and a 30-question held-out split (24 in-scope, 6 out-of-scope). While the V1 dense-vector baseline achieves `Hit@1 = 19/24` (`79.17%`), `Hit@5 = 22/24` (`91.67%`), and `MRR@5 = 0.8438`, the V2 controlled comparison on Holdout V2 shows that `Hybrid (Vector + BM25 RRF)` recovers all gold pages into Top-5 (`Hit@5 = 24/24 = 100.00%`), and `Hybrid + Reranker` elevates `Hit@1` to `23/24` (`95.83%`) and `MRR@5` to `0.9667`. End-to-end generation evaluation with `gemini-3.5-flash-lite` yields `11/12` (`91.67%`) exact page-source attribution on development and `23/24` (`95.83%`) on Holdout V2, while refusing all out-of-scope questions exactly (`3/3` development and `6/6` Holdout V2). With 24 scored questions, the Hit@1 gain of `Hybrid + Reranker` over the dense baseline is not statistically significant (exact McNemar, $p = 0.125$), and Holdout V2 is no longer independent of the reranker design. Manual semantic rubric cells remain blank pending independent human review.

**Keywords:** document question answering, RAG, LLM, hybrid BM25-vector retrieval, reranking, grounded citations, course enrollment RBAC, active learning.

# DANH MỤC TỪ VIẾT TẮT

| Từ viết tắt | Diễn giải |
| --- | --- |
| API | Application Programming Interface — giao diện lập trình ứng dụng |
| BM25 | Best Matching 25 — hàm xếp hạng truy xuất từ vựng xác suất |
| CSV | Comma-Separated Values — dữ liệu bảng phân cách bằng dấu phẩy |
| HTTT | Hệ thống thông tin |
| IDF | Inverse Document Frequency — nghịch đảo tần suất tài liệu |
| JWT | JSON Web Token — mã thông báo xác thực có chữ ký số |
| LLM | Large Language Model — mô hình ngôn ngữ lớn |
| MRR | Mean Reciprocal Rank — trung bình nghịch đảo thứ hạng nguồn đúng đầu tiên |
| OCR | Optical Character Recognition — nhận dạng ký tự quang học |
| OOS | Out of Scope — câu hỏi nằm ngoài phạm vi tài liệu cung cấp |
| PDF | Portable Document Format — định dạng tài liệu di động |
| QA | Question Answering — hỏi đáp tự động |
| RAG | Retrieval-Augmented Generation — sinh văn bản tăng cường bằng truy xuất |
| RBAC | Role-Based Access Control — kiểm soát truy cập dựa trên vai trò và lớp học phần |
| RRF | Reciprocal Rank Fusion — hợp nhất thứ hạng nghịch đảo |
| SQL | Structured Query Language — ngôn ngữ truy vấn có cấu trúc |
| UUID | Universally Unique Identifier — định danh duy nhất toàn cục |

# DANH MỤC HÌNH VÀ BẢNG CHÍNH

Các hình minh họa chính gồm: Hình 1.1 — luồng RAG ở mức khái niệm; Hình 2.1 — kiến trúc thành phần và trách nhiệm lưu trữ; Hình 2.2 — sơ đồ quan hệ tám bảng nghiệp vụ lõi; Hình 2.3 — trình tự hỏi đáp; Hình 2.4 — bảy bảng học tập theo vai trò; Hình 3.1 — giao diện câu trả lời có trích dẫn; Hình 4.1 — Hit@K trên bộ kiểm định V1; Hình 4.2 — MRR trên bộ kiểm định V1. Các bảng trọng tâm gồm: Bảng 2.1 — yêu cầu chức năng; Bảng 2.2 — ma trận phân quyền; Bảng 2.3 — đặc tả ca sử dụng; Bảng 2.4 — vai trò các bảng nghiệp vụ lõi; Bảng 2.5 — các nhóm API; Bảng 3.1 — lệnh phát triển; Bảng 3.2 — cấu hình cơ sở; Bảng 3.3 — kết quả kiểm thử phần mềm; Bảng 4.3 và 4.4 — kết quả truy xuất V1; Bảng 4.6 — đối chứng truy xuất V2; Bảng 4.7 — kiểm định thống kê; Bảng 4.8 — đánh giá sinh câu trả lời và từ chối ngoài phạm vi.
