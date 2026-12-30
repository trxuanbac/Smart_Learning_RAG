---
title: "Xây dựng hệ thống hỏi đáp tài liệu học tập"
subtitle: "Luận văn đồ án tốt nghiệp — bản thảo theo cấu trúc bốn chương"
lang: vi
---

# THÔNG TIN KHÓA LUẬN TỐT NGHIỆP

- **Trường:** Trường Đại học Đại Nam
- **Khoa:** Khoa Công nghệ thông tin
- **Ngành đào tạo:** Hệ thống thông tin
- **Sinh viên thực hiện:** Trần Xuân Bắc
- **Mã sinh viên:** `1771020068` — **Lớp:** `CNTT 17-05`
- **Giảng viên hướng dẫn:** ThS. Phạm Văn Tiệp
- **Tên đề tài:** Xây dựng hệ thống hỏi đáp tài liệu học tập
- **Tên repository:** `smart-learning-rag` — **Năm hoàn thành:** `2027`

Khóa luận được tổ chức theo cấu trúc bốn chương của đề cương đã duyệt, kèm trích dẫn đánh số IEEE/ACM. Toàn bộ thông tin trường, khoa, ngành, họ tên sinh viên, mã sinh viên, lớp và giảng viên hướng dẫn được đồng bộ từ Đề cương Đồ án tốt nghiệp chính thức; bản điện tử không tạo chữ ký giả hoặc xác nhận thay giảng viên hướng dẫn.

Phần thực nghiệm giữ nguyên hồ sơ lịch sử V1 (truy xuất vector thuần trên hai PDF học liệu) và bổ sung đầy đủ thực nghiệm V2 gồm đối chứng `Vector` – `BM25` – `Hybrid (RRF)` – `Hybrid + Reranker` cùng đánh giá bước sinh câu trả lời, khớp nguồn trích dẫn và từ chối câu hỏi ngoài phạm vi (`OOS`) trên mô hình `gemini-3.5-flash-lite`. Các ô chấm điểm ngữ nghĩa thủ công (`correctness_score`, `faithfulness_score`, `citation_score`) tiếp tục được giữ trống trung thực để hội đồng hoặc người chấm độc lập đánh giá theo rubric.

# TÓM TẮT

Đề tài xây dựng hệ thống quản lý học liệu, hỏi đáp có trích dẫn nguồn, tóm tắt tài liệu dài và ôn tập chủ động trên tài liệu PDF, DOC và DOCX ứng dụng mô hình ngôn ngữ lớn (LLM) kết hợp sinh tăng cường bằng truy xuất (RAG). Hệ thống bảo toàn nguyên vẹn tệp gốc, định vị nguồn theo trang vật lý đối với PDF và theo đoạn logic đối với Word, hỗ trợ lựa chọn ngôn ngữ trả lời tiếng Việt hoặc tiếng Anh, đồng thời cung cấp phân quyền ba vai trò (`ADMIN`, `LECTURER`, `STUDENT`) mở rộng tới kiểm soát đăng ký lớp học phần và phân công giảng viên phụ trách (`SUBJECT RBAC`). Kiến trúc tách biệt rõ tầng giao diện React/TypeScript, tầng dịch vụ nghiệp vụ FastAPI/PostgreSQL (8 bảng nghiệp vụ lõi và 7 bảng học tập theo vai trò, đều chuẩn hóa) và lõi RAG/ChromaDB thông qua các interface cố định, bổ sung chia đoạn giữ ngữ cảnh đề mục (`Heading-aware Chunking`), truy xuất lai hai giai đoạn (`Vector + BM25 RRF + Reranker`), không gian đối chiếu nguồn song song và phòng tạo đề trắc nghiệm / thẻ ghi nhớ Flashcards 3D gắn chặt với `chunk_id` nguồn thật. Mỗi vai trò có không gian riêng: giảng viên soạn bộ ôn tập theo mức độ câu hỏi, giao cho lớp hoặc nhóm lớp với thời gian làm bài và hạn nộp, xem kết quả từng câu, xuất Word/PDF, ghim câu hỏi gợi ý và xem thống kê lớp ẩn danh (chỉ hiện nội dung câu hỏi khi đủ ba người học); sinh viên có sổ tay trích dẫn, tiến độ ôn tập và lịch ôn lại câu sai ngắt quãng; quản trị viên có nhật ký thao tác và thống kê sử dụng theo môn.

Thực nghiệm nghiên cứu trường hợp sử dụng hai học liệu PDF môn Máy chủ mạng (117 trang vật lý, 104 trang có lớp văn bản, tạo 115 đoạn với cấu hình cố định 500 ký tự, overlap 100, Top K = 5), gồm bộ phát triển 15 câu (12 trong phạm vi, 3 ngoài phạm vi) và bộ kiểm định 30 câu (24 trong phạm vi, 6 ngoài phạm vi). Ở baseline truy xuất vector thuần (V1), bộ kiểm định đạt `Hit@1 = 19/24` (`79,17%`), `Hit@3 = 21/24` (`87,50%`), `Hit@5 = 22/24` (`91,67%`) và `MRR@5 = 0,8438`. Trong thực nghiệm đối chứng V2 trên bộ kiểm định V2, truy xuất lai `Hybrid (Vector + BM25 RRF)` nâng `Hit@5` lên `24/24` (`100,00%`), và khi kết hợp tầng xếp hạng lại `HybridAcademicReranker`, `Hit@1` đạt `23/24` (`95,83%`) với `MRR@5 = 0,9667`. Đánh giá bước sinh trực tiếp với `gemini-3.5-flash-lite` đạt độ chính xác khớp tài liệu và trang nguồn chuẩn `11/12` (`91,67%`) trên bộ phát triển và `23/24` (`95,83%`) trên bộ kiểm định V2, đồng thời từ chối đúng `3/3` và `6/6` câu hỏi ngoài phạm vi (`OOS`) dù bước truy xuất vẫn trả về ứng viên vượt ngưỡng cosine 0,3. Với mẫu 24 câu, chênh lệch Hit@1 giữa vector thuần và `Hybrid + Reranker` chưa có ý nghĩa thống kê (McNemar chính xác, $p = 0{,}125$), và bộ kiểm định V2 không còn độc lập với quá trình thiết kế tầng xếp hạng lại. Luận văn trình bày rõ nguồn gốc bộ nhãn do trợ lý hỗ trợ đối chiếu, các ca từ chối thận trọng trong phạm vi và bước chấm rubric độc lập còn cần thực hiện.

**Từ khóa:** hỏi đáp tài liệu, RAG, LLM, truy xuất lai BM25–Vector, reranker, nguồn trích dẫn, phân quyền lớp học phần, ôn tập chủ động.

# ABSTRACT

This graduation project develops an academic learning material management, source-grounded question-answering, long-document summarization, and active-learning system for PDF, DOC, and DOCX courseware using large language models (LLMs) and retrieval-augmented generation (RAG). Built for the Information Systems curriculum at Dai Nam University, the application preserves original files, addresses PDF pages and logical Word segments deterministically, supports bilingual Vietnamese/English responses, and enforces role-based access control (`ADMIN`, `LECTURER`, `STUDENT`) extended with course-section enrollment and lecturer assignment governance (`SUBJECT RBAC`) over a PostgreSQL schema of eight invariant core tables plus seven role-feature tables. Its modular backend integrates heading-aware chunking, two-stage hybrid retrieval (`Vector + BM25 Reciprocal Rank Fusion + Academic Reranker`), CommonMark source-link verification, grounded multiple-choice quiz and 3D flashcard generation, and a resizable split-screen evidence workspace. Each role has its own workspace: lecturers publish class study sets, pin starter questions and read anonymised class insights (question texts appear only once three learners have asked); students keep a citation notebook and study progress; administrators review an audit log and per-subject usage.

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

# CHƯƠNG 1. TỔNG QUAN VÀ CƠ SỞ LÝ THUYẾT

Chương này trình bày bối cảnh và bài toán của đề tài, sau đó hệ thống hóa cơ sở lý thuyết về mô hình ngôn ngữ lớn, biểu diễn nhúng, kiến trúc RAG, truy xuất lai và phương pháp đánh giá. Phần cuối chương nêu các công nghệ được lựa chọn và yêu cầu tổng quát đối với hệ thống Smart Learning RAG.

## 1.1. Bối cảnh, tính cấp thiết và bài toán hỏi đáp tài liệu học tập

### 1.1.1. Bối cảnh và lý do chọn đề tài

Tài liệu học tập thường được phân phối dưới dạng giáo trình điện tử, slide bài giảng và các bản PDF theo từng chương. Khi cần ôn lại một khái niệm, người học phải xác định tài liệu phù hợp, tìm trang liên quan rồi đọc trong ngữ cảnh của bài giảng. Chức năng tìm kiếm từ khóa hỗ trợ thao tác này nhưng phụ thuộc cách diễn đạt: một câu hỏi dùng từ “chức năng” có thể cần tìm đoạn mang tiêu đề “vai trò”, còn một câu so sánh có thể cần nhiều đoạn nằm ở các trang khác nhau. Bài toán đặt ra là hỗ trợ người học đặt câu hỏi bằng ngôn ngữ tự nhiên và tìm được thông tin gắn với chính nguồn học liệu đã chọn.

Mô hình ngôn ngữ lớn có thể tạo câu trả lời dễ đọc, giải thích và sắp xếp thông tin theo yêu cầu. Tuy nhiên, đối với một học phần cụ thể, câu trả lời hợp lý về mặt ngôn ngữ chưa đủ. Người học cần biết câu trả lời dựa vào tài liệu nào, trang nào và có phù hợp với phạm vi được hỏi hay không. Nếu hệ thống chỉ gửi câu hỏi cho mô hình mà không cung cấp tài liệu, không có cơ sở để xác nhận câu trả lời phản ánh đúng giáo trình của môn học. Một trợ lý học tập vì thế cần cả khả năng diễn đạt lẫn cơ chế tìm và kiểm tra nguồn.

Đề tài **“Xây dựng hệ thống hỏi đáp tài liệu học tập”** lựa chọn hướng kết hợp tìm kiếm ngữ nghĩa với sinh câu trả lời có ngữ cảnh. Tài liệu được trích xuất thành văn bản, chia thành các đoạn và lập chỉ mục vector. Khi nhận câu hỏi, hệ thống tìm các đoạn liên quan trong phạm vi tài liệu người dùng được phép đọc, đưa chúng vào lời nhắc cho LLM và trả lại câu trả lời kèm nguồn. Người dùng có thể mở PDF tại trang được dẫn để tiếp tục đọc và tự đối chiếu.

Giá trị mong muốn của hệ thống là tạo một đường đi liền mạch từ câu hỏi đến bằng chứng. Đề tài không xem chatbot là người đánh giá cuối cùng về kiến thức và không đặt mục tiêu thay thế giảng viên. Khi bằng chứng không đủ, hệ thống cần thể hiện giới hạn thay vì tạo ra một đáp án nghe có vẻ chắc chắn. Mục tiêu này dẫn tới các yêu cầu về phạm vi truy xuất, kiểm tra định danh nguồn và đánh giá chất lượng, bên cạnh yêu cầu thông thường của một ứng dụng web.

### 1.1.2. Phát biểu bài toán

Cho một tập học liệu PDF, DOC hoặc DOCX và câu hỏi bằng tiếng Việt hoặc tiếng Anh, hệ thống cần tạo câu trả lời theo ngôn ngữ được chọn, dựa trên tài liệu thuộc phạm vi hội thoại. Đầu vào bao gồm câu hỏi, danh sách tài liệu hợp lệ và cấu hình xử lý. Đầu ra gồm nội dung trả lời cùng metadata nguồn, hoặc thông báo không đủ thông tin. Tính đúng của kết quả phụ thuộc toàn chuỗi đọc tài liệu, cắt đoạn, tìm kiếm, chọn ngữ cảnh, sinh nội dung và trình bày trích dẫn. Phần thực nghiệm đã hoàn tất trong luận văn vẫn chỉ thuộc hai PDF tiếng Việt của giao thức gốc.

Bài toán có hai trường hợp chính. Với câu hỏi cụ thể, hệ thống cần chọn một số đoạn liên quan, chẳng hạn tìm chức năng của từng loại bộ nhớ trên router. Với yêu cầu tổng quan toàn tài liệu, chỉ lấy vài đoạn giống câu hỏi “tóm tắt” có thể bỏ qua các phần quan trọng. Trường hợp thứ hai được xử lý bằng luồng đọc phần văn bản đã lập chỉ mục trong phạm vi, có giới hạn kích thước và có công bố độ bao phủ. Hai trường hợp dùng chung nguồn gốc tài liệu nhưng không đồng nhất cách tạo ngữ cảnh.

Bên cạnh thuật toán, ứng dụng phải giải quyết bài toán nghiệp vụ. Một sinh viên không được truy xuất tài liệu riêng của người khác; hội thoại phải thuộc đúng chủ sở hữu; nguồn lưu trong lịch sử phải liên hệ được với tài liệu ban đầu. Một kết quả tìm kiếm tốt nhưng lấy nhầm phạm vi vẫn là kết quả không hợp lệ. Vì vậy, quyền truy cập được xác định trước khi gọi RAG và được kiểm tra lại khi lưu, trả nguồn hoặc mở PDF.

### 1.1.3. Mục tiêu nghiên cứu và xây dựng

Mục tiêu tổng quát là xây dựng, kiểm thử và đánh giá một ứng dụng hỏi đáp trên học liệu PDF, trong đó lõi RAG có cấu trúc rõ ràng và kết quả có thể truy nguyên. Các mục tiêu cụ thể gồm:

1. Xây dựng quy trình đọc PDF, làm sạch khoảng trắng, chia đoạn giữ số trang, tạo embedding và lưu chỉ mục tìm kiếm.
2. Cài đặt truy xuất theo câu hỏi, kiểm soát phạm vi tài liệu, chọn ngữ cảnh và tích hợp LLM thông qua interface độc lập nhà cung cấp.
3. Trả lời và tóm tắt bằng tiếng Việt, kèm nguồn thật có thể mở tại trang PDF tương ứng; xử lý trường hợp thiếu thông tin và liên kết nguồn không hợp lệ.
4. Hoàn thiện ứng dụng web với xác thực, ba vai trò, quản lý học liệu và lịch sử hội thoại.
5. Tổ chức thực nghiệm có lưu cấu hình, nguồn dữ liệu, kết quả truy xuất và điều kiện sinh để người đọc phân biệt bằng chứng đã đo với nhận định thiết kế.

Các mục tiêu trên được đánh giá ở hai lớp. Kiểm thử phần mềm xác nhận hành vi, quyền truy cập, ràng buộc dữ liệu và các tình huống lỗi. Thực nghiệm nghiên cứu đánh giá khả năng tìm đúng nguồn, hành vi ngoài phạm vi và chất lượng câu trả lời theo nhãn đã có. Số lượng kiểm thử đạt không được dùng thay cho độ chính xác hỏi đáp trên dữ liệu mới.

### 1.1.4. Đối tượng, phạm vi và giới hạn

Đối tượng nghiên cứu là chuỗi xử lý từ học liệu PDF đến câu trả lời có nguồn. Ngôn ngữ sử dụng chính là tiếng Việt; học liệu có thể chứa thuật ngữ tiếng Anh. Lõi chương trình dùng Python, FastAPI, PyMuPDF, sentence-transformers và Chroma; dữ liệu nghiệp vụ lưu trong PostgreSQL; giao diện dùng React và TypeScript. Đề tài tích hợp mô hình đã có thông qua API và mô hình embedding đã được huấn luyện trước, không xây dựng hoặc huấn luyện LLM mới.

Phạm vi chức năng bao gồm tài khoản, ngành, môn học, đăng ký lớp học phần và phân công giảng viên phụ trách, tài liệu, hội thoại, hỏi đáp, tóm tắt, phòng ôn tập chủ động (trắc nghiệm khách quan và thẻ ghi nhớ Flashcards gắn nguồn), bộ ôn tập do giảng viên phát hành cho lớp hoặc từng nhóm lớp (có thể đặt thời gian làm bài, hạn nộp và xem kết quả từng câu), lịch ôn lại ngắt quãng, sổ tay trích dẫn và tiến độ ôn tập của người học, thống kê lớp ẩn danh cho giảng viên, nhật ký thao tác và thống kê sử dụng cho quản trị viên, cùng không gian chạy nghiên cứu dành cho quản trị viên. Ba vai trò là `ADMIN`, `LECTURER`, `STUDENT`. Tài liệu có mức hiển thị `PRIVATE`, `SUBJECT`, `PUBLIC`; mọi lượt đọc vẫn yêu cầu đăng nhập. Ở chế độ mặc định, môn học hoạt động như học phần mở để thuận tiện tra cứu; khi quản trị viên bật kiểm soát lớp học phần (`SUBJECT RBAC`), chỉ giảng viên được phân công mới được tải học liệu `SUBJECT` và chỉ sinh viên đã đăng ký lớp mới được đọc, hỏi đáp hoặc tạo bài ôn tập trên học liệu cấp môn, trong khi vẫn bảo toàn tám bảng dữ liệu nghiệp vụ lõi theo hợp đồng dự án; các tính năng học tập theo vai trò được thêm bằng bảy bảng riêng chỉ tham chiếu tới bảng lõi.

Phiên bản hoàn thiện của ứng dụng nhận PDF, DOC và DOCX; lưu tệp gốc, lập chỉ mục nền có gắn ngữ cảnh đề mục chương/mục (`Heading-aware Chunking`), truy xuất kết hợp hai giai đoạn (`Vector + BM25 RRF + Reranker`) và trích dẫn theo trang PDF hoặc đoạn Word trong không gian đối chiếu song song có thể kéo giãn tỷ lệ. OCR cục bộ tùy chọn nhận chữ trong PDF và ảnh raster nhúng DOCX; DOC nhị phân chỉ đọc văn bản qua LibreOffice, chưa OCR ảnh nhúng. OCR không diễn giải ngữ nghĩa sơ đồ hoặc bảo đảm chính xác công thức. Hỏi đáp, tóm tắt và tạo trắc nghiệm/flashcards hỗ trợ lựa chọn Tiếng Việt hoặc English; follow-up dùng giới hạn câu hỏi USER theo quy tắc, còn tóm tắt dài chia nhóm và tổng hợp trong ngân sách cấu hình. Các tính năng mở rộng cho Word và ôn tập chủ động được kiểm chứng bằng kiểm thử phần mềm tự động, tách bạch rõ với phạm vi corpus hai PDF của thực nghiệm Chương 4.

Corpus thực nghiệm gồm hai PDF thuộc cùng chủ đề cài đặt, cấu hình máy chủ và mạng. Bộ 15 câu đã có được dùng làm dữ liệu phát triển; bộ 30 câu mới gồm 24 câu trong phạm vi và 6 câu ngoài phạm vi dùng để đánh giá sau khi cố định cấu hình cơ sở. Đây là phân tách câu hỏi trên cùng corpus, không phải kiểm định khả năng chuyển sang một lĩnh vực học thuật mới. Các giới hạn về quy mô, nguồn nhãn và đánh giá thủ công được giữ rõ trong phần thực nghiệm.

### 1.1.5. Câu hỏi nghiên cứu và phương pháp

Đề tài tập trung vào ba câu hỏi. Thứ nhất, cấu hình chia đoạn và chiến lược truy xuất (vector, BM25, hợp nhất RRF, xếp hạng lại) ảnh hưởng thế nào đến việc tìm đúng tài liệu, trang được gán nhãn? Thứ hai, với cấu hình được cố định trước khi xem kết quả của bộ mới, hệ thống xử lý câu hỏi trong và ngoài phạm vi ra sao? Thứ ba, cơ chế nguồn và giao diện có cho phép người dùng kiểm tra câu trả lời trên PDF hay không, và còn giới hạn nào về sự hỗ trợ ngữ nghĩa của trích dẫn?

Phương pháp thực hiện kết hợp khảo cứu tài liệu gốc, phân tích yêu cầu, thiết kế theo thành phần, cài đặt ứng dụng và thực nghiệm có kiểm soát. Các công trình nền tảng được dùng để xác định khái niệm; quyết định cài đặt được đối chiếu với mã nguồn và hợp đồng dự án. Thực nghiệm thay đổi tham số theo cấu hình có tên, lưu đầu ra thật và tránh dùng nhãn đáp án để hướng dẫn bước truy xuất. Khi không có phép đo hoặc người duyệt độc lập, luận văn nêu đúng trạng thái bằng chứng thay vì suy ra kết luận tích cực.

Đóng góp của đề tài là hệ thống ứng dụng và quy trình đánh giá gắn với triển khai. Việc giữ trang PDF, kiểm tra chunk ID và lưu snapshot giúp xác định câu trả lời sử dụng nguồn nào, dưới điều kiện nào.

### 1.1.6. Bố cục của báo cáo

Ngoài phần mở đầu, báo cáo gồm bốn chương theo đề cương đã được duyệt. Chương 1 trình bày tổng quan, bài toán và cơ sở lý thuyết về LLM, nhúng đa ngôn ngữ, RAG, truy xuất lai và phương pháp đánh giá. Chương 2 phân tích yêu cầu nghiệp vụ, phân quyền theo học phần và thiết kế kiến trúc, dữ liệu, API cùng các luồng xử lý chính. Chương 3 mô tả môi trường phát triển, cách hiện thực các thành phần và kết quả kiểm thử phần mềm. Chương 4 trình bày thiết kế thực nghiệm, kết quả đối chứng truy xuất, đánh giá câu trả lời, thảo luận hạn chế và hướng phát triển.

## 1.2. Cơ sở lý thuyết về mô hình ngôn ngữ lớn, nhúng đa ngôn ngữ và kiến trúc RAG

### 1.2.1. Mô hình ngôn ngữ và yêu cầu có căn cứ

Mô hình ngôn ngữ mô tả khả năng xuất hiện của chuỗi token. Trong bài toán sinh tự hồi quy, mỗi token tiếp theo phụ thuộc vào phần đầu vào và các token đã sinh. Có thể viết khái quát xác suất chuỗi trả lời $y$, với câu hỏi $q$ và ngữ cảnh $C$, như sau:

$$
P(y\mid q,C)=\prod_{t=1}^{|y|}P(y_t\mid q,C,y_{<t}).
$$

Công thức diễn tả quá trình sinh văn bản có điều kiện, không phải xác suất nội dung đúng theo giáo trình. Một câu trôi chảy có thể được tạo ra khi ngữ cảnh thiếu, sai hoặc không được mô hình sử dụng đúng. Trong hệ thống hỏi đáp học tập, cần đánh giá cả nguồn đầu vào lẫn nội dung đầu ra thay vì xem khả năng tạo văn bản là tiêu chí duy nhất.

Transformer là một kiến trúc sử dụng cơ chế attention để xử lý các quan hệ trong chuỗi. Công trình của Vaswani và cộng sự trình bày mô hình dựa trên attention thay cho cấu trúc hồi quy hoặc tích chập trong thiết kế được khảo sát [1]. Đối với đề tài, ý nghĩa của nền tảng này là mô hình có thể biểu diễn quan hệ giữa các phần của đầu vào; luận văn không triển khai lại attention hoặc đánh giá lại kết quả dịch máy của công trình gốc.

Brown và cộng sự nghiên cứu khả năng thực hiện tác vụ từ mô tả hoặc một số ví dụ đặt trong ngữ cảnh, không cập nhật tham số cho mỗi tác vụ được thử theo cách few-shot của công trình [2]. Điều này giúp phân biệt hai thao tác thường bị nhầm: cung cấp tài liệu trong prompt là thay đầu vào suy luận; fine-tuning là thay tham số mô hình. Hệ thống trong đề tài thực hiện thao tác thứ nhất, không dùng câu hỏi nghiên cứu để huấn luyện lại LLM.

Một prompt hỏi đáp của ứng dụng gồm chỉ dẫn hệ thống, câu hỏi và bằng chứng. Chỉ dẫn yêu cầu trả lời trong phạm vi bằng chứng, nêu thiếu thông tin và gắn định danh nguồn. Các yêu cầu này là ràng buộc hành vi được diễn đạt cho mô hình, không phải bằng chứng rằng mô hình luôn tuân thủ. Vì vậy, những điều có thể kiểm tra bằng chương trình, như nguồn có thuộc context hay không, được xác minh bên ngoài LLM.

### 1.2.2. Biểu diễn văn bản bằng embedding

Embedding là ánh xạ văn bản thành vector số có số chiều cố định. Trong tìm kiếm ngữ nghĩa, câu hỏi và đoạn tài liệu được đưa vào cùng không gian biểu diễn; hệ thống so sánh vector để chọn ứng viên liên quan. Khác với việc chỉ khớp chuỗi ký tự, biểu diễn này cho phép các cách diễn đạt khác nhau có thể ở gần nhau. Khả năng đó còn phụ thuộc mô hình và dữ liệu, nên không thể xem mọi cặp đồng nghĩa đều được tìm đúng.

Sentence-BERT của Reimers và Gurevych tạo biểu diễn câu để có thể so sánh trực tiếp, sử dụng cấu trúc siamese và triplet trong phương pháp huấn luyện được trình bày [5]. Hướng tiếp cận này phù hợp về mặt kiến trúc với việc tính embedding tài liệu trước rồi chỉ mã hóa câu hỏi khi tìm kiếm. Đề tài sử dụng thư viện và mô hình có sẵn; không tái tạo tập huấn luyện hoặc kết quả đánh giá của Sentence-BERT.

Với học liệu tiếng Việt có thuật ngữ tiếng Anh, biểu diễn đa ngôn ngữ là lựa chọn phù hợp để khảo sát. Reimers và Gurevych nghiên cứu cách mở rộng embedding đơn ngữ bằng knowledge distillation, hướng các câu dịch tương ứng tới biểu diễn tương thích [6]. Công trình cung cấp cơ sở cho việc sử dụng không gian đa ngôn ngữ, nhưng chất lượng trên hai PDF của đề tài vẫn cần được đo riêng. Tên mô hình và phiên bản môi trường phải được lưu cùng thực nghiệm.

Ứng dụng mặc định dùng `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, chuẩn hóa L2 cho vector và dùng cùng provider cho câu hỏi, tài liệu. Vector đã được kiểm tra tại môi trường dự án có 384 chiều. Số chiều bằng nhau chỉ là điều kiện cần về cấu trúc: hai mô hình khác nhau có thể cùng số chiều nhưng tạo ra các không gian không tương thích. Vì vậy, đổi mô hình embedding đòi hỏi lập lại chỉ mục, không thể tiếp tục tìm trên vector cũ một cách hợp lệ.

### 1.2.3. Độ tương đồng cosine và truy xuất đoạn

Cho hai vector khác vector không $u,v\in\mathbb{R}^d$, độ tương đồng cosine được xác định bởi:

$$
\operatorname{cos}(u,v)=\frac{u\cdot v}{\lVert u\rVert_2\lVert v\rVert_2}.
$$

Cosine nằm trong đoạn $[-1,1]$; giá trị lớn hơn thể hiện hướng vector gần nhau hơn theo phép đo này. Với vector đã chuẩn hóa L2, mẫu số bằng 1 về mặt lý thuyết. Khoảng cách cosine là $d_{\cos}=1-\operatorname{cos}(u,v)$, nên chiều “tốt hơn” của distance và similarity ngược nhau. Tài liệu Chroma mô tả lựa chọn cosine theo quan hệ này [10]. Adapter của đề tài chuyển distance thành `score = clamp(1 − distance, −1, 1)` để public interface thống nhất: score càng cao càng liên quan.

Điểm 0,7 không có nghĩa câu trả lời đúng với xác suất 70%. Nó cũng không chứng minh đoạn nguồn chứa đủ đáp án: hai đoạn cùng chủ đề có thể gần nhau nhưng thiếu chi tiết đang hỏi. Ngưỡng score giúp loại ứng viên yếu theo cấu hình, song không thay thế kiểm tra đáp án. Ngưỡng 0,3 của ứng dụng là điểm xuất phát vận hành, không phải một hằng số đúng cho mọi corpus.

Truy xuất Top K lấy tối đa K đoạn có thứ tự theo kết quả tìm kiếm. K nhỏ có thể bỏ lỡ bằng chứng ở các trang sau; K lớn có thể đưa thêm nội dung không liên quan, trùng lặp và làm prompt dài hơn. DPR của Karpukhin và cộng sự nghiên cứu truy xuất đoạn bằng biểu diễn dày với cấu trúc dual encoder [4]. Đề tài tiếp nhận ý tưởng tổ chức câu hỏi và đoạn thành vector để tìm kiếm; không triển khai lại bộ DPR được huấn luyện trong bài báo và không dùng kết quả benchmark của DPR làm số liệu cho ứng dụng.

Chia đoạn cũng ảnh hưởng trực tiếp đến truy xuất. Đoạn quá ngắn dễ tách định nghĩa khỏi phần giải thích; đoạn quá dài chứa nhiều chủ đề và tiêu tốn ngữ cảnh. Overlap giữ một phần nội dung giữa hai cửa sổ kế tiếp nhằm giảm việc cắt mất quan hệ ở ranh giới. Trong đề tài, kích thước và overlap đo bằng số ký tự Python, không phải token. Do đó, cấu hình 500/100 được hiểu là tối đa 500 ký tự và chồng lấn 100 ký tự trong cùng trang, không thể so trực tiếp với công trình dùng 500 token. Để khắc phục hiện tượng đoạn văn ở trang sau bị mất tiêu đề chương hoặc mục đã mở đầu ở trang trước, hệ thống bổ sung cơ chế chia đoạn nhận biết đề mục (*Heading-aware Chunking*), gắn nhãn đường dẫn `[Đề mục: Chương > Mục]` vào đầu trang/đoạn kế thừa mà không làm thay đổi số trang vật lý hay snapshot nguồn gốc.

### 1.2.4. Kiến trúc RAG và lựa chọn triển khai của đề tài

Lewis và cộng sự giới thiệu mô hình kết hợp bộ nhớ tham số với kho tri thức truy xuất được, nghiên cứu các biến thể điều kiện hóa theo đoạn và tinh chỉnh cho tác vụ tri thức [3]. Hệ thống trong luận văn dùng nghĩa ứng dụng của RAG: tìm đoạn liên quan, ghép vào prompt rồi gọi LLM có sẵn. Nó không huấn luyện chung retriever và generator, không biên duyên hóa xác suất trên tài liệu ẩn như mô hình gốc, và không được xem là bản tái lập thí nghiệm của Lewis.

Quy trình khái quát của đề tài có hai thời điểm. Khi tiếp nhận tài liệu, hệ thống chuẩn bị chỉ mục để tái sử dụng. Khi có câu hỏi, nó chỉ truy xuất trong tập được phép, tạo ngữ cảnh hữu hạn và sinh câu trả lời. Thay tài liệu vì thế không bắt buộc thay tham số LLM; tuy nhiên, tài liệu mới chỉ có tác dụng sau khi lập chỉ mục thành công. Tính cập nhật của ứng dụng phụ thuộc trạng thái dữ liệu thực tế, không đến từ tên gọi RAG.

![Hình 1.1. Luồng RAG ở mức khái niệm; bước xác thực nghiệp vụ được mô tả tại Chương 2.](docs/thesis/figures/hinh-1-1-rag-concept.png)

RAG tạo cơ hội đối chiếu nội dung với nguồn nhưng không loại bỏ mọi sai sót. Nguồn có thể thiếu đáp án; nguồn đúng có thể bị cắt mất phần cần thiết; mô hình có thể suy diễn quá phần đã cung cấp. Liu và cộng sự cho thấy vị trí của thông tin trong ngữ cảnh dài có thể làm thay đổi kết quả trên các tác vụ được khảo sát, kể cả khi mô hình chấp nhận ngữ cảnh dài [7]. Đây là động cơ để kiểm soát cách chọn và sắp bằng chứng, không phải kết luận rằng mọi LLM hiện tại đều mắc lỗi với cùng mức độ.

Đối với yêu cầu tóm tắt toàn tài liệu, ngữ cảnh cần có độ bao phủ khác câu hỏi cụ thể. Ứng dụng chọn đọc toàn bộ phần văn bản đã lập chỉ mục trong giới hạn cho phép, sắp theo tài liệu và trang. Nếu vượt giới hạn, nó yêu cầu thu hẹp phạm vi trước khi gọi LLM. Thiết kế này tránh gọi một tập vài trang là toàn bộ nội dung, nhưng vẫn chưa xử lý được nội dung chỉ có trong hình ảnh hoặc các PDF quá lớn.

## 1.3. Cơ sở lý thuyết về truy xuất lai và phương pháp đánh giá RAG

### 1.3.1. Truy xuất từ vựng BM25, hợp nhất RRF và xếp hạng lại

Bên cạnh truy xuất vector dày (*dense vector*), học liệu kỹ thuật chứa nhiều mã lệnh, ký hiệu giao thức và từ viết tắt chính xác (như `BCNF`, `OSPF`, `copy running-config startup-config`) rất phù hợp với mô hình xếp hạng từ vựng xác suất BM25 của Robertson và Zaragoza [14]. Khi bật chế độ truy xuất lai (*Hybrid Search*), hệ thống kết hợp danh sách ứng viên từ nhánh vector cosine và nhánh BM25 bằng thuật toán hợp nhất thứ hạng nghịch đảo (*Reciprocal Rank Fusion — RRF*) của Cormack và cộng sự [13] với hằng số làm trơn $k=60$:

Với câu hỏi $q$ gồm các từ $t$, BM25 chấm đoạn $d$ theo tần suất từ $f(t,d)$, độ dài đoạn $|d|$ so với độ dài trung bình $\overline{|d|}$ và mức hiếm của từ trong corpus:

$$
\operatorname{BM25}(q,d)=\sum_{t\in q}\operatorname{IDF}(t)\cdot\frac{f(t,d)\,(k_1+1)}{f(t,d)+k_1\left(1-b+b\,\frac{|d|}{\overline{|d|}}\right)}.
$$

Cài đặt của đề tài dùng $k_1=1{,}5$ và $b=0{,}75$. Điểm BM25 và cosine có thang đo khác nhau nên không được cộng trực tiếp; RRF chỉ dùng thứ hạng của từng nhánh:

$$
\operatorname{RRF}(d)=\sum_{r\in\{\text{vector},\text{bm25}\}}\frac{1}{60+\operatorname{rank}_r(d)}.
$$

Sau bước hợp nhất, tầng xếp hạng lại giai đoạn hai chấm lại từng cặp câu hỏi – đoạn ứng viên. Đề tài cài đặt `HybridAcademicReranker` là một hàm chấm điểm tuyến tính trên sáu đặc trưng: cosine ban đầu, thứ hạng hợp nhất, độ phủ IDF của từ trong câu hỏi, độ phủ cặp từ liền kề, khớp ký hiệu kỹ thuật và khớp đề mục chương/mục. Các trọng số được chọn thủ công, không được học từ dữ liệu; tùy chọn `CrossEncoderReranker` dùng mô hình thần kinh khi được cấu hình. Reranker chỉ thay đổi trường `rank`, còn `RetrievedChunk.score` vẫn giữ cosine thật để nguồn hiển thị có cùng thang đo.

### 1.3.2. Nguồn trích dẫn và chất lượng câu trả lời

Một trích dẫn có ít nhất ba lớp kiểm tra. Lớp thứ nhất là cú pháp: liên kết có được đọc như một liên kết thực sự hay chỉ xuất hiện trong đoạn mã? Lớp thứ hai là định danh: chunk ID có thuộc bằng chứng đã gửi cho mô hình và tài liệu được phép hay không? Lớp thứ ba là ngữ nghĩa: đoạn nguồn có hỗ trợ khẳng định đang được dẫn không? Hai lớp đầu có thể kiểm tra bằng chương trình; lớp cuối cần rubric và đối chiếu nội dung.

CommonMark phân biệt liên kết, ảnh, code và các dạng tham chiếu liên kết [12]. Ứng dụng dùng parser để nhận liên kết `source:chunk_id`, thay vì chỉ tìm chuỗi bằng biểu thức chính quy. Nguồn hợp lệ về định danh chưa đồng nghĩa đúng về ngữ nghĩa. Chẳng hạn, một chunk có thật tại đúng trang nhưng chỉ chứa tiêu đề không đủ chứng minh lời giải chi tiết gắn với nó.

Ba tiêu chí nội dung được tách riêng: correctness là mức đáp ứng đúng câu hỏi theo đáp án tham chiếu; faithfulness là mức bám bằng chứng đã dùng; citation là mức nguồn hỗ trợ và được gắn thích hợp. Thang 0–2 cho từng tiêu chí giúp ghi nhận sai, một phần và đầy đủ, nhưng cần người chấm theo hướng dẫn nhất quán. Ô chưa chấm là thiếu dữ liệu, không tự quy thành 0. Đáp án tham chiếu do trợ lý hỗ trợ soạn hoặc nhãn chưa được duyệt độc lập phải được nhận diện đúng nguồn gốc khi thảo luận độ tin cậy.

### 1.3.3. Chỉ số đánh giá truy xuất

Gọi $Q_{in}$ là tập câu trong phạm vi được chấm truy xuất, $n=|Q_{in}|$. Với câu $q_i$, một kết quả được coi là đúng nguồn khi đồng thời khớp `expected_document_id` và `expected_page_number`. Thứ hạng $r_i$ là vị trí đầu tiên khớp trong danh sách trả về. Tên file không được dùng thay UUID để xác định đúng nguồn. Nếu không có nguồn khớp trong K kết quả đã quan sát, quy ước $r_i=\infty$ tại cutoff đó.

$$
\operatorname{Hit@K}=\frac{1}{n}\sum_{i=1}^{n}\mathbf{1}[r_i\leq K],
\qquad
\operatorname{MRR@K}=\frac{1}{n}\sum_{i=1}^{n}
\begin{cases}
1/r_i,&r_i\leq K,\\
0,&r_i>K.
\end{cases}
$$

Hit@K đo tỷ lệ câu tìm thấy ít nhất một đoạn tại nguồn chuẩn trong K vị trí. MRR@K thưởng nhiều hơn khi nguồn đó xuất hiện sớm. Ví dụ minh họa không phải số đo nghiên cứu: ba câu có nguồn đúng ở hạng 1, hạng 3 và không xuất hiện trong Top 5 sẽ có Hit@5 bằng $2/3$, MRR@5 bằng $(1+1/3+0)/3$. Khi chỉ lấy Top 3, không thể khẳng định Hit@5; trường chưa đo phải để trống hoặc `null`.

Các chỉ số trên dùng một trang tham chiếu làm đích. Câu tổng hợp có thể cần thêm trang khác, nên tìm được trang chuẩn chưa xác nhận đủ toàn bộ bằng chứng. Ngược lại, một đoạn ở trang khác có thể chứa đáp án tương đương nhưng không được đếm đúng theo quy tắc hiện tại. Phân tích lỗi phải đọc lại trường hợp cụ thể, không suy ra nguyên nhân chỉ từ loại câu hỏi.

Câu ngoài phạm vi không có trang chuẩn nên bị loại khỏi mẫu số Hit/MRR; thời gian truy xuất vẫn có thể đo cho chúng. Tỷ lệ từ chối ngoài phạm vi là số câu trả đúng thông báo từ chối theo quy tắc chia cho số câu ngoài phạm vi được chạy. Cần xem thêm các câu trong phạm vi bị từ chối nhầm. Độ trễ phải ghi rõ đo retrieval hay toàn bộ generation, khởi động nguội hay đã tải model, vì đây là các phép đo khác nhau.

## 1.4. Các công nghệ lựa chọn và yêu cầu hệ thống Smart Learning RAG

### 1.4.1. Công nghệ và vai trò trong hệ thống

FastAPI hỗ trợ khai báo API dựa trên kiểu dữ liệu, tài liệu OpenAPI và cơ chế dependency injection [8]. Trong đề tài, các đặc điểm này được dùng để tách xác thực, service và provider khỏi router. PyMuPDF cung cấp khả năng trích xuất văn bản PDF [9]; ứng dụng chọn đọc từng trang để giữ quan hệ với vị trí gốc, không coi văn bản trích được là bản sao hoàn hảo của bố cục hiển thị.

Chroma giữ vector, text và metadata tìm kiếm; PostgreSQL giữ tài khoản, học liệu, hội thoại và nguồn lịch sử dựa trên mô hình dữ liệu quan hệ và ràng buộc khóa ngoại [15]. Việc tách hai kho tương ứng hai kiểu truy vấn: tìm theo độ gần vector và truy vấn nghiệp vụ có khóa ngoại. Gemini API cung cấp giao diện sinh văn bản có cấu hình [11]; adapter của ứng dụng che giấu khác biệt giao tiếp phía sau `LLMProvider`. Nhà cung cấp, tên model và ngân sách đầu ra là điều kiện thực nghiệm, không phải các giá trị bất biến của kiến trúc.

React và TypeScript tổ chức giao diện theo trang, thành phần và kiểu dữ liệu trả về. Trong bối cảnh luận văn, vai trò của giao diện là giúp chọn đúng phạm vi, hiểu trạng thái xử lý, đọc câu trả lời và mở bằng chứng. Việc hoàn thiện màn hình không tự chứng minh chất lượng học thuật của nội dung; nó tạo điều kiện để con người kiểm tra và ghi nhận vấn đề một cách rõ ràng hơn.

### 1.4.2. Định vị đề tài so với các hướng nghiên cứu liên quan

Bảng dưới đối chiếu ý tưởng phương pháp với phạm vi hiện thực, không so sánh điểm benchmark. Đề tài sử dụng mô hình có sẵn và một corpus riêng, nên không lấy kết quả được công bố trong bài báo làm số liệu của ứng dụng.

| Công trình / hướng tiếp cận | Ý tưởng liên quan | Cách tiếp nhận trong đề tài | Ranh giới kết luận |
| --- | --- | --- | --- |
| Sentence-BERT và embedding đa ngôn ngữ [5], [6] | Biểu diễn câu để so sánh trong không gian vector | Mã hóa trước các đoạn, mã hóa câu hỏi khi tìm kiếm bằng model đa ngôn ngữ có sẵn | Không huấn luyện lại, không tái tạo benchmark trong bài báo |
| Dense Passage Retrieval [4] | Truy xuất đoạn bằng biểu diễn dày của câu hỏi và nguồn | Tổ chức chỉ mục vector và truy vấn ngữ nghĩa | Không cài đặt lại hoặc huấn luyện bộ DPR của tác giả |
| Retrieval-Augmented Generation [3] | Kết hợp bằng chứng truy xuất với mô hình sinh | Điều phối Retriever → context → LLM qua interface độc lập | Pipeline ứng dụng giản lược; không tái hiện toàn bộ cách huấn luyện RAG trong bài gốc |
| Lost in the Middle [7] | Khảo sát ảnh hưởng vị trí bằng chứng trong ngữ cảnh dài | Giới hạn và chọn ngữ cảnh; tách QA cụ thể với tóm tắt toàn tài liệu | Không tự suy ra mức suy giảm của Gemini trên corpus hiện tại |
| BM25 và hợp nhất thứ hạng RRF [13], [14] | Kết hợp khớp từ khóa chính xác với tương đồng ngữ nghĩa và xếp hạng lại ứng viên | Cài đặt BM25 cục bộ theo phạm vi quyền, hợp nhất RRF ($k=60$) và tầng `Reranker` giai đoạn hai; đối chứng định lượng bằng `RetrievalComparisonV2Runner` | Đánh giá trong phạm vi corpus học liệu đã xác minh hash; không ngoại suy thành benchmark đa miền |
| Nghiên cứu RAG tiếng Việt và bảo mật dữ liệu chatbot [16], [17] | Áp dụng kiến trúc RAG cho tài liệu kỹ thuật tiếng Việt và kiểm soát an toàn dữ liệu truy xuất | Tích hợp hỏi đáp học liệu tiếng Việt có thuật ngữ kỹ thuật, kiểm tra quyền đọc theo vai trò và lớp học phần trước khi truy xuất lẫn khi mở nguồn | Không sao chép bộ dữ liệu hay cấu hình bảo mật ngoài phạm vi ứng dụng học tập |

Giá trị riêng của ứng dụng là giữ định danh và trang PDF/đoạn Word xuyên pipeline, kiểm tra nguồn trước khi lưu, áp dụng phạm vi quyền đến cấp lớp học phần, hỗ trợ tự ôn tập chủ động gắn nguồn và gắn kết quả thực nghiệm với snapshot có thể đối chiếu độc lập.

### 1.4.3. Yêu cầu tổng quát đối với hệ thống

Từ bài toán và cơ sở lý thuyết trên, hệ thống Smart Learning RAG cần đáp ứng bốn nhóm yêu cầu. Về nghiệp vụ, hệ thống quản lý tài khoản ba vai trò, ngành, môn học, lớp học phần và học liệu theo mức hiển thị. Về xử lý tri thức, hệ thống tiếp nhận PDF/DOC/DOCX, lập chỉ mục nền, truy xuất lai trong đúng phạm vi quyền và sinh câu trả lời có trích dẫn kiểm chứng được. Về trải nghiệm học tập, người học đọc câu trả lời, mở nguồn tại đúng trang hoặc đoạn, tóm tắt tài liệu dài và tự ôn tập. Về nghiên cứu, hệ thống lưu bộ câu hỏi có phiên bản, chạy thực nghiệm trên chỉ mục tách biệt và xuất kết quả có hash để tái lập. Đặc tả chi tiết các yêu cầu này được trình bày ở mục 2.1.

# CHƯƠNG 2. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

Chương này phân tích yêu cầu nghiệp vụ và mô hình phân quyền, sau đó trình bày kiến trúc tổng thể, mô hình dữ liệu, đặc tả API và thiết kế các luồng xử lý học liệu, truy xuất, hỏi đáp, tóm tắt, định vị nguồn và thực nghiệm.

## 2.1. Phân tích yêu cầu nghiệp vụ và phân quyền theo học phần

### 2.1.1. Tác nhân và tình huống sử dụng

Hệ thống được thiết kế cho ba nhóm người dùng đã đăng nhập. Sinh viên tìm học liệu, tải tài liệu riêng, tạo hội thoại và hỏi đáp. Giảng viên dùng các chức năng hỏi đáp, chia sẻ tài liệu theo môn học và có không gian giảng dạy riêng: theo dõi hoạt động ẩn danh của lớp, ghim câu hỏi gợi ý, soạn và phát hành bộ ôn tập cho môn mình phụ trách. Quản trị viên quản lý tài khoản, danh mục, tài liệu và không gian nghiên cứu, đồng thời theo dõi mức sử dụng theo môn và nhật ký thao tác. Mỗi nhóm có workspace riêng trên giao diện; quyền thực tế luôn được kiểm tra lại tại backend để các thao tác gọi API trực tiếp vẫn tuân thủ cùng chính sách.

Một tình huống sử dụng tiêu biểu bắt đầu khi người học chọn PDF đã xử lý xong và tạo hội thoại. Người học đặt câu hỏi, đọc câu trả lời, chọn trích dẫn rồi mở PDF ở trang liên quan. Khi cần khái quát, người học dùng thao tác tóm tắt trong cùng phạm vi. Nếu đang hỏi theo môn học, phạm vi là tập học liệu sẵn sàng và được chia sẻ của môn đó; nếu đang hỏi tài liệu riêng, phạm vi là đúng tài liệu cá nhân đã chọn. Phạm vi được xác định từ hội thoại phía server, không lấy từ chỉ dẫn tùy ý trong câu hỏi.

### 2.1.2. Yêu cầu chức năng

Các yêu cầu chức năng chính được tổng hợp trong Bảng 2.1. Mã yêu cầu giúp liên hệ giữa thiết kế, cài đặt và kiểm chứng, không phải tên endpoint mới.

*Bảng 2.1. Các yêu cầu chức năng chính.*

| Mã | Yêu cầu | Điều kiện quan sát được |
| --- | --- | --- |
| CN01 | Đăng ký, đăng nhập, đọc thông tin tài khoản | Không trả mật khẩu hoặc password hash; tài khoản bị khóa không tiếp tục dùng token |
| CN02 | Quản lý ngành và môn học | Kiểm tra quyền quản trị, mã trùng và ràng buộc khóa ngoại |
| CN03 | Tiếp nhận, xử lý và xóa PDF | Kiểm tra file; hiển thị trạng thái; xóa thông qua service |
| CN04 | Phân tách học liệu theo mức hiển thị | Tài liệu riêng không lọt vào truy xuất trái quyền |
| CN05 | Tạo và quản lý hội thoại theo phạm vi | Chỉ chủ sở hữu đọc, gửi câu hỏi hoặc xóa hội thoại |
| CN06 | Hỏi đáp có nguồn | Truy xuất trong phạm vi; nguồn trả về có định danh backend |
| CN07 | Tóm tắt phần văn bản toàn phạm vi có giới hạn | Có mục cho từng PDF, công bố phạm vi và kiểm tra giới hạn |
| CN08 | Xem bằng chứng | Trích dẫn mở PDF qua API có xác thực tại đúng trang |
| CN09 | Lưu lịch sử hỏi đáp | Nội dung và nguồn được lưu nhất quán; không lưu lượt sinh lỗi |
| CN10 | Chạy và đọc thực nghiệm | Lưu snapshot, cấu hình, revision và kết quả thật của từng lượt |
| CN11 | Phân quyền theo đăng ký lớp học phần và phân công giảng viên | Khi môn bật kiểm soát lớp (`restricted=true`), chỉ GV phụ trách được tải tài liệu `SUBJECT` và chỉ SV đã đăng ký lớp mới được đọc/hỏi đáp/ôn tập |
| CN12 | Tạo trắc nghiệm và Flashcards ôn tập chủ động gắn nguồn | Mọi câu hỏi trắc nghiệm 4 lựa chọn và thẻ lật 3D đều trích dẫn đúng `chunk_id` thuộc tài liệu được phép trong hội thoại |
| CN13 | Bộ ôn tập của lớp và tiến độ học | GV phụ trách soạn bộ ôn tập: sinh câu hỏi có nguồn từ tài liệu chia sẻ của môn (chọn tài liệu, chủ đề, khoảng trang) hoặc tự viết, chọn mức độ câu hỏi, sửa nội dung, phương án và đáp án đúng, giao cho cả môn hoặc một nhóm lớp, đặt thời gian làm bài và hạn, rồi phát hành hoặc thu hồi; xem kết quả từng câu và xuất Word/PDF; SV chỉ thấy bộ đã phát hành của môn được đọc (và của nhóm mình); kết quả luyện tập, đáp án từng câu và lịch ôn lại câu sai được lưu theo từng người |
| CN14 | Sổ tay trích dẫn | Người dùng lưu nguồn của câu trả lời trong hội thoại của chính mình, kèm câu hỏi gốc, đoạn trích và ghi chú; không lưu nguồn của người khác |
| CN15 | Thống kê lớp ẩn danh và câu hỏi ghim | GV xem số câu hỏi, trang được trích nhiều, từ khóa, đánh giá câu trả lời của SV trong môn; nội dung câu hỏi chỉ hiện khi đủ ngưỡng ẩn danh; câu hỏi ghim hiện khi SV mở hội thoại môn |
| CN16 | Giám sát quản trị | ADMIN xem mức sử dụng theo môn, cảnh báo và xử lý lại hàng loạt tài liệu lỗi, tra cứu nhật ký thao tác quản trị |

### 2.1.3. Ma trận phân quyền và đặc tả ca sử dụng

Bảng 2.2 đặc tả ma trận phân quyền của các tác nhân trên những tài nguyên cốt lõi; Bảng 2.3 tóm tắt sáu ca sử dụng trọng tâm của hệ thống.

*Bảng 2.2. Ma trận phân quyền tác nhân theo vai trò và trạng thái lớp học phần.*

| Tác vụ nghiệp vụ / Tài nguyên | `STUDENT` (Chưa ĐK lớp) | `STUDENT` (Đã ĐK lớp) | `LECTURER` (Chưa phân công) | `LECTURER` (GV phụ trách) | `ADMIN` |
| --- | :---: | :---: | :---: | :---: | :---: |
| Tự đăng ký / hủy đăng ký lớp học phần (`allow_self_enroll=true`) | Có | Có | Không | Không | Không (quản lý trực tiếp) |
| Tải lên và hỏi đáp tài liệu cá nhân (`PRIVATE`) | Có (chủ sở hữu) | Có (chủ sở hữu) | Có (chủ sở hữu) | Có (chủ sở hữu) | Có (quản trị metadata) |
| Đọc, hỏi đáp, tóm tắt, tạo Quiz trên học liệu `PUBLIC` | Có | Có | Có | Có | Có |
| Đọc, hỏi đáp, tạo Quiz trên học liệu `SUBJECT` (môn mở) | Có | Có | Có | Có | Có |
| Đọc, hỏi đáp, tạo Quiz trên học liệu `SUBJECT` (môn kiểm soát lớp) | **Từ chối (403)** | **Có** | **Từ chối (403)** | **Có** | **Có** |
| Tải lên học liệu `SUBJECT` vào môn kiểm soát lớp | Từ chối (403) | Từ chối (403) | **Từ chối (403)** | **Có** | **Có** |
| Khóa / mở chế độ tự đăng ký sinh viên của lớp học phần | Từ chối (403) | Từ chối (403) | Từ chối (403) | **Có** | **Có** |
| Phân công giảng viên, bật kiểm soát môn, chạy thực nghiệm RAG | Từ chối (403) | Từ chối (403) | Từ chối (403) | Từ chối (403) | **Có** |
| Tạo, phát hành bộ ôn tập; ghim câu hỏi; xem thống kê lớp (môn kiểm soát lớp) | Từ chối (403) | Từ chối (403) | Từ chối (403) | **Có** | **Có** |
| Luyện bộ ôn tập đã phát hành, đọc câu hỏi ghim (môn kiểm soát lớp) | Từ chối | **Có** | Từ chối | **Có** | **Có** |
| Sổ tay trích dẫn, tiến độ ôn tập của chính mình | Có | Có | Có | Có | Có |
| Mức sử dụng theo môn, nhật ký thao tác | Từ chối (403) | Từ chối (403) | Từ chối (403) | Từ chối (403) | **Có** |

*Bảng 2.3. Đặc tả tóm tắt các ca sử dụng (Use Cases) trọng tâm.*

| Mã UC | Tên ca sử dụng & Tác nhân | Tiền điều kiện (Pre-conditions) | Luồng sự kiện chính & Hậu điều kiện (Post-conditions) |
| --- | --- | --- | --- |
| **UC01** | Tiếp nhận & lập chỉ mục học liệu nền (`STUDENT`, `LECTURER`, `ADMIN`) | Đã xác thực JWT; tệp PDF/DOC/DOCX hợp lệ, dung lượng trong hạn mức. | Kiểm tra quyền tải theo `visibility` và phân công môn → băm SHA-256 chống trùng → ghi bản ghi `UPLOADED/QUEUED` → worker nền trích xuất, OCR (nếu bật), gắn `[Đề mục: Chương > Mục]`, chia đoạn, sinh vector 384 chiều → lưu Chroma và `document_chunks` → chuyển `READY`. |
| **UC02** | Quản lý lớp học phần & đăng ký môn (`ADMIN`, `LECTURER`, `STUDENT`) | Môn học tồn tại trong bảng `subjects`. | `ADMIN` phân công `lecturer_ids` và bật `restricted=true`; `STUDENT` gửi yêu cầu `POST /subjects/{id}/enroll` (khi mở tự đăng ký); quyền đọc `SUBJECT` và hội thoại môn được cập nhật tức thời mà không phát sinh bảng SQL riêng cho thành viên lớp. |
| **UC03** | Hỏi đáp lai hai giai đoạn kèm kiểm chứng nguồn (`STUDENT`, `LECTURER`, `ADMIN`) | Chủ sở hữu hội thoại; tài liệu trong phạm vi ở trạng thái `READY` và còn quyền đọc. | Kiểm tra lại quyền phạm vi → mở rộng câu tiếp nối (nếu có) → `Retriever` hợp nhất `Vector + BM25` bằng RRF → `Reranker` xếp hạng lại ứng viên → chọn context không trùng trang → gọi `LLMProvider` (streaming hoặc JSON) → parser CommonMark xác thực `source:chunk_id` (tự phục hồi tối đa 1 lần nếu thiếu) → commit nguyên tử cặp `messages` và `message_sources`. |
| **UC04** | Sinh trắc nghiệm & Flashcards ôn tập chủ động (`STUDENT`, `LECTURER`, `ADMIN`) | Chủ sở hữu hội thoại; có ít nhất một tài liệu `READY` được phép truy cập. | Lấy mẫu hoặc truy xuất đoạn theo chủ đề yêu cầu → gửi ngữ cảnh có gắn `chunk_id` tới `generate_grounded_quiz` → kiểm tra nghiêm ngặt cấu trúc 4 phương án, chỉ số đáp án đúng và whitelist `chunk_id` có thật → trả bộ câu hỏi trắc nghiệm và thẻ lật 3D mở thẳng đến trang PDF/đoạn Word. |
| **UC05** | Soạn, phát hành bộ ôn tập cho lớp và luyện tập (`LECTURER`, `ADMIN`, `STUDENT`) | GV được phép chia sẻ tài liệu vào môn; môn có tài liệu chia sẻ ở trạng thái `READY`. | GV chọn môn, tài liệu, chủ đề, khoảng trang → `POST /study-sets/draft` sinh câu hỏi có nguồn mà không lưu → GV sửa, sắp xếp, tự viết thêm câu → lưu nháp hoặc phát hành → service kiểm tra quyền quản lý môn, từ chối nguồn `PRIVATE`, nguồn thuộc môn khác và trang không tồn tại → SV thấy bộ đã phát hành của môn được đọc → nộp kết quả vào `study_attempts` kèm đáp án từng câu (server chấm lại, đánh dấu nộp muộn) → trang tiến độ xếp câu sai vào lịch ôn lại → GV xem kết quả từng câu từ lượt đầu của mỗi SV. |
| **UC06** | Xem hoạt động lớp ẩn danh (`LECTURER`, `ADMIN`) | GV phụ trách môn, hoặc môn mở và GV đã chia sẻ tài liệu vào môn. | Chỉ tính hội thoại của tài khoản `STUDENT` trong môn → tổng hợp số câu hỏi, câu trả lời có nguồn, đánh giá, trang được trích nhiều, từ khóa → chỉ trả nội dung câu hỏi khi số SV đã hỏi đạt ngưỡng ẩn danh (3) → không trả định danh người hỏi. |

### 2.1.4. Yêu cầu phi chức năng

Yêu cầu phi chức năng gồm khả năng kiểm thử từng thành phần, tránh lộ dữ liệu nhạy cảm, phản hồi lỗi có kiểm soát và truy nguyên kết quả. Đề tài ưu tiên cấu trúc mô đun có thể thay provider. Nó chưa đặt ra hoặc chứng minh cam kết thông lượng, số người dùng đồng thời hay độ sẵn sàng của một dịch vụ vận hành quy mô lớn. Các giới hạn tài nguyên được biểu diễn thành cấu hình và lỗi rõ ràng để ứng dụng không báo thành công khi chưa hoàn tất công việc.

### 2.1.5. Xác thực và quy tắc phạm vi truy cập

Mật khẩu được lưu bằng Argon2id; JWT mang danh tính và thông tin thời hạn, issuer, audience. Role và `is_active` được đọc từ database mỗi request. Vì vậy, khóa tài khoản hoặc đổi role có tác dụng theo trạng thái hiện tại, thay vì chờ token chứa quyền cũ hết hạn. Đăng ký không cho tự chọn role; các thao tác nhạy cảm thuộc quản trị viên.

`PRIVATE` được đọc bởi người tải hoặc quản trị viên, nhưng quyền quản trị tài liệu không mở rộng thành quyền đọc hội thoại của người khác. Trong scope môn học, chỉ tài liệu `SUBJECT` hoặc `PUBLIC` thuộc đúng môn và đã `READY` được chọn; tài liệu riêng của chính người hỏi cũng không tự nhập vào phạm vi này. Trong `PRIVATE_DOCUMENT`, tài liệu phải là tài liệu riêng do người hỏi sở hữu. Các quy tắc cụ thể giúp tránh việc ghép nhầm quyền đọc file với quyền sử dụng một loại hội thoại.

Trang tài khoản cho phép đổi họ tên và mật khẩu với các điều kiện kiểm tra riêng; người dùng không tự đổi role. Đăng nhập Google xác minh token phía server, còn liên kết vào tài khoản email đã có yêu cầu bằng chứng sở hữu phù hợp. `token_version` trên `users` giúp thu hồi các JWT cũ sau đổi hoặc đặt lại mật khẩu mà không thêm bảng phiên. Khôi phục mật khẩu dùng token ngẫu nhiên, chỉ lưu hash, có thời hạn và chỉ sử dụng một lần. Khả năng gửi thư phụ thuộc SMTP; khi chưa cấu hình, giao diện và API thông báo chưa khả dụng thay vì báo thư đã gửi.

### 2.1.6. Phân quyền theo lớp học phần

`SubjectMembershipService` bổ sung nghiệp vụ lớp học phần mà không thêm bảng SQL: chính sách lớp học phần được lưu bền vững ở sidecar JSON `.subject_memberships.json` đồng bộ bằng khóa tệp độc quyền `flock` và phép thế tệp nguyên tử `os.replace`. Mỗi môn có cờ `restricted` (mặc định `false` để tương thích hoàn toàn với học phần mở), cờ `allow_self_enroll`, danh sách `lecturer_ids` và danh sách `student_ids`. Tầng `DocumentRepository._accessible_query` loại trừ trực tiếp tập `blocked_subject_ids` ngay trong biểu thức SQL `WHERE`, nhờ đó phân trang và `X-Total-Count` chỉ đếm tài liệu được phép đọc. Quyền được tái kiểm tra ở mọi lượt mở tài liệu, gửi tin nhắn và tạo đề ôn tập; sinh viên không bao giờ nhìn thấy danh sách UUID của sinh viên khác trong phản hồi API.

## 2.2. Kiến trúc hệ thống, mô hình dữ liệu và đặc tả API

### 2.2.1. Kiến trúc tổng thể

Hệ thống gồm giao diện web, backend nghiệp vụ, lõi RAG và các kho dữ liệu. Backend tổ chức theo router, service và repository. Router nhận request và serialize response; service thực hiện quy tắc nghiệp vụ, điều phối và transaction; repository thực hiện truy vấn, ghi dữ liệu. Lõi RAG nhận các dependency qua constructor, không biết người dùng, role hoặc kết nối PostgreSQL. Business service tính danh sách `document_ids` hợp lệ rồi mới gọi lõi.

Các khả năng mở rộng như OCR tùy chọn, ngữ cảnh câu hỏi tiếp nối, truy xuất lai, xếp hạng lại, streaming và xử lý tài liệu nền đều được ghép quanh các interface lõi sẵn có. Chúng giữ nguyên tám bảng nghiệp vụ lõi, public interface và ranh giới quyền; các lượt thực nghiệm đã đóng băng không bị hồi tố theo thiết kế mới.

![Hình 2.1. Kiến trúc thành phần và trách nhiệm lưu trữ.](docs/thesis/figures/hinh-2-1-system-architecture.png)

Thiết kế này tạo hai ranh giới đáng chú ý. Thứ nhất, nhà cung cấp embedding và LLM được thay qua adapter, không làm router phụ thuộc trực tiếp một SDK cụ thể. Thứ hai, chỉ mục nghiên cứu tách khỏi Chroma của ứng dụng. Thử nhiều cấu hình không ghi đè chỉ mục đang phục vụ người dùng; kết quả nghiên cứu có thể gắn với đúng bản chụp dữ liệu thay vì phụ thuộc các PDF còn đang được quản lý trên giao diện.

Lõi điều phối trực tiếp bằng các class theo hợp đồng, không dùng LangChain.

### 2.2.2. Mô hình dữ liệu nghiệp vụ

PostgreSQL có mười lăm bảng, chia hai nhóm. Tám bảng nghiệp vụ lõi (Bảng 2.4, Hình 2.2) phục vụ tài khoản, danh mục, học liệu và hỏi đáp; bảy bảng học tập theo vai trò (mục 2.4.7, Hình 2.4) được thêm bằng hai migration riêng, chỉ tham chiếu tới bảng lõi và không đổi cột hoặc ràng buộc nào của chúng. Mỗi bản ghi dùng khóa chính UUID và thời điểm tạo theo UTC; những thực thể cần cập nhật có thêm `updated_at`. Các enum giữ nguyên giá trị đã thống nhất trong hợp đồng dự án. Bảng quản lý phiên bản migration của Alembic không được tính là một bảng nghiệp vụ bổ sung.

*Bảng 2.4. Vai trò các bảng nghiệp vụ lõi.*

| Bảng | Vai trò và ràng buộc thiết kế |
| --- | --- |
| `users` | Tài khoản, email duy nhất, password hash, role và trạng thái hoạt động |
| `majors` | Ngành học, mã ngành duy nhất |
| `subjects` | Môn thuộc một ngành; cặp mã môn và ngành duy nhất |
| `documents` | Người tải, môn tùy chọn, tệp gốc, dung lượng, visibility, trạng thái; SHA256 chống trùng và snapshot đoạn Word tại lúc lập chỉ mục |
| `document_chunks` | Text theo chunk, vị trí trang PDF hoặc đoạn Word, chunk index, chunk ID duy nhất và liên hệ vector |
| `conversations` | Chủ sở hữu, tiêu đề, scope và tài liệu hoặc môn phù hợp với scope |
| `messages` | Nội dung/vai trò `USER` hoặc `ASSISTANT`; phản hồi hữu ích/chưa hữu ích tùy chọn của chủ hội thoại |
| `message_sources` | Liên hệ message với tài liệu, chunk tùy chọn, trang và score |

![Hình 2.2. Quan hệ giữa tám bảng nghiệp vụ lõi; không biểu diễn vector như một cột SQL.](docs/thesis/figures/hinh-2-2-database-erd.png)

`documents` giữ tên file gốc để hiển thị nhưng tên file vật lý được tạo riêng. Đường dẫn lưu trữ không xuất hiện trong response công khai. `document_chunks` liên hệ với tài liệu bằng khóa ngoại và duy trì cặp `(document_id, chunk_index)` duy nhất. `message_sources` giữ trang và score để tái hiện nguồn trong lịch sử; nếu chunk bị xóa riêng, khóa ngoại chunk có thể thành null. Giao diện vì vậy phải xử lý trường hợp nguồn không còn văn bản thay vì thay bằng một chunk khác cùng thứ hạng.

Ràng buộc của `conversations` thể hiện sự khác nhau của scope. `SUBJECT` cần `subject_id` và không có `document_id`; cột tùy chọn `selected_document_ids` (migration `e9b42c1a8f31`) cho phép người học mặc định hỏi chung trên toàn bộ tài liệu `READY` của môn hoặc ghim một tập con tài liệu cụ thể ngay trong hội thoại mà không cần tạo bảng phụ. `DOCUMENT` hoặc `PRIVATE_DOCUMENT` cần `document_id`. Trường bắt buộc được kiểm tra cả ở schema và tầng dữ liệu phù hợp. Một hội thoại không thể mang nhãn “theo môn” nhưng lại bí mật sử dụng tài liệu của môn khác.

Khi người tải hoặc `ADMIN` cần điều chỉnh môn học hay phạm vi chia sẻ (`PRIVATE`, `SUBJECT`, `PUBLIC`) sau khi tải lên, `PATCH /api/v1/documents/{document_id}` chỉ cập nhật metadata trong PostgreSQL và giữ nguyên tệp gốc cùng toàn bộ vector đã lập chỉ mục trong Chroma, tránh chi phí nhúng lại. Xóa tài liệu phải đi qua `DocumentService` để điều phối SQL, file và vector. Khóa ngoại cascade xử lý các bản ghi con trong SQL, nhưng không thể tự xóa Chroma hoặc file. Hội thoại gắn trực tiếp với tài liệu bị xóa theo tài liệu; hội thoại theo môn vẫn tồn tại, trong khi nguồn thuộc tài liệu đã xóa không còn. Hành vi này cần được giải thích trong lịch sử để người dùng hiểu vì sao một nguồn cũ không mở lại được.

### 2.2.3. Hợp đồng đối tượng và các interface lõi

`DocumentPage` biểu diễn một trang có `document_id`, `document_name`, `page_number`, `text`. `DocumentChunk` bổ sung `chunk_id`, `chunk_index`; `RetrievedChunk` bổ sung `score`, `rank`. Các model này dùng chung trong pipeline để không phải chuyển qua nhiều kiểu nguồn không thống nhất. Số trang bắt đầu từ 1, chunk index từ 0, rank từ 1; text không được rỗng hoặc chỉ có khoảng trắng. Validation không âm thầm sửa nội dung văn bản hợp lệ.

`EmbeddingProvider` có ba thao tác: mã hóa danh sách tài liệu, mã hóa câu hỏi và đọc số chiều. `VectorStore` nhận chunk cùng embedding, tìm kiếm theo vector và danh sách tài liệu, xóa theo tài liệu hoặc làm rỗng collection. `Retriever.retrieve` nhận câu hỏi, Top K, tập ID và ngưỡng tùy chọn; nó không gọi LLM. `LLMProvider.generate` nhận system prompt, user prompt và trả văn bản. `RAGService.ask` điều phối hỏi đáp và giữ interface độc lập HTTP.

Các khả năng mới được ghép thêm quanh interface cũ: processor OCR sau loader, lexical search để hợp nhất thứ hạng và capability streaming native của provider. `RetrievedChunk.score` luôn là cosine thật; `rank` có thể mang thứ tự hợp nhất khi bật hybrid. Không dùng điểm BM25 hoặc RRF thay cosine trong cùng trường score.

Tên model Pydantic `DocumentChunk` tại `app.rag.schemas` và entity ORM tại `app.models.document_chunk` được giữ theo hợp đồng. Chúng đảm nhiệm hai vai trò khác nhau: trao đổi dữ liệu trong pipeline và ánh xạ dữ liệu SQL. Luận văn phân biệt bằng module và ngữ cảnh sử dụng; không tự đổi tên public interface để mô tả một kiến trúc khác mã thực tế.

### 2.2.4. Đặc tả API

Backend cung cấp 128 endpoint nghiệp vụ dưới tiền tố `/api/v1`, xác thực bằng Bearer JWT; chỉ đăng ký, đăng nhập, cấu hình đăng nhập Google và `/health` là công khai. Tài liệu OpenAPI được sinh tự động tại `/api/v1/docs`, còn danh mục đầy đủ được kiểm tra tự động và lưu trong `docs/API_INVENTORY.md`. Bảng 2.5 tóm tắt các nhóm endpoint.

*Bảng 2.5. Các nhóm API chính.*

| Nhóm | Số endpoint | Chức năng tiêu biểu |
| --- | ---: | --- |
| `/auth` | 21 | Đăng ký, đăng nhập mật khẩu/Google, ảnh đại diện, đổi mật khẩu, khôi phục tài khoản, đăng xuất mọi phiên |
| `/users` | 4 | Quản trị viên xem tài khoản, đổi vai trò và trạng thái |
| `/majors`, `/subjects` | 21 | Danh mục ngành, môn; đăng ký lớp học phần, phân công giảng viên, chính sách môn; môn phụ trách, thống kê lớp, câu hỏi ghim, nhóm lớp của môn |
| `/documents` | 13 | Tải lên, đổi phạm vi/môn học không lập chỉ mục lại, đếm theo trạng thái, liệt kê có tìm kiếm/phân trang, tải tệp gốc, xem trước, nội dung đoạn Word, thử lại, xóa |
| `/conversations` | 9 | Tạo, chọn tập tài liệu nguồn trong môn, đổi tên, xóa hội thoại; gửi câu hỏi (JSON hoặc SSE), phản hồi câu trả lời, tạo đề ôn tập |
| `/research` | 25 | Bộ câu hỏi có phiên bản, duyệt nhãn, chạy và đọc thực nghiệm, chấm điểm, xuất kết quả |
| `/study-sets`, `/study-attempts` | 23 | Thư viện bộ ôn tập, ngân hàng câu hỏi riêng theo môn, nhập/xuất Excel (`.xlsx`), AI viết lại từng câu, giao bản sao đa nhóm, hẹn giờ mở, giới hạn số lượt, lịch sử phiên bản, thùng rác; thống kê từng câu, xuất Word/Excel; ghi lượt làm và lịch ôn cách quãng |
| `/class-groups` | 3 | Đổi tên, xóa nhóm lớp và đặt danh sách học viên của nhóm |
| `/notebook` | 5 | Sổ tay trích dẫn: lưu, tìm, ghi chú, xóa nguồn đã lưu |
| `/operations`, `/admin`, `/audit-events` | 4 | Chỉ số vận hành, mức sử dụng theo môn, nhật ký thao tác dành cho ADMIN |

Quy ước phản hồi lỗi được thống nhất: 401 khi xác thực không hợp lệ, 403 khi vi phạm quyền, 404 khi tài nguyên không tồn tại hoặc không được phép thấy, 409 khi xung đột trạng thái, 429 khi vượt hạn mức (kèm `Retry-After`). Danh sách có phân trang trả tổng số bản ghi qua header `X-Total-Count`, tính sau khi áp dụng quyền.

## 2.3. Thiết kế quy trình xử lý học liệu, chia đoạn theo đề mục và truy xuất ngữ cảnh

### 2.3.1. Tiếp nhận tài liệu và trạng thái xử lý

Tài liệu tiếp tục dùng đúng bốn trạng thái `UPLOADED`, `PROCESSING`, `READY`, `FAILED`. Khi bật worker nền, `POST /api/v1/documents` trả HTTP 201 sau khi lưu PDF và metadata với giai đoạn `QUEUED`; phản hồi này xác nhận tiếp nhận, còn máy chủ tiếp tục lập chỉ mục. Chỉ tài liệu `READY` mới được dùng làm ngữ cảnh khi gửi câu hỏi. Client đọc `processing_status` và metadata tiến độ thay vì coi HTTP 201 là xử lý đã hoàn tất. Những lỗi như không trích xuất được text hợp lệ, provider embedding lỗi hoặc kho vector không ghi được phải được phản ánh bằng trạng thái tương ứng.

Migration `67ad48c12ef0` bổ sung ba cột vào `documents`: `processing_stage`, `processing_error` và `processing_attempts`. Giai đoạn và lỗi có thể null; số lần xử lý không âm, mặc định 0. Không thêm enum trạng thái, bảng job hoặc bảng nghiệp vụ thứ chín. Các giai đoạn như dọn dữ liệu dở, đọc PDF, OCR khi bật, chuẩn hóa, chia đoạn, embedding và lưu được báo khi bước thật bắt đầu; giao diện hiển thị nhãn ngắn, số lần xử lý và thông báo lỗi an toàn, không ước lượng phần trăm. Tài liệu `READY` cũ giữ nguyên, không bị reindex hoặc gán tiến độ giả.

Worker xử lý tuần tự bằng session SQL độc lập với request và chỉ tải model khi có việc. Khi khởi động lại, nó đọc các bản ghi `UPLOADED` hoặc `PROCESSING`, dọn vector/chunk chưa hoàn chỉnh rồi xây lại từ PDF gốc; không tự xử lý lại `FAILED`. Người tải hoặc `ADMIN` có thể yêu cầu `POST /api/v1/documents/{document_id}/retry` cho tài liệu `FAILED`; phản hồi HTTP 200 đưa tài liệu trở về hàng đợi. Khóa trên filesystem phối hợp worker, retry và xóa; thao tác xung đột trả lỗi có kiểm soát. Đây là mô hình một coordinator cục bộ dùng chung SQL và storage, chưa phải hàng đợi phân tán cho nhiều máy.

Giao diện theo dõi các ID đang xử lý ngay cả khi người dùng đổi bộ lọc trạng thái, cập nhật từng tài liệu và giữ dòng hiện có khi lỗi mạng tạm thời. Polling giới hạn số request đồng thời, bỏ phản hồi cũ, dừng với tài liệu đã kết thúc hoặc không còn quyền truy cập, khi ẩn tab và khi rời trang. Nút hỏi đáp chỉ được mở ở `READY`; điều kiện này vẫn được backend kiểm tra lại.

### 2.3.2. Trích xuất, chia đoạn và lập chỉ mục

Loader kiểm tra đường dẫn và định dạng thật, đọc từng trang bằng PyMuPDF rồi bỏ trang không có text. Cleaner chuẩn hóa khoảng trắng mà giữ dấu tiếng Việt, số, dấu câu và nội dung học thuật. Chunker ưu tiên ranh giới đoạn, sau đó ranh giới câu, cuối cùng mới cắt theo chiều dài. Chunk không đi qua hai trang; overlap chỉ nằm trong cùng trang. Chunk ID dùng UUID5 từ metadata và text để cùng đầu vào, thứ tự và tham số tạo cùng định danh.

`PDFOCRProcessor` tùy chọn nằm giữa loader và cleaner, không thay đổi hành vi `PDFDocumentLoader`. Nó đọc lại trang scan hoặc ảnh để bổ sung chữ nhận dạng, giữ text gốc và số trang vật lý. Tài nguyên cục bộ `vie+eng` được chuẩn bị bằng `backend/scripts/setup_ocr.py` theo [hướng dẫn OCR](docs/OCR_SETUP.md). `OCR_ENABLED=false` là mặc định mã nguồn; bật lên chỉ áp dụng upload mới, không reindex tài liệu cũ hoặc sửa corpus nghiên cứu. OCR không xác nhận các ký tự nhận dạng là đúng và không hiểu quan hệ trong hình ảnh.

`DocumentIndexingService` gọi loader, processor OCR nếu có, cleaner, chunker, embedding rồi vector store. Tầng nghiệp vụ dùng `IndexingVectorStore` quan sát các chunk thực đã ghi để lưu metadata SQL và duy trì tên tài liệu gốc. Số lượng, số chiều và tính hữu hạn của vector được kiểm tra trước khi ghi. Cơ chế upsert tránh nhân bản cùng chunk ID, nhưng đổi nội dung hoặc cấu hình có thể sinh ID mới; lập lại chỉ mục cần xóa dữ liệu cũ có kiểm soát thay vì giả định upsert tự dọn mọi phiên bản.

SQL, file và Chroma không có distributed transaction. Thiết kế dùng compensation, trạng thái lỗi và phục hồi hàng đợi từ PDF gốc để xử lý thất bại qua nhiều kho. Điều này giảm khả năng để lại tài liệu trông như sẵn sàng khi chưa hoàn chỉnh, nhưng không tương đương cam kết nguyên tử khi process bị dừng ở bất kỳ thời điểm nào. Nhật ký, kiểm tra trạng thái và sao lưu offline khi mọi writer đã dừng vẫn cần khi vận hành; khóa cục bộ không thay thế quy trình phục hồi được kiểm chứng.

### 2.3.3. Nguồn Word và chống tải trùng

Tệp DOCX được đọc trực tiếp từ XML theo thứ tự đoạn và hàng bảng; ảnh raster nhúng được OCR khi cấu hình bật. DOC nhị phân xuất văn bản UTF-8 tạm qua LibreOffice. Cả hai luồng giữ nguyên tệp gốc và không chuyển Word thành PDF. Field `page_number` trong các domain object giữ nguyên interface nhưng mang số đoạn logic đối với Word; mọi nơi trình bày phải ghi Đoạn/Segment. PDF tiếp tục mang nghĩa trang vật lý.

Snapshot đoạn Word được lưu cùng transaction hoàn tất lập chỉ mục trong `documents.word_source_segments`. Khi mở nguồn, server trả đúng đoạn đã dùng, kiểm tra quyền và tính toàn vẹn tệp, không chạy lại OCR theo cấu hình mới. Tài liệu cũ chưa có snapshot dùng cách đọc native-only cũ để tránh dịch số đoạn. Snapshot chỉ lưu văn bản trong cơ sở dữ liệu nghiệp vụ đã có, không tạo thêm bảng hoặc sửa bản gốc.

Chống trùng sử dụng SHA256 nội dung cùng tên gốc trong phạm vi cùng người tải, visibility và môn. Khóa tải theo tài khoản ngăn hai request đồng thời tạo bản sao; tệp gốc được kiểm tra lại trước khi tái sử dụng. Upload mới trả HTTP 201; dùng lại tài liệu trả 200 và `reused=true`, không đổi trạng thái, tính lại quota hoặc tự xử lý lại tài liệu lỗi. Tệp cùng nội dung nhưng khác tên được lưu riêng để giữ đúng tên mới, có tính quota. Hash nội bộ không trả về cho trình duyệt và không dò trùng giữa các tài khoản. Đây là chống trùng nội dung trong một phạm vi, không phải giao dịch phân tán nhiều máy.

### 2.3.4. Ngữ cảnh đề mục và truy xuất hai giai đoạn

Module `heading_context.py` nhận diện phân cấp chương/mục của giáo trình tiếng Việt và tiếng Anh (hoặc cây XML `heading_path` từ `WordStructureSidecar`), gắn tiền tố `[Đề mục: Chương > Mục]` vào các trang/đoạn kế thừa trong lúc lập chỉ mục mà giữ nguyên `word_source_pages` đóng băng để không làm lệch vị trí trích dẫn. Sau bước truy xuất ứng viên (`Vector + BM25 + RRF`), tầng `Reranker` (`HybridAcademicReranker` cục bộ không cần mạng hoặc `CrossEncoderReranker` thần kinh tải lười) chấm điểm cặp câu hỏi – đoạn văn theo độ phủ IDF của thuật ngữ chuyên môn, cụm từ liền kề, mã lệnh kỹ thuật và sự khớp đề mục, cập nhật lại thứ tự `rank` trước khi chọn ngữ cảnh mà vẫn bảo toàn giá trị tương đồng cosine gốc trong `RetrievedChunk.score`.

Đối với câu hỏi cụ thể, service lấy thêm ứng viên với số lượng mặc định gấp ba Top K và tối đa 60. Bước chọn ngữ cảnh giảm đoạn chỉ có tiêu đề hoặc lời cảm ơn, giảm trùng lặp và ưu tiên phân bố trên những trang có nội dung. Đây là heuristic được cài đặt để cải thiện đầu vào sinh, không phải mô hình reranker đã huấn luyện. Điểm xếp nội bộ không ghi đè cosine score của nguồn.

`RAG_HYBRID_ENABLED` và `RAG_RERANKER_ENABLED` điều khiển hai giai đoạn này. Khi bật truy xuất lai, BM25 cục bộ chỉ tìm trong các tài liệu được phép, giới hạn mặc định 5.000 đoạn và trả lỗi khi vượt thay vì tìm trên một corpus thiếu. Thẻ nguồn và lịch sử vẫn sắp theo cosine để người đọc đối chiếu. Mức đóng góp của từng giai đoạn được đo riêng trong Chương 4.

## 2.4. Thiết kế luồng hỏi đáp, tóm tắt, định vị nguồn đối chiếu và nhật ký thực nghiệm

### 2.4.1. Luồng hỏi đáp và kiểm soát ngữ cảnh

![Hình 2.3. Trình tự hỏi đáp; lỗi provider hoặc nguồn không hợp lệ làm lượt lưu bị hủy.](docs/thesis/figures/hinh-2-3-question-answer-sequence.png)

Hình 2.3 thể hiện đường đi lõi của phản hồi JSON. Trước truy xuất, sau kiểm tra ownership, `ChatService` nhận diện một số câu tiếp nối bằng quy tắc xác định và bổ sung chủ đề từ USER cùng hội thoại, mặc định tối đa ba câu/2.000 ký tự lịch sử. Không gọi LLM viết lại hoặc dùng ASSISTANT làm evidence; message lưu nội dung câu hỏi gốc. Cơ chế bật mặc định bằng `RAG_FOLLOWUP_ENABLED`, chưa phải giải quyết đồng tham chiếu ngữ nghĩa đầy đủ.

Context QA mặc định tối đa 20.000 ký tự; nếu chạm giới hạn, đoạn cuối có thể bị cắt. Prompt dùng JSON giữ Unicode, tách chỉ dẫn với text được coi là dữ liệu không đáng tin cậy. LLM nhận câu hỏi (có thể bổ sung chủ đề USER theo quy tắc) và bằng chứng tài liệu; lịch sử không được coi là bằng chứng. Nếu không có bằng chứng sau lọc, hệ thống trả câu từ chối chuẩn và không gọi LLM. Khi LLM trả đúng câu đó, nguồn cũng rỗng để tránh gợi ý rằng có bằng chứng hỗ trợ một nội dung chưa được trả lời.

Backend chỉ nhận liên kết nguồn có chunk ID thuộc context đã gửi. Với câu QA chưa có citation theo hành vi tương thích, context được dùng làm danh sách nguồn dự phòng; do đó không được diễn giải mọi source card là một trích dẫn được mô hình gắn rõ trong câu. Với yêu cầu tóm tắt, citation bắt buộc, phải bao phủ từng tài liệu và không vượt hạn mức. Nguồn ngoài phạm vi hoặc bị bịa làm phát sinh lỗi trước khi lưu lịch sử.

`RAG_REQUIRE_CITATIONS=false` giữ hành vi QA tương thích trên; bật lên sẽ từ chối câu trả lời QA có nội dung mà thiếu citation rõ. Response tính `evidence_status` mà không thêm bảng DB: `CITED` chỉ khi mọi nguồn trả về đều được dẫn rõ hợp lệ; `RETRIEVED_ONLY` khi có nguồn nhưng không đạt; `NO_SOURCES` khi không nguồn. Đây là ràng buộc cấu trúc, chưa đánh giá nguồn có hỗ trợ từng khẳng định hay không.

Streaming dùng delta Gemini native qua capability bổ sung, giữ `LLMProvider.generate`. Cùng `POST /api/v1/conversations/{conversation_id}/messages` nhận `Accept: text/event-stream`; provider không hỗ trợ hoặc tắt `RAG_STREAMING_ENABLED` trả JSON. Streaming bật mặc định mã nguồn. Quyền tài liệu được kiểm tra lại trước delta; text chỉ là bản tạm tới khi kiểm tra nguồn và lưu hoàn chỉnh. Lỗi/hủy trước commit rollback cặp message. Sau dừng hoặc mất kết nối, frontend đối chiếu lịch sử vì server có thể đã commit, giữ câu hỏi và không tự gửi lại POST.

### 2.4.2. Tóm tắt tài liệu dài

Nhận diện yêu cầu tổng quan toàn tài liệu là bước deterministic. Câu “tóm tắt nội dung chính của tài liệu” đi theo luồng tổng quan; câu hỏi tóm tắt một khái niệm cụ thể vẫn đi theo QA. Luồng tổng quan lấy thêm một ứng viên vượt giới hạn để phát hiện corpus quá lớn, không dùng ngưỡng cosine loại các trang ít giống câu hỏi chung. Sau khi bỏ nội dung chỉ gồm số hoặc lời kết rõ ràng, service sắp theo tài liệu, trang và chunk.

Triển khai mới mặc định giới hạn 1.000 chunks, 200.000 ký tự text toàn phạm vi và 30 nguồn khác nhau. Đầu vào tối đa 40.000 ký tự tiếp tục dùng một lượt sinh; phần dài hơn được chia theo nhóm trang, mặc định 12.000 ký tự mỗi nhóm, tối đa 20 nhóm, rồi tổng hợp. Có thể chọn khoảng trang PDF bao gồm cả trang đầu và trang cuối. Nếu corpus vượt ngân sách hoặc số tài liệu không thể vừa ngân sách nguồn, hệ thống báo giới hạn thay vì âm thầm bỏ phần còn lại. Đầu ra được kiểm tra định danh nguồn ở từng bước; bản tổng hợp phải giữ nguồn thuộc context gốc, mục riêng cho mỗi PDF và công bố phạm vi văn bản đã dùng. Các bước nhóm được giữ nội bộ khi streaming để không ghép bản nháp trung gian vào câu trả lời cuối.

Ngân sách mới được ghi bằng policy `scoped-summary-and-context-v4` khi bật khả năng phân cấp. Snapshot lịch sử không có các trường mới khôi phục giới hạn cũ, trong đó ngưỡng 40.000 ký tự cũng là tổng ngân sách; không tự chuyển các lượt V1 đã cố định sang pipeline mới. Cụm “toàn tài liệu” trên giao diện tiếp tục chỉ phần text đã lập chỉ mục, gồm OCR nếu upload đã được xử lý; hình ảnh hoặc phần chưa nhận dạng có thể còn thiếu. Đây là giới hạn theo ký tự của ứng dụng, không phải một phép đo số token hay cam kết độ đầy đủ ngữ nghĩa của bản tóm tắt.

### 2.4.3. Trình bày và định vị nguồn đối chiếu

Giao diện render Markdown có tiêu đề, danh sách, bảng và code; HTML tùy ý và ảnh từ xa bị loại. Chunk ID là khóa liên hệ bền vững giữa liên kết và danh sách nguồn, không dùng hạng 1, 2, 3 làm danh tính. Nhãn trang lấy từ metadata backend. Khi mở nguồn, giao diện gọi API PDF có Bearer token, tạo blob URL để hiển thị và thu hồi URL khi hết sử dụng. Cách này giữ kiểm tra quyền tại server trong khi vẫn cho phép đối chiếu ngay trong luồng đọc câu trả lời.

Delta streaming chỉ hiển thị text tạm, chưa render Markdown hoặc liên kết; kết quả hoàn tất mới dùng thành phần trình bày trên. Thẻ nguồn và lịch sử sắp theo cosine để đối chiếu, kể cả khi truy xuất bật hybrid; thứ tự này không đại diện cho thứ hạng retrieval thô.

Tài liệu và lịch sử có tìm kiếm, bộ lọc và phân trang phía server; tổng số dòng chỉ tính dữ liệu người dùng được phép đọc. Hội thoại có thể đổi tiêu đề và xuất Markdown/JSON qua kiểm tra ownership. Trong chat, PDF mở cạnh câu trả lời ở màn hình lớn hoặc trong hộp xem trên mobile. Trình đọc nhận blob qua API có xác thực, giữ số trang vật lý, hủy tải cũ khi đổi nguồn và thu hồi URL khi đóng. Chỉ tô sáng khi văn bản tham chiếu khớp thực với text của PDF; trường hợp không khớp, nhiều vị trí khớp hoặc trang scan được giải thích thay vì đoán vùng nguồn. Tô sáng là hỗ trợ định vị, không xác nhận nội dung câu trả lời đúng.

### 2.4.4. Ôn tập chủ động và phản hồi người học

Luồng `POST /api/v1/conversations/{conversation_id}/quiz` tái sử dụng chính cơ chế kiểm tra quyền phạm vi của hội thoại, trích chọn các đoạn văn giàu thông tin (loại bỏ mục lục/lời cảm ơn), yêu cầu LLM sinh cấu trúc JSON gồm câu hỏi, 4 lựa chọn, đáp án đúng, lời giải thích và `source_chunk_id`. Bộ kiểm chứng hậu kỳ đối chiếu từng `source_chunk_id` với tập ngữ cảnh thực đã cấp (cho phép tối đa một lượt sửa định dạng nếu thiếu nguồn) trước khi trả về giao diện. Trên trình duyệt, khung đối chiếu bằng chứng song song cho phép kéo thanh chia tỷ lệ màn hình (`32%–62%`), chuyển nhanh giữa các nguồn trích dẫn và chuyển giữa chế độ làm bài trắc nghiệm chấm điểm tức thời với chế độ thẻ ghi nhớ 3D (*3D Flip Flashcards*).

Phản hồi được lưu bằng các cột nullable trên `messages`. Chỉ chủ hội thoại còn quyền đọc phạm vi được đánh dấu câu ASSISTANT; có thể sửa/gỡ. Ý kiến hữu ích/chưa hữu ích và lý do tùy chọn không sửa câu trả lời, nguồn hoặc nhãn chuẩn. Chúng là tín hiệu sử dụng, không phải phép đo correctness hoặc đánh giá chuyên gia.

### 2.4.5. Không gian thực nghiệm và nhật ký nghiên cứu

Không gian nghiên cứu lưu dataset có revision và các lượt `RETRIEVAL`, `GENERATION`, `OUT_OF_SCOPE`. Một lượt sinh phải tham chiếu lượt truy xuất hoàn tất, cùng phiên bản dataset và cấu hình đã chọn. Snapshot giữ PDF, nhãn, hash và cấu hình; model, policy và giới hạn xử lý được ghi vào manifest. Trạng thái `PENDING`, `RUNNING`, `COMPLETED`, `FAILED` phân biệt việc đã xếp hàng với việc đo xong. Đây là cơ sở kỹ thuật cho thiết kế thực nghiệm ở Chương 4, chưa phải bảo đảm rằng nhãn hoặc điểm thủ công đã được xác nhận độc lập.

ADMIN ghi nhận quyết định cho từng câu bằng một sidecar riêng, không thêm cột vào CSV tám trường. Bản ghi ràng buộc revision, SHA256 của bytes CSV xuất ra, SHA256 PDF và số trang nguồn; danh tính và thời điểm lấy từ phiên đăng nhập và server. Mỗi lần lưu kiểm tra revision để tránh ghi đè quyết định mới hơn. Chỉ khi mọi câu của cùng phiên bản hợp lệ đã được xác nhận, trạng thái mới là `APPROVED`; thay nhãn hoặc nguồn không kế thừa phê duyệt cũ. Trạng thái này thể hiện tài khoản đã chủ động xác nhận, không tự chứng minh người duyệt là chuyên gia hoặc độc lập với người soạn.

Công cụ đối chứng giữ cùng dataset, PDF, embedding, chỉ mục và cấu hình, chỉ thay chế độ vector hoặc hybrid. Mỗi câu được chạy theo cặp với thứ tự luân phiên; thời gian đo bao quanh `Retriever.retrieve`, không bao gồm xây chỉ mục và không có bước warm-up riêng. Báo cáo phân biệt Hit/MRR của câu trong phạm vi với ứng viên trả về cho câu ngoài phạm vi. Web chỉ kiểm tra cấu trúc, hash nội bộ và tính lại chỉ số từ bundle được nhập; nhãn `IMPORTED_UNVERIFIED` không chứng nhận lượt chạy đó thực sự đã xảy ra. Không dùng báo cáo nhập như một kết quả nghiên cứu đã được duyệt.

### 2.4.6. Hạn mức sử dụng và quan sát vận hành

Hạn mức lượt hỏi, lượt tóm tắt, số PDF và dung lượng thuộc tài khoản được kiểm tra ở service. Bộ đếm nằm trong ledger file riêng, dùng file lock, đọc có validation và thay file nguyên tử; dữ liệu lỗi chặn tác vụ thay vì tự cấp lại hạn mức. Khóa tác vụ chat chỉ được nhả khi cả phản hồi và worker sinh native đã kết thúc; dừng nhận trên trình duyệt không được mở thêm lượt song song trong khi provider cũ còn xử lý. Session SQL được rollback và giải phóng sớm khi dừng. Cơ chế dùng chung storage cục bộ và một backend/coordinator, không phải điều phối quota phân tán hoặc hệ thống tính cước provider.

Telemetry ghi route template, trạng thái HTTP, thời gian và request ID; không ghi câu hỏi, đáp án, token hoặc đường dẫn chứa định danh người dùng vào bộ chỉ số. p50/p95 chỉ tính trên cửa sổ mẫu có giới hạn và số liệu reset khi process khởi động lại. Theo dõi đến body cuối phân biệt phản hồi hoàn tất với stream bị gián đoạn; lỗi trước headers được trả an toàn và vẫn có request ID. Những số liệu này hỗ trợ chẩn đoán, chưa phải phép đo tải cực đại, chất lượng RAG hoặc ngân sách sử dụng thực tế của nhà cung cấp.

### 2.4.7. Tính năng học tập theo vai trò, nhóm lớp và nhật ký thao tác

Để giảng viên không chỉ dùng hệ thống như một người học, các tính năng theo vai trò được lưu trong bảy bảng riêng (Hình 2.4). Chúng là dữ liệu quan hệ thật: cần khóa ngoại, xóa dây chuyền và truy vấn tổng hợp, nên không đặt vào sidecar JSON như chính sách lớp học phần. Migration `1c7e4b92d5a0` tạo năm bảng đầu tiên; migration `7d2e9a41c3b8` thêm hai bảng nhóm lớp và các cột nullable cho bộ ôn tập có giờ, hạn và đáp án từng câu; migration `f31c84b76dae` bổ sung các cột `kind` (`set`, `bank`, `version`), `version_of`, `opens_at`, `attempt_limit` và `deleted_at` ngay trên `study_sets` để hỗ trợ ngân hàng câu hỏi độc lập, lịch sử phiên bản, hẹn giờ mở bài, giới hạn số lượt làm và thùng rác khôi phục mà vẫn giữ đúng tổng cộng 15 bảng SQL (tám bảng lõi và bảy bảng học tập).

![Hình 2.4. Bảy bảng học tập theo vai trò và khóa ngoại tới bảng lõi.](docs/thesis/figures/hinh-2-4-learning-tables.png)

`study_sets` giữ danh sách câu hỏi dạng JSON cùng nguồn trang của từng câu; service từ chối câu trích từ tài liệu `PRIVATE`, từ tài liệu của môn khác hoặc trỏ tới trang/đoạn vượt quá số đã lập chỉ mục, nên một bộ ôn tập phát hành cho lớp không làm lộ tài liệu cá nhân. Bản nháp chỉ người quản lý môn thấy; người học thấy bộ đã phát hành nếu đọc được nội dung môn. `study_attempts` lưu điểm và các câu làm sai của từng lượt; khi bộ ôn tập bị xóa, khóa ngoại về `NULL` để lịch sử học của người học không mất. `saved_citations` chụp lại tên tài liệu, trang, đoạn trích và câu hỏi gốc tại lúc lưu; ràng buộc duy nhất `(user_id, message_source_id)` chặn lưu trùng, và xóa hội thoại sẽ xóa các mục liên quan. `pinned_questions` là danh sách có thứ tự, thay toàn bộ trong một transaction.

`class_groups` chia học viên của một môn thành các nhóm, tên nhóm duy nhất trong môn; `class_group_members` chỉ nhận tài khoản `STUDENT` đang hoạt động và được học môn đó. Một bộ ôn tập giao cho nhóm chỉ thành viên nhóm và người quản lý môn thấy; xóa nhóm đưa bộ về phạm vi cả môn. Bộ ôn tập có thể đặt thời gian làm bài (1–180 phút) và hạn hoàn thành. Khi đó mỗi lượt làm gửi đáp án từng câu (`answers`); server chấm lại điểm từ chính bộ ôn tập thay vì tin số do trình duyệt gửi, ghi thời gian làm và đánh dấu `late` khi nộp sau hạn. Từ cùng dữ liệu này, hai chức năng được tính khi đọc mà không cần bảng riêng. Thứ nhất là kết quả từng câu cho giảng viên: chỉ lấy lượt làm đầu tiên của mỗi học viên để lượt luyện lại không làm đẹp số liệu, rồi đếm tỉ lệ đúng và số lần chọn từng phương án, không trả định danh người làm. Thứ hai là lịch ôn lại ngắt quãng cho học viên theo kiểu hộp Leitner: câu sai về hộp đầu và đến hạn ngay, mỗi lần đúng lên một hộp với khoảng chờ 1, 3 rồi 7 ngày, đúng bốn lần liên tiếp thì coi là đã nhớ chắc.

Thống kê lớp được tính khi đọc, không lưu thêm bảng: chỉ đếm hội thoại của tài khoản `STUDENT` trong môn hoặc trên tài liệu của môn, nên câu hỏi thử của giảng viên không làm lệch số liệu. Từ khóa được rút từ các cặp âm tiết liền kề sau khi bỏ hư từ và câu mẫu, ưu tiên cặp xuất hiện nhiều hơn khi hai cặp chồng lấn ("tóm tắt nội dung" tách thành "tóm tắt" và "nội dung", không thành "tắt nội"). Nội dung câu hỏi chỉ được trả khi ít nhất ba người học đã hỏi trong khoảng thời gian được chọn; dưới ngưỡng này giao diện chỉ hiện số liệu đếm, để giảng viên không nhận ra một người học qua câu hỏi của họ.

`audit_events` ghi các thao tác quản trị sau khi service đã commit: tải lên, xử lý lại, xóa tài liệu chia sẻ; đổi vai trò, khóa tài khoản; tạo, sửa, xóa ngành và môn; đổi quyền truy cập môn; câu hỏi ghim và bộ ôn tập. Tài liệu riêng tư của người học không được ghi. Ghi nhật ký lỗi chỉ được ghi log và rollback, không hoàn tác thao tác đã thành công. Tên và vai trò người thực hiện được chụp lại, nên nhật ký vẫn đọc được khi tài khoản đổi vai trò về sau.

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

# CHƯƠNG 4. THỰC NGHIỆM, ĐÁNH GIÁ VÀ HƯỚNG PHÁT TRIỂN

Chương này trình bày học liệu và bộ câu hỏi thực nghiệm, kết quả đối chứng các chiến lược truy xuất, đánh giá câu trả lời do LLM sinh và hành vi từ chối câu hỏi ngoài phạm vi, sau đó thảo luận ý nghĩa, hạn chế và hướng phát triển. Mọi số liệu trong chương được lấy từ tệp kết quả đã lưu trong `docs/research/`, có hash đối chiếu.

## 4.1. Xây dựng học liệu, bộ câu hỏi dev/test, nguồn chuẩn và cấu hình tái lập phép đo

### 4.1.1. Mục tiêu và thiết kế thực nghiệm

Thực nghiệm trả lời hai câu hỏi tách biệt: bộ truy xuất có đưa đúng tài liệu, đúng trang vào Top K hay không; và câu trả lời do LLM sinh có trích đúng nguồn, từ chối đúng câu ngoài phạm vi hay không. Kết quả của câu hỏi thứ nhất không tự trả lời câu hỏi thứ hai. Bộ đo truy xuất gọi `Retriever`, không gọi LLM và không dùng đáp án tham chiếu làm ngữ cảnh.

Thiết kế là nghiên cứu trường hợp trên hai PDF của một môn học, được thực hiện qua hai đợt. Đợt V1 đo truy xuất vector thuần với bốn cấu hình chia đoạn. Đợt V2 đối chứng bốn chiến lược truy xuất (Vector, BM25, Hybrid RRF, Hybrid + Reranker) và chạy đầy đủ bước sinh câu trả lời với LLM. Bộ phát triển gồm 15 câu dùng để quan sát cấu hình; bộ kiểm định gồm 30 câu trên cùng hai tài liệu, được cố định trước khi chạy V1. Không có câu hỏi trùng sau chuẩn hóa hoa/thường và khoảng trắng; 24 trang nguồn chuẩn của bộ kiểm định không trùng các trang chuẩn của bộ phát triển. Đây là tách câu hỏi và trang chuẩn trong cùng corpus, chưa phải kiểm định trên tài liệu hay môn học chưa từng thấy.

Cấu hình 500 ký tự, overlap 100, Top K = 5 được giữ làm cấu hình cơ sở trước khi xem kết quả kiểm định V1. Quy tắc lựa chọn cùng hash mã nguồn, tài liệu, cấu hình được ghi trong `study_protocol.json`; bộ câu hỏi kiểm định được ghi hash trong `holdout_freeze.json`.

### 4.1.2. Corpus và bộ câu hỏi

Corpus gồm hai tập slide môn Máy chủ mạng. Tài liệu Chương 1 có 44 trang PDF, Chương 2 có 73 trang; tổng cộng 117 trang vật lý. PyMuPDF trích xuất được văn bản từ 104 trang (44 và 60 trang tương ứng); các trang không có văn bản không được OCR trong thực nghiệm. Sau làm sạch, cấu hình 500/100 tạo 115 đoạn (44 và 71 đoạn). Số trang luôn tính từ 1 theo vị trí trang PDF, không theo số slide in trong nội dung.

*Bảng 4.1. Cấu trúc hai bộ câu hỏi.*

| Tập | Tổng câu | Trong phạm vi | Ngoài phạm vi | Mục đích |
| --- | ---: | ---: | ---: | --- |
| Phát triển | 15 | 12 | 3 | Quan sát cấu hình và cố định cơ sở |
| Kiểm định | 30 | 24 | 6 | Đánh giá sau khi cố định cấu hình |

Bộ kiểm định có sáu câu cho mỗi loại `FACTUAL`, `DEFINITION`, `COMPARISON`, `SYNTHESIS`, `OUT_OF_SCOPE`. Trong 24 câu có nguồn chuẩn, 10 câu thuộc tài liệu Chương 1 và 14 câu thuộc tài liệu Chương 2. Mỗi câu có một tài liệu và một trang chuẩn; câu ngoài phạm vi để trống nguồn chuẩn. Với câu so sánh hoặc tổng hợp, đáp án được giới hạn ở nội dung đối chiếu được trên trang đã ghi. Cách thiết kế này cho phép chấm tự động nhưng chưa biểu diễn đầy đủ bài toán cần kết hợp nhiều trang.

Bộ câu hỏi dùng định dạng tám cột: `question_id`, `question`, `reference_answer`, `expected_document_id`, `expected_document_name`, `expected_page_number`, `question_type`, `notes`. UUID tài liệu lấy từ ứng dụng web, không suy ra từ tên tệp; phép chấm dùng UUID và trang. `reference_answer` là nhãn đối chiếu, không bao giờ được đưa vào ngữ cảnh của LLM.

Bộ câu hỏi và đáp án được xây dựng với sự hỗ trợ của trợ lý AI, có đọc và đối chiếu văn bản nguồn; hồ sơ đối chiếu nằm trong `holdout_source_review.json`. Chưa có người đánh giá độc lập phê duyệt nhãn. Vì vậy, đây là bộ nhãn đã đối chiếu nguồn, chưa phải bộ chuẩn do chuyên gia thẩm định.

### 4.1.3. Hiệu chỉnh nhãn từ V1 sang V2

Rà soát lại PDF gốc sau đợt V1 phát hiện ảnh ở tài liệu Chương 1, trang 4 có ghi VLAN 20 cho Nhân sự, VLAN 30 cho Kế toán và VLAN 100 cho khách, trong khi lớp văn bản của trang không chứa các nhãn này. Câu TEST027 của V1 hỏi đồng thời VLAN, subnet và gateway nên có một phần trả lời được; bản V2 chỉ hỏi subnet và gateway IPv4 cụ thể, vốn không có trong tài liệu. TEST010 được diễn đạt lại để không gán thiết bị CPE về phía nhà cung cấp. TEST030 giữ nguyên câu hỏi, ghi chú rằng ảnh debug có `dscp 0` nhưng không có chính sách QoS EF được hỏi.

V2 là hiệu chỉnh sau thực nghiệm, nên không phải một bộ kiểm định độc lập mới. Kết quả V1 được giữ nguyên làm mốc lịch sử; V2 có snapshot, revision và lượt đo riêng. Trường hợp này cũng cho thấy bỏ sót thông tin trong ảnh có thể xảy ra ngay trên trang có nhiều văn bản, không chỉ trên trang scan.

### 4.1.4. Cấu hình đo và khả năng tái lập

Embedding dùng `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (snapshot `e8f8c211226b894fcb81acc59f3b34ba3efd5f42`), batch 32, vector chuẩn hóa 384 chiều. Môi trường đo là Python 3.12.11 trên macOS ARM64; danh sách phiên bản thư viện quan sát được nằm trong `requirements-observed.txt`. Đợt V1 dùng bốn cấu hình ở Bảng 4.2.

*Bảng 4.2. Các cấu hình chia đoạn của đợt V1.*

| Mã cấu hình | Kích thước đoạn (ký tự) | Overlap (ký tự) | Top K |
| --- | ---: | ---: | ---: |
| exp_001 | 300 | 50 | 3 |
| exp_002 — cơ sở | 500 | 100 | 5 |
| exp_003 | 800 | 100 | 5 |
| exp_004 | 1000 | 100 | 5 |

Các cấu hình thay đồng thời nhiều yếu tố; riêng exp_001 có K và overlap khác, nên không diễn giải mọi chênh lệch là tác động riêng của kích thước đoạn. MRR được giới hạn bởi Top K của lượt chạy; Hit@5 của K = 3 không xác định và được để trống. Độ trễ V1 gồm thời gian mã hóa câu hỏi và tìm kiếm, có thể chứa ảnh hưởng khởi tạo lạnh.

Đợt V2 dùng `RetrievalComparisonV2Runner`: mã hóa một lần 115 đoạn từ đúng hai PDF gốc ở chế độ ngoại tuyến, rồi chạy luân phiên các chiến lược với Top K = 5, mỗi nhánh lấy 20 ứng viên, RRF $k=60$, ba lượt lặp. Độ trễ V2 là tìm kiếm cosine chính xác trong bộ nhớ cộng BM25 cục bộ và mã hóa câu hỏi, không gồm I/O của Chroma hay thời gian sinh.

Hồ sơ tái lập gồm giao thức gốc, phụ lục đổi model, bản đóng băng CSV, môi trường quan sát, kết quả từng câu, bảng tổng hợp và manifest hash. Gói xuất chỉ nhận các lượt đã hoàn tất và kiểm tra hash đầu vào. PDF gốc và khóa API không nằm trong gói mã nguồn nộp, nên người tái lập cần có quyền với học liệu, tự chuẩn bị cấu hình và đối chiếu hash tài liệu trước khi chạy. Tệp `embedding_observed_fingerprint.json` ghi hash các tệp cache model quan sát sau thời điểm đo; tệp này giúp kiểm tra môi trường hiện tại nhưng không chứng minh các byte đó đã được chốt trước khi đo.

## 4.2. Thực nghiệm đối chứng truy xuất và phân tích các trường hợp sai nguồn

### 4.2.1. Đợt V1: truy xuất vector với các cấu hình chia đoạn

Bảng 4.3 lấy từ kết quả lượt `cdce4e69-2faf-43fc-8896-abd00c173b2e` trên bộ phát triển. Hit và MRR tính trên 12 câu trong phạm vi; độ trễ trung bình tính trên cả 15 câu.

*Bảng 4.3. Kết quả truy xuất vector trên bộ phát triển (V1).*

| Cấu hình | Hit@1 | Hit@3 | Hit@5 | MRR@K | Độ trễ TB (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 300/50/K3 | 66,67% | 91,67% | Không đo | 0,7917 | 26,02 |
| **500/100/K5** | **75,00%** | **91,67%** | **91,67%** | **0,8333** | **14,47** |
| 800/100/K5 | 58,33% | 83,33% | 83,33% | 0,7083 | 14,53 |
| 1000/100/K5 | 58,33% | 83,33% | 83,33% | 0,7083 | 15,49 |

Cấu hình cơ sở đạt 9/12 ở hạng đầu và 11/12 trong Top 5. Mẫu 12 câu không đủ để kết luận cấu hình tối ưu cho mọi môn học, và không có kiểm định ý nghĩa thống kê cho các chênh lệch này.

Lượt kiểm định `412ef1dd-92af-4ff8-81a6-8cd63c792b79` hoàn tất ngày 19/10/2026 với corpus và câu hỏi có SHA-256 khớp hồ sơ cố định (Bảng 4.4). Không có lần chọn lại cấu hình sau khi xem bảng.

*Bảng 4.4. Kết quả truy xuất vector trên bộ kiểm định (V1).*

| Cấu hình | Hit@1 | Hit@3 | Hit@5 | MRR@K | Độ trễ TB (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 300/50/K3 | 79,17% | 91,67% | Không đo | 0,8542 | 30,14 |
| **500/100/K5 — đã cố định** | **79,17%** | **87,50%** | **91,67%** | **0,8438** | **18,14** |
| 800/100/K5 | 75,00% | 87,50% | 91,67% | 0,8229 | 15,40 |
| 1000/100/K5 | 75,00% | 87,50% | 91,67% | 0,8229 | 16,21 |

Với cấu hình cơ sở, 19 câu có nguồn đúng ở hạng 1, hai câu ở hạng 2, một câu ở hạng 4 và hai câu không có nguồn chuẩn trong Top 5. Như vậy Hit@1 là 19/24, Hit@3 là 21/24, Hit@5 là 22/24 và MRR bằng $(19 + 2 \times 1/2 + 1/4)/24 = 0{,}84375$.

![Hình 4.1. Hit tại các cutoff của bốn cấu hình trên bộ kiểm định V1](docs/research/results/holdout/figures/hit_at_k_comparison.png)

![Hình 4.2. MRR theo cấu hình trên bộ kiểm định V1; MRR của K3 có cutoff khác K5](docs/research/results/holdout/figures/mrr_comparison.png)

*Bảng 4.5. Kết quả theo loại câu hỏi, cấu hình cơ sở, bộ kiểm định V1.*

| Loại câu | Số câu | Đúng Top 1 | Đúng Top 3 | Đúng Top 5 | MRR@5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| FACTUAL | 6 | 4 | 4 | 5 | 0,7083 |
| DEFINITION | 6 | 5 | 5 | 5 | 0,8333 |
| COMPARISON | 6 | 6 | 6 | 6 | 1,0000 |
| SYNTHESIS | 6 | 4 | 6 | 6 | 0,8333 |

Mỗi loại chỉ có sáu câu, nên kết quả 6/6 của loại so sánh không chứng minh hệ thống giải được mọi câu so sánh. Chênh lệch giữa các loại có thể chịu ảnh hưởng của cách viết câu hỏi, độ rõ của trang nguồn và mức lặp thuật ngữ trong slide. Kết quả exp_003 và exp_004 trùng nhau về Hit/MRR vì nhiều trang slide rất ngắn: ranh giới trang được bảo toàn nên tăng kích thước đoạn không phải lúc nào cũng làm thay đổi nội dung đoạn.

### 4.2.2. Phân tích các trường hợp sai nguồn của truy xuất vector

Hai lỗi của cấu hình cơ sở là TEST003 và TEST010. TEST003 hỏi ba phần mềm Web Server và loại request được xử lý; nguồn chuẩn là tài liệu Chương 1, trang 34 (Apache, Nginx, IIS và HTTP request). Kết quả hạng đầu lại là trang 33 của đúng tài liệu với score khoảng 0,6666. TEST010 hỏi định nghĩa Local Loop và hai đầu kết nối; nguồn chuẩn là tài liệu Chương 2, trang 10 (nối CPE với Central Office qua cáp đồng hoặc quang). Hạng đầu là trang 8 với score khoảng 0,7233. Cả hai đều thuộc dạng `DOCUMENT_FOUND_WRONG_PAGE`: tìm đúng tài liệu và chủ đề, nhưng trang chứa câu trả lời cụ thể bị xếp sau các trang giới thiệu có ngữ nghĩa rộng hơn. Đây là động lực trực tiếp để bổ sung nhánh từ vựng BM25 và tầng xếp hạng lại.

Cả sáu câu ngoài phạm vi cũng có ứng viên vượt ngưỡng 0,3, với score hạng đầu khoảng 0,4691–0,7013. Ngưỡng similarity vì vậy không đủ để nhận biết câu ngoài phạm vi; hành vi từ chối phải được đo từ câu trả lời cuối của pipeline (mục 4.3).

### 4.2.3. Đợt V2: đối chứng Vector, BM25, Hybrid RRF và Hybrid + Reranker

Bảng 4.6 tổng hợp kết quả đợt V2 trên bộ phát triển và bộ kiểm định V2.

*Bảng 4.6. Đối chứng các chiến lược truy xuất tại Top K = 5 (ba lượt lặp luân phiên).*

| Bộ dữ liệu | Chiến lược | Hit@1 | Hit@3 | Hit@5 | MRR@5 | Độ trễ TB (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Phát triển (12 câu) | Vector | 75,00% (9/12) | 91,67% (11/12) | 91,67% (11/12) | 0,8333 | 6,13 |
| Phát triển (12 câu) | BM25 | 100,00% (12/12) | 100,00% (12/12) | 100,00% (12/12) | 1,0000 | 2,40 |
| Phát triển (12 câu) | Hybrid RRF | 75,00% (9/12) | 91,67% (11/12) | 100,00% (12/12) | 0,8500 | 4,49 |
| Phát triển (12 câu) | Hybrid + Reranker | 83,33% (10/12) | 91,67% (11/12) | 91,67% (11/12) | 0,8750 | 7,02 |
| Kiểm định V2 (24 câu) | Vector | 79,17% (19/24) | 87,50% (21/24) | 91,67% (22/24) | 0,8438 | 6,72 |
| Kiểm định V2 (24 câu) | BM25 | 95,83% (23/24) | 100,00% (24/24) | 100,00% (24/24) | 0,9792 | 2,52 |
| Kiểm định V2 (24 câu) | Hybrid RRF | 83,33% (20/24) | 95,83% (23/24) | 100,00% (24/24) | 0,8972 | 4,61 |
| Kiểm định V2 (24 câu) | Hybrid + Reranker | 95,83% (23/24) | 95,83% (23/24) | 100,00% (24/24) | 0,9667 | 7,03 |

Trên bộ kiểm định V2, hợp nhất Vector với BM25 bằng RRF đưa cả hai trang chuẩn bị bỏ lỡ (TEST003, TEST010) vào Top 5, nâng Hit@5 từ 22/24 lên 24/24. Tầng xếp hạng lại đẩy thêm ba câu lên đúng hạng 1 so với Hybrid RRF, nâng Hit@1 từ 20/24 lên 23/24 và MRR@5 từ 0,8972 lên 0,9667. Câu duy nhất chưa đúng ở hạng 1 sau xếp hạng lại là TEST010.

Ba quan sát cần được nêu cùng kết quả trên. Thứ nhất, BM25 đơn lẻ đạt kết quả ngang hoặc tốt hơn mọi chiến lược khác trên corpus này: Hit@1 23/24, MRR@5 0,9792 trên bộ kiểm định và 12/12 trên bộ phát triển. Slide kỹ thuật chứa nhiều từ khóa và lệnh đặc thù (`BIOS/UEFI`, `53 byte`, `conf t`, `sh ip int br`, `Local Loop`), nên khớp từ vựng có lợi thế lớn. Lý do vẫn giữ nhánh vector là khả năng khớp ngữ nghĩa khi người học diễn đạt khác văn bản gốc hoặc hỏi chéo Việt–Anh; giả thuyết này chưa được đo trong corpus hiện tại. Thứ hai, trên bộ phát triển, thêm reranker làm Hit@5 giảm từ 12/12 (Hybrid RRF) xuống 11/12, nên tầng xếp hạng lại không cải thiện đồng đều trên mọi tập. Thứ ba, mẫu nhỏ làm khoảng tin cậy rộng (Bảng 4.7).

*Bảng 4.7. Kiểm định McNemar chính xác giữa các chiến lược trên bộ kiểm định V2 (24 câu).*

| So sánh | Chỉ số | Câu chỉ chiến lược A đúng | Câu chỉ chiến lược B đúng | p (hai phía) |
| --- | --- | ---: | ---: | ---: |
| Vector (A) – Hybrid + Reranker (B) | Hit@1 | 0 | 4 | 0,125 |
| Vector (A) – Hybrid RRF (B) | Hit@5 | 0 | 2 | 0,500 |
| Hybrid RRF (A) – Hybrid + Reranker (B) | Hit@1 | 0 | 3 | 0,250 |
| BM25 (A) – Hybrid + Reranker (B) | Hit@1 | 1 | 1 | 1,000 |

Khoảng tin cậy Wilson 95% của Hit@1 là 59,5–90,8% với Vector (19/24) và 79,8–99,3% với Hybrid + Reranker (23/24); hai khoảng chồng lấn nhau. Mọi cặp bất đồng giữa Vector và Hybrid + Reranker đều nghiêng về Hybrid + Reranker, nhưng với chỉ bốn cặp, kiểm định McNemar chính xác cho $p = 0{,}125$, chưa đạt mức ý nghĩa 0,05. Kết quả V2 vì vậy là bằng chứng định hướng nhất quán, chưa phải kết luận thống kê.

## 4.3. Đánh giá chất lượng câu trả lời, mức bám nguồn và hành vi từ chối câu hỏi ngoài phạm vi

### 4.3.1. Điều kiện chạy

Lượt sinh câu trả lời đầu tiên dùng `gemini-3.8-flash` không hoàn tất do Google trả HTTP 429 vì hết hạn mức ngày; các lượt lỗi được giữ trong hồ sơ, không chuyển thành điểm 0. Phụ lục giao thức số 01 (`study_protocol_amendment_01.json`) ghi nhận việc chuyển sang `gemini-3.5-flash-lite` do điều kiện hạ tầng, không dựa trên kết quả của bộ kiểm định, đồng thời cố định hash mã nguồn RAG. Đợt đánh giá V2 chạy toàn trình với model này, cấu hình 500/100, Top K = 5, ngưỡng 0,3, bật truy xuất lai và xếp hạng lại, trên chỉ mục Chroma cô lập. Để quan sát hành vi tự nhiên của mô hình, cơ chế ép trích dẫn được tắt (`rag_require_citations=false`, không có lượt sửa).

Các chỉ số tự động gồm: khớp tài liệu (có ít nhất một nguồn trả về đúng UUID tài liệu chuẩn), khớp trang (đúng UUID và trang chuẩn; danh sách nguồn rỗng tính là sai) và từ chối đúng (câu trả lời sau khi bỏ khoảng trắng trùng khớp chính xác câu từ chối chuẩn, không đoán theo diễn đạt tương tự). Các chỉ số này đo khớp định danh nguồn, không đo mức nguồn hỗ trợ từng khẳng định.

### 4.3.2. Kết quả

*Bảng 4.8. Kết quả đánh giá sinh câu trả lời, khớp nguồn và từ chối ngoài phạm vi với `gemini-3.5-flash-lite`.*

| Bộ dữ liệu | Câu trong phạm vi | Khớp tài liệu | Khớp tài liệu và trang | Câu ngoài phạm vi | Từ chối đúng | Độ trễ p50 (ms) | Độ trễ p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phát triển | 12 | 91,67% (11/12) | 91,67% (11/12) | 3 | 100% (3/3) | 30.981,69 | 68.328,51 |
| Kiểm định V2 | 24 | 95,83% (23/24) | 95,83% (23/24) | 6 | 100% (6/6) | 6.271,22 | 33.300,62 |

**Câu hỏi ngoài phạm vi.** Cả chín câu ngoài phạm vi đều có từ 9 đến 15 đoạn ứng viên vượt ngưỡng cosine 0,3 (score cao nhất từ 0,3767 đến 0,6624), gồm ba câu phát triển (cấu hình BGP route reflector, viết Kubernetes Deployment/Helm chart, tính bảng giá cho 100 nhân sự) và sáu câu kiểm định (throughput P95 dưới 200 ms, OSPF đa vùng, bảng subnet/gateway IPv4 theo phòng ban, chuỗi lệnh RSA 2048/SSHv2, AWS CloudFormation, chính sách QoS DSCP EF). Dù được cấp ngữ cảnh có vẻ liên quan, mô hình trả đúng câu từ chối chuẩn và danh sách nguồn rỗng ở cả 9/9 câu. Kết quả này cho thấy prompt tách dữ liệu tài liệu khỏi chỉ dẫn cùng quy tắc từ chối có tác dụng trong khi ngưỡng similarity thì không đủ (mục 4.2.2).

**Câu trong phạm vi bị từ chối.** Mỗi tập có đúng một câu trong phạm vi mà mô hình trả câu từ chối: Q004 ở bộ phát triển (các công việc cấu hình sau khi cài hệ điều hành máy chủ) và TEST010 ở bộ kiểm định (Local Loop). Vì câu trả lời là câu từ chối nên danh sách nguồn bị xóa, và tệp kết quả không lưu ngữ cảnh đã gửi cho mô hình; do đó không xác định được trang chuẩn có nằm trong ngữ cảnh hay không. Với TEST010, một giả thuyết hợp lý là đoạn trang 10 có cosine dưới ngưỡng 0,3 và bị lọc trước khi tới bước hợp nhất, dù trong phép đo không ngưỡng của mục 4.2.3, BM25 xếp trang này ở hạng 1 và Hybrid RRF xếp ở hạng 5. Giả thuyết cần được kiểm chứng bằng cách ghi lại ngữ cảnh trong lượt đo sau. Dù nguyên nhân là gì, mô hình đã không tự bịa định nghĩa từ kiến thức sẵn có khi ngữ cảnh không đủ, phù hợp với mục tiêu bám nguồn.

**Định dạng trích dẫn.** Khi không ép sửa trích dẫn, mô hình gắn đúng cú pháp liên kết `[nhãn](source:chunk_id)` ở 5/12 câu phát triển và 5/24 câu kiểm định; các câu còn lại thường viết dạng `[chunk_id]` thiếu tiền tố `source:`. Quan sát này là lý do cấu hình vận hành bật `RAG_REQUIRE_CITATIONS=true` với một lượt sửa định dạng trước khi gắn trạng thái `CITED` (mục 3.2.4). Hiệu quả của cơ chế sửa này chưa được đo trong một lượt thực nghiệm riêng.

**Độ trễ.** Trên bộ kiểm định, độ trễ toàn trình p50 là 6,27 giây, trong đó truy xuất và xếp hạng lại có p50 khoảng 227 ms, phần còn lại là thời gian gọi API Gemini qua mạng. Bộ phát triển có độ trễ cao hơn nhiều (p50 30,98 giây, p95 68,33 giây), nhưng phần chênh lệch nằm hoàn toàn ở thời gian gọi LLM (p50 30,58 giây) trong khi truy xuất vẫn chỉ khoảng 342 ms; p95 của bộ kiểm định cũng chịu ảnh hưởng của các lần thử lại tự động khi máy chủ upstream trả lỗi tạm thời. Độ trễ vì vậy phản ánh điều kiện mạng và dịch vụ tại thời điểm đo, không phải hiệu năng ổn định của hệ thống.

### 4.3.3. Đánh giá thủ công và các bộ dữ liệu bổ sung

Tệp `answer_evaluation.csv` lưu đầy đủ câu trả lời thực của 12 câu phát triển và 24 câu kiểm định, kèm ba cột `correctness_score`, `faithfulness_score`, `citation_score` theo thang 0–2 (mục 1.3.2). Các cột này đang để trống vì chưa có người chấm độc lập; ô trống không được tính là 0. Do đó luận văn chưa công bố điểm đúng nội dung hay mức bám nguồn ngữ nghĩa; kết quả ở Bảng 4.8 chỉ là khớp định danh nguồn và hành vi từ chối.

Ứng dụng hỗ trợ Word và lựa chọn ngôn ngữ trả lời, nhưng các thực nghiệm trên chỉ dùng corpus hai PDF. Công cụ `supplemental_evaluation.py` đã chuẩn bị quy trình cho một bộ đánh giá bổ sung: sidecar khai báo loại vị trí PAGE hoặc SEGMENT cho từng tài liệu và ngôn ngữ vi/en cho câu hỏi và câu trả lời, ràng buộc hash của CSV, tệp gốc và tài nguyên OCR. Bộ mới khởi tạo ở trạng thái DRAFT và chỉ được chạy sau khi duyệt. Chưa có corpus Word, nhãn được duyệt hay kết quả cho các nhóm VI→VI, EN→EN, EN→VI, VI→EN.

## 4.4. Thảo luận kết quả, hạn chế của đề tài và hướng phát triển

### 4.4.1. Kết quả đạt được

Đề tài đã xây dựng một ứng dụng web hoàn chỉnh đi từ học liệu PDF, DOC, DOCX đến câu trả lời có nguồn đối chiếu được. Hệ thống có ba vai trò với không gian làm việc riêng, phân quyền đến cấp lớp học phần, tám bảng nghiệp vụ lõi cùng bảy bảng học tập theo vai trò, và 110 endpoint dưới `/api/v1`. Người học quản lý tài liệu trong phạm vi quyền, hỏi đáp theo tài liệu hoặc theo môn, mở PDF tại đúng trang hoặc đoạn Word được trích, tóm tắt tài liệu dài, ôn tập bằng trắc nghiệm, thẻ ghi nhớ gắn nguồn, lưu nguồn vào sổ tay và theo dõi tiến độ ôn tập với lịch ôn lại câu sai ngắt quãng. Giảng viên soạn và phát hành bộ ôn tập (sinh câu hỏi có nguồn theo mức độ từ tài liệu của môn rồi sửa từng câu), giao cho lớp hoặc nhóm lớp với thời gian làm bài và hạn nộp, xem kết quả từng câu và xuất Word/PDF, ghim câu hỏi gợi ý và xem hoạt động lớp ở dạng ẩn danh; quản trị viên theo dõi mức sử dụng theo môn và nhật ký thao tác. Các thành phần embedding, kho vector, truy xuất, xếp hạng lại, prompt và LLM được tách bằng interface, cho phép kiểm thử độc lập và thay provider.

Về kỹ thuật RAG, hệ thống giữ số trang từ khi trích xuất đến khi trả nguồn, kết hợp truy xuất vector với BM25 qua RRF và xếp hạng lại hai giai đoạn, kiểm tra định danh trích dẫn bằng parser CommonMark và không lấy tên hay số trang do LLM viết làm dữ liệu tin cậy. Về vận hành, hệ thống có hàng đợi xử lý nền tự phục hồi, sao lưu và phục hồi đã kiểm chứng trên PostgreSQL thật, hạn mức theo tài khoản và giám sát theo route. Phần mềm vượt qua 1.982 kiểm thử backend, 555 kiểm thử frontend, 214 kịch bản trình duyệt và 63/63 mục hợp đồng kiến trúc.

Về thực nghiệm, trên corpus hai PDF môn Máy chủ mạng, chiến lược Hybrid + Reranker đạt Hit@1 23/24 và Hit@5 24/24 trên bộ kiểm định V2, so với 19/24 và 22/24 của truy xuất vector thuần. Bước sinh với `gemini-3.5-flash-lite` trả đúng tài liệu và trang chuẩn ở 23/24 câu trong phạm vi và từ chối đúng 6/6 câu ngoài phạm vi. Không gian nghiên cứu tách khỏi chỉ mục phục vụ người dùng; mỗi lượt đo lưu snapshot, cấu hình và hash để có thể kiểm tra lại.

### 4.4.2. Thảo luận

Kết quả truy xuất cho thấy, với học liệu kỹ thuật nhiều thuật ngữ và lệnh, khớp từ vựng đóng vai trò quyết định: BM25 đơn lẻ đã đạt kết quả cao nhất, còn lợi ích chính của truy xuất lai là khắc phục các trường hợp vector chọn nhầm trang có ngữ nghĩa rộng. Tầng xếp hạng lại cải thiện thứ hạng đầu trên bộ kiểm định nhưng không cải thiện đồng đều trên bộ phát triển. Lựa chọn kiến trúc Hybrid + Reranker vì vậy nên được hiểu là cân bằng giữa độ chính xác từ khóa và khả năng khớp ngữ nghĩa, chứ không phải chiến lược đã được chứng minh vượt trội trên mọi loại câu hỏi.

Kết quả sinh cho thấy prompt có quy tắc từ chối rõ ràng giúp mô hình không trả lời câu ngoài phạm vi ngay cả khi được cấp ngữ cảnh có score cao, trong khi một ngưỡng similarity đơn thuần không phân biệt được các câu này. Ở chiều ngược lại, mô hình có xu hướng thận trọng: hai câu trong phạm vi bị từ chối. Với ứng dụng học tập, từ chối thận trọng ít gây hại hơn trả lời bịa, nhưng vẫn làm giảm tính hữu ích và cần được theo dõi.

### 4.4.3. Hạn chế

**Tính độc lập của bộ kiểm định.** Nhánh BM25 và tầng xếp hạng lại được bổ sung sau khi đã phân tích hai lỗi TEST003 và TEST010 của đợt V1, và nhãn V2 được hiệu chỉnh sau thực nghiệm. Bộ kiểm định V2 vì vậy không còn độc lập với quá trình thiết kế; các con số của Hybrid + Reranker trên bộ này có thể lạc quan hơn kết quả trên dữ liệu mới. Trọng số reranker được chọn thủ công, chưa được kiểm chứng trên một tập giữ lại hoàn toàn mới.

**Quy mô và phạm vi dữ liệu.** Corpus gồm hai PDF của một môn học với 24 câu trong phạm vi; khoảng tin cậy rộng và các chênh lệch chưa có ý nghĩa thống kê. Mỗi câu có một trang chuẩn nên chưa biểu diễn tốt câu hỏi cần tổng hợp nhiều trang. Corpus thực nghiệm chưa qua OCR, chưa gồm tài liệu Word và chưa có câu hỏi chéo ngôn ngữ.

**Nhãn và chấm điểm.** Nhãn do trợ lý AI hỗ trợ xây dựng và đối chiếu nguồn, chưa được chuyên gia duyệt độc lập. Các điểm correctness, faithfulness và citation chưa được chấm. Chỉ số khớp nguồn tự động kiểm tra định danh, không xác nhận nguồn hỗ trợ từng khẳng định.

**So sánh và đo lường.** Chưa đối chứng với reranker dạng cross-encoder hoặc với các framework RAG phổ biến. Độ trễ sinh phụ thuộc mạng và hạn mức của dịch vụ LLM tại thời điểm đo. Hệ thống chưa được đánh giá tải nhiều người dùng đồng thời, chưa có thử nghiệm với người học thực và chưa triển khai công khai.

**Vận hành.** Hàng đợi, khóa tệp và hạn mức phục vụ mô hình một backend dùng chung lưu trữ; chưa có điều phối phân tán, transaction chung cho SQL, tệp và vector, hay sao lưu nhất quán khi hệ thống đang ghi. Gửi thư khôi phục mật khẩu chưa được kiểm chứng với SMTP thật.

### 4.4.4. Hướng phát triển

Ưu tiên trước hết là củng cố bằng chứng đánh giá. Cần tổ chức chấm thủ công 24 câu trả lời kiểm định theo rubric 0–2 với ít nhất hai người chấm và báo cáo độ đồng thuận; nhờ người có chuyên môn duyệt bộ nhãn; xây dựng một bộ kiểm định mới được cố định trước khi chạy, dùng tài liệu chưa từng tham gia thiết kế, để đánh giá Hybrid + Reranker một cách độc lập. Bộ đo nên ghi lại ngữ cảnh đã gửi cho mô hình để chẩn đoán các câu bị từ chối nhầm, và đo riêng hiệu quả của cơ chế sửa trích dẫn.

Hướng thứ hai là mở rộng phạm vi dữ liệu và phương pháp. Corpus cần gồm nhiều môn, tài liệu Word, trang scan cần OCR và câu hỏi thực từ người học, kể cả câu hỏi chéo Việt–Anh. Nhãn nhiều trang sẽ phù hợp hơn với câu so sánh và tổng hợp; đánh giá trích dẫn có thể chuyển từ khớp trang sang mức hỗ trợ từng khẳng định. Cần đối chứng reranker heuristic với cross-encoder, học trọng số reranker từ dữ liệu có nhãn, và xem xét ngưỡng lọc riêng cho từng nhánh truy xuất thay vì một ngưỡng cosine chung.

Hướng thứ ba là vận hành và trải nghiệm. Hệ thống có thể chuyển sang hàng đợi và hạn mức phân tán khi cần nhiều máy chủ, bổ sung sao lưu nhất quán, đo tải và chi phí LLM theo điều kiện thực tế, rồi triển khai thử nghiệm với một lớp học phần để thu phản hồi của người học. Qua các bước đó, Smart Learning RAG có thể phát triển từ một ứng dụng đã kiểm chứng kỹ thuật thành công cụ học tập có bằng chứng đánh giá rộng hơn.

# TÀI LIỆU THAM KHẢO

Các số [1]–[12] được giữ nguyên; [13]–[14] bổ sung cho phần truy xuất kết hợp; [15]–[17] bổ sung đồng bộ theo danh mục tài liệu tham khảo của đề cương. Metadata bài báo được đối chiếu với bản công bố gốc; tài liệu công nghệ dẫn về trang chính thức. Ngày truy cập [1]–[12]: **19/10/2026**; [13]–[14]: **22/10/2026**; [15]–[17]: **23/12/2026**. Bản BibTeX tương ứng nằm trong `references.bib`; năm của tài liệu web không ghi ngày phát hành được để trống thay vì suy đoán.

[1] A. Vaswani, N. Shazeer, N. Parmar, J. Uszkoreit, L. Jones, A. N. Gomez, L. Kaiser và I. Polosukhin, “Attention Is All You Need,” 2017, arXiv:1706.03762. [Bản gốc trên arXiv](https://arxiv.org/abs/1706.03762).

[2] T. B. Brown và cộng sự, “Language Models are Few-Shot Learners,” 2020, arXiv:2005.14165. [Bản gốc trên arXiv](https://arxiv.org/abs/2005.14165).

[3] P. Lewis, E. Perez, A. Piktus, F. Petroni, V. Karpukhin, N. Goyal, H. Küttler, M. Lewis, W.-t. Yih, T. Rocktäschel, S. Riedel và D. Kiela, “Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks,” NeurIPS, 2020, arXiv:2005.11401. [Bản gốc trên arXiv](https://arxiv.org/abs/2005.11401).

[4] V. Karpukhin, B. Oguz, S. Min, P. Lewis, L. Wu, S. Edunov, D. Chen và W.-t. Yih, “Dense Passage Retrieval for Open-Domain Question Answering,” trong *Proceedings of EMNLP 2020*, tr. 6769–6781, 2020. DOI: 10.18653/v1/2020.emnlp-main.550. [ACL Anthology](https://aclanthology.org/2020.emnlp-main.550/).

[5] N. Reimers và I. Gurevych, “Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks,” trong *Proceedings of EMNLP-IJCNLP 2019*, tr. 3982–3992, 2019. DOI: 10.18653/v1/D19-1410. [ACL Anthology](https://aclanthology.org/D19-1410/).

[6] N. Reimers và I. Gurevych, “Making Monolingual Sentence Embeddings Multilingual using Knowledge Distillation,” trong *Proceedings of EMNLP 2020*, tr. 4512–4525, 2020. DOI: 10.18653/v1/2020.emnlp-main.365. [ACL Anthology](https://aclanthology.org/2020.emnlp-main.365/).

[7] N. F. Liu, K. Lin, J. Hewitt, A. Paranjape, M. Bevilacqua, F. Petroni và P. Liang, “Lost in the Middle: How Language Models Use Long Contexts,” *Transactions of the Association for Computational Linguistics*, tập 12, tr. 157–173, 2024. DOI: 10.1162/tacl_a_00638. [ACL Anthology](https://aclanthology.org/2024.tacl-1.9/). Luận văn dẫn bản tạp chí năm 2024, không gán năm 2023 của tiền bản cho metadata bản này.

[8] FastAPI, “Features,” tài liệu chính thức. [Trang tài liệu](https://fastapi.tiangolo.com/features/).

[9] PyMuPDF, “Text,” tài liệu chính thức. [Trang tài liệu](https://pymupdf.readthedocs.io/en/latest/recipes-text.html).

[10] Chroma, “Configure Collections,” tài liệu chính thức. [Trang tài liệu](https://docs.trychroma.com/docs/collections/configure).

[11] Google, “Text generation,” *Gemini API — Google AI for Developers*, tài liệu chính thức. [Trang tài liệu](https://ai.google.dev/gemini-api/docs/text-generation).

[12] J. MacFarlane, “CommonMark Spec,” phiên bản 0.31.2, ngày 28/01/2024. [Đặc tả chính thức](https://spec.commonmark.org/0.31.2/).

[13] G. V. Cormack, C. L. A. Clarke và S. Büttcher, “Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods,” trong *Proceedings of SIGIR 2009*, 2009. [Bản bài báo trên trang tác giả](https://cormack.uwaterloo.ca/cormack/cormacksigir09-rrf.pdf).

[14] S. Robertson và H. Zaragoza, “The Probabilistic Relevance Framework: BM25 and Beyond,” *Foundations and Trends in Information Retrieval*, tập 3, số 4, tr. 333–389, 2009. DOI: 10.1561/1500000019. [Bài báo](https://doi.org/10.1561/1500000019), [bản toàn văn](https://www.ccs.neu.edu/home/vip/teach/IRcourse/IR_surveys/robertson_foundations.pdf).

[15] PostgreSQL Global Development Group, “PostgreSQL Documentation,” tài liệu chính thức. [Trang tài liệu](https://www.postgresql.org/docs/current/).

[16] Đặng Khánh Hòa, Phạm Minh Việt, Phạm Thị Thu Trang và Nguyễn Thanh Nghị, “Xây dựng hệ thống chatbot hỏi đáp trên tài liệu kỹ thuật sử dụng Retrieval-Augmented Generation,” *Tạp chí Khoa học Trường Đại học Mở Hà Nội*, số đặc biệt 10A, 2026. DOI: 10.59266/houjs.2026.1173. [Bài báo](https://doi.org/10.59266/houjs.2026.1173).

[17] Phạm Tiến Huy, Hoàng Anh Dũng và Nguyễn Văn Mạnh, “Bảo mật an toàn dữ liệu trong các hệ thống chat bot AI sử dụng kiến trúc Retrieval Augmented Generation (RAG),” *Tạp chí Khoa học Trường Đại học Mở Hà Nội*, số đặc biệt 3A, 2025. DOI: 10.59266/houjs.2025.739. [Bài báo](https://doi.org/10.59266/houjs.2025.739).

# PHỤ LỤC A. CÁC TỆP ĐỐI CHIẾU VÀ TÁI LẬP

| Nhóm | Đường dẫn trong repository | Vai trò |
| --- | --- | --- |
| Giao thức gốc | `docs/research/study_protocol.json` | Quy tắc cố định trước kiểm định |
| Phụ lục giao thức | `docs/research/study_protocol_amendment_01.json` | Lý do đổi model và phạm vi thay transport |
| Đóng băng bộ mới | `docs/research/holdout_freeze.json` | Hash CSV, số câu và thời điểm |
| Trạng thái các lượt | `docs/research/study_state.json` | UUID lượt hoàn tất, thất bại và liên kết |
| Môi trường | `docs/research/environment.json` | Phiên bản quan sát khi thực nghiệm |
| Bộ phát triển | `backend/data/research/evaluation/questions.csv` | 15 câu và đáp án tham chiếu |
| Bộ kiểm định | `backend/data/research/evaluation/questions_holdout.csv` | 30 câu đã cố định |
| Đối chiếu nguồn | `backend/data/research/evaluation/holdout_source_review.json` | Bằng chứng đối chiếu bằng trợ lý |
| Kết quả xuất V1 | `docs/research/results/` | CSV, biểu đồ và manifest lịch sử V1 (bất biến) |
| Đối chứng V2 | `docs/research/results-comparison-v2/` | So sánh `Vector`, `BM25`, `Hybrid RRF` và `Hybrid + Reranker` |
| Thực nghiệm sinh V2 | `docs/research/results-study-v2/` | Kết quả `Generation`, `Citation` và `OOS` trên `gemini-3.5-flash-lite` |

Lượt retrieval phát triển có UUID `cdce4e69-2faf-43fc-8896-abd00c173b2e`; lượt retrieval kiểm định có UUID `412ef1dd-92af-4ff8-81a6-8cd63c792b79`. Không thay UUID bằng tên file để ghép kết quả. Phần PDF nguồn thuộc dữ liệu người dùng; gói mã nguồn không kèm bản PDF, key, mật khẩu, index hay môi trường ảo.

# PHỤ LỤC B. QUY TRÌNH CHẠY VÀ ĐÓNG GÓI

Chạy từ thư mục gốc repository. Python 3.12 được sử dụng cho backend:

```bash
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
```

Sao chép `backend/.env.example` thành `backend/.env`, điền cấu hình riêng và làm theo README cho PostgreSQL, migration và seed. Không đưa bí mật vào tài liệu hoặc commit. Cài frontend bằng `npm ci` trong `frontend/`. Không dùng lại cơ sở dữ liệu/chỉ mục đang phục vụ để chạy nghiên cứu không có snapshot.

Kiểm tra phần mềm:

```bash
cd backend
.venv/bin/python -m pytest -q
.venv/bin/python scripts/audit_project_contract.py
```

Kiểm tra frontend từ `frontend/` bằng `npm test` và `npm run build`. Một số kiểm tra PDF dùng Chromium cục bộ; môi trường bị sandbox có thể cần quyền tạo tiến trình trình duyệt. Kết quả fixture chỉ kiểm tra phần mềm, không được công bố thành số liệu nghiên cứu.

Từ gốc repository, xuất đúng bộ kết quả thực tế đã hoàn tất. Nếu chưa đủ generation, chỉ dùng chế độ công bố retrieval:

```bash
backend/.venv/bin/python backend/scripts/export_graduation_study.py \
  --retrieval-only
```

Đích phải mới hoặc rỗng; không ghi đè gói nghiên cứu đã công bố. Khi đủ sáu lượt hợp lệ, xuất sang đích mới bằng chế độ đầy đủ và cập nhật luận văn theo kết quả mới. Nội dung các lượt thất bại vẫn được giữ.

Xuất luận văn, slide và gói nguồn:

```bash
backend/.venv/bin/python backend/scripts/render_thesis_figures.py
backend/.venv/bin/python backend/scripts/assemble_graduation_manuscript.py
backend/.venv/bin/python backend/scripts/build_graduation_documents.py --pdf
backend/.venv/bin/python backend/scripts/package_graduation_source.py
```

Pandoc và Chromium phải có sẵn. Tệp Word có mục lục dạng trường cần cập nhật trong Word hoặc LibreOffice. Người sử dụng kiểm tra lại số trang, bảng, hình và template của trường trước khi nộp. Các bước này không ký, không xác nhận và không nộp tài liệu thay người thực hiện.

# PHỤ LỤC C. QUY TRÌNH DUYỆT VÀ CHẤM THỦ CÔNG

Người duyệt mở câu hỏi, `reference_answer` và đúng PDF/trang; kiểm tra đáp án có được nội dung nguồn hỗ trợ, câu hỏi có rõ nghĩa và trang chuẩn có đủ bằng chứng. Ghi người duyệt, ngày, trạng thái chấp nhận/sửa/từ chối và lý do. Thay đổi nhãn tạo phiên bản dataset mới; không sửa trực tiếp bản đã đóng băng rồi giữ nguyên hash hoặc UUID lượt cũ.

Sau khi có câu trả lời thực, người chấm sử dụng rubric trong tài liệu đánh giá hiện có của dự án. Correctness đo đúng nội dung đối với câu hỏi; faithfulness đo bám nguồn; citation đo mức nguồn dẫn hỗ trợ cho khẳng định. Các cột điểm phải theo đúng thang của schema, giữ trống khi chưa chấm. Nên có hai người chấm độc lập trên một phần bộ câu hỏi và ghi cách xử lý bất đồng. Nếu dùng LLM hỗ trợ nhận xét, ghi riêng nguồn gốc; không gán đó là điểm của người chấm độc lập.

Không dùng đáp án chuẩn làm context cho AI, không chọn lại cấu hình theo bộ kiểm định rồi giữ tên “kiểm định độc lập”, và không thay lỗi HTTP/API bằng đáp án mẫu. Đối với OOS, phân biệt từ chối thật của pipeline với truy xuất không có nguồn và lỗi dịch vụ. Bản ghi chấm hoàn chỉnh phải liên kết đúng câu trả lời, UUID lượt chạy, revision và hash dữ liệu.

# PHỤ LỤC D. HIỆU CHỈNH NHÃN SAU THỰC NGHIỆM

V2 nằm tại `backend/data/research/evaluation/questions_holdout_v2.csv`, cùng hồ sơ nguồn `holdout_source_review_v2.json`. Báo cáo tại `docs/review/final-assistant-review/README.md` và `ERRATA.md`; phiếu tại `docs/review/holdout-v2/`.

Ba nhóm trợ lý rà 30 câu theo PDF, không được cấp bảng điểm khi đối chiếu; người điều phối đã biết kết quả V1. Kết luận giữ 28, hiệu chỉnh 2, không loại câu. Đây là chốt rà soát kỹ thuật bằng AI, chưa có phê duyệt của người độc lập. Không tự điền người duyệt, ngày duyệt hoặc điểm nội dung.

V1 vẫn là nguồn của các bảng baseline lịch sử (mục 4.2.1–4.2.2). Trên bộ câu hỏi V2, đợt thực nghiệm mở rộng (mục 4.2.3 và 4.3) đã thực hiện các lượt đo riêng tại `docs/research/results-comparison-v2/` và `docs/research/results-study-v2/` mà không sửa đổi snapshot hoặc gán lại kết quả lịch sử V1. Các ô người duyệt độc lập và điểm chấm rubric ngữ nghĩa thủ công vẫn được giữ trống trung thực.
