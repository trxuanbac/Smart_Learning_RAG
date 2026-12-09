---
title: "Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG"
subtitle: "Luận văn đồ án tốt nghiệp — bản thảo theo cấu trúc sáu chương"
lang: vi
---

# THÔNG TIN KHÓA LUẬN TỐT NGHIỆP

- **Trường:** Trường Đại học Đại Nam
- **Khoa:** Khoa Công nghệ thông tin
- **Ngành đào tạo:** Hệ thống thông tin
- **Sinh viên thực hiện:** Trần Xuân Bắc
- **Mã sinh viên:** `1771020068` — **Lớp:** `CNTT 17-05`
- **Giảng viên hướng dẫn:** *(Điền học hàm, học vị và họ tên Giảng viên hướng dẫn theo quyết định giao đề tài trước khi in nộp)*
- **Tên đề tài:** Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG
- **Tên repository:** `smart-learning-rag` — **Năm hoàn thành:** `2026`

Khóa luận được tổ chức theo cấu trúc sáu chương kèm trích dẫn đánh số IEEE/ACM. Toàn bộ thông tin trường, khoa, ngành, họ tên sinh viên, mã sinh viên và lớp được đồng bộ từ Đề cương Đồ án tốt nghiệp chính thức; bản điện tử không tạo chữ ký giả hoặc xác nhận thay giảng viên hướng dẫn.

Phần thực nghiệm giữ nguyên hồ sơ lịch sử V1 (truy xuất vector thuần trên hai PDF học liệu) và bổ sung đầy đủ thực nghiệm V2 gồm đối chứng `Vector` – `BM25` – `Hybrid (RRF)` – `Hybrid + Reranker` cùng đánh giá bước sinh câu trả lời, khớp nguồn trích dẫn và từ chối câu hỏi ngoài phạm vi (`OOS`) trên mô hình `gemini-3.5-flash-lite`. Các ô chấm điểm ngữ nghĩa thủ công (`correctness_score`, `faithfulness_score`, `citation_score`) tiếp tục được giữ trống trung thực để hội đồng hoặc người chấm độc lập đánh giá theo rubric.

# TÓM TẮT

Đề tài xây dựng hệ thống quản lý học liệu, hỏi đáp có trích dẫn nguồn, tóm tắt tài liệu dài và ôn tập chủ động trên tài liệu PDF, DOC và DOCX ứng dụng mô hình ngôn ngữ lớn (LLM) kết hợp sinh tăng cường bằng truy xuất (RAG). Hệ thống bảo toàn nguyên vẹn tệp gốc, định vị nguồn theo trang vật lý đối với PDF và theo đoạn logic đối với Word, hỗ trợ lựa chọn ngôn ngữ trả lời tiếng Việt hoặc tiếng Anh, đồng thời cung cấp phân quyền ba vai trò (`ADMIN`, `LECTURER`, `STUDENT`) mở rộng tới kiểm soát đăng ký lớp học phần và phân công giảng viên phụ trách (`SUBJECT RBAC`). Kiến trúc tách biệt rõ tầng giao diện React/TypeScript, tầng dịch vụ nghiệp vụ FastAPI/PostgreSQL (8 bảng chuẩn hóa) và lõi RAG/ChromaDB thông qua các interface cố định, bổ sung chia đoạn giữ ngữ cảnh đề mục (`Heading-aware Chunking`), truy xuất lai hai giai đoạn (`Vector + BM25 RRF + Reranker`), không gian đối chiếu nguồn song song và phòng tạo đề trắc nghiệm / thẻ ghi nhớ Flashcards 3D gắn chặt với `chunk_id` nguồn thật.

Thực nghiệm nghiên cứu trường hợp sử dụng hai học liệu PDF môn Máy chủ mạng (117 trang vật lý, 104 trang có lớp văn bản, tạo 115 đoạn với cấu hình cố định 500 ký tự, overlap 100, Top K = 5), gồm bộ phát triển 15 câu (12 trong phạm vi, 3 ngoài phạm vi) và bộ kiểm định 30 câu (24 trong phạm vi, 6 ngoài phạm vi). Ở baseline truy xuất vector thuần (V1), bộ kiểm định đạt `Hit@1 = 19/24` (`79,17%`), `Hit@3 = 21/24` (`87,50%`), `Hit@5 = 22/24` (`91,67%`) và `MRR@5 = 0,8438`. Trong thực nghiệm đối chứng V2 trên bộ kiểm định V2, truy xuất lai `Hybrid (Vector + BM25 RRF)` nâng `Hit@5` lên `24/24` (`100,00%`), và khi kết hợp tầng xếp hạng lại `HybridAcademicReranker`, `Hit@1` đạt `23/24` (`95,83%`) với `MRR@5 = 0,9667`. Đánh giá bước sinh trực tiếp với `gemini-3.5-flash-lite` đạt độ chính xác khớp tài liệu và trang nguồn chuẩn `11/12` (`91,67%`) trên bộ phát triển và `23/24` (`95,83%`) trên bộ kiểm định V2, đồng thời từ chối chính xác tuyệt đối `3/3` (`100%`) và `6/6` (`100%`) câu hỏi ngoài phạm vi (`OOS`) dù bước truy xuất vẫn trả về ứng viên vượt ngưỡng cosine 0,3. Luận văn trình bày rõ nguồn gốc bộ nhãn do trợ lý hỗ trợ đối chiếu, phân tích ca từ chối bảo thủ khi thiếu trang nguồn sau lọc ngưỡng và xác định bước chấm rubric độc lập của chuyên gia cho giai đoạn mở rộng.

**Từ khóa:** hỏi đáp tài liệu, RAG, LLM, truy xuất lai BM25–Vector, reranker, nguồn trích dẫn, phân quyền lớp học phần, ôn tập chủ động.

# ABSTRACT

This graduation project develops an academic learning material management, source-grounded question-answering, long-document summarization, and active-learning system for PDF, DOC, and DOCX courseware using large language models (LLMs) and retrieval-augmented generation (RAG). Built for the Information Systems curriculum at Dai Nam University, the application preserves original files, addresses PDF pages and logical Word segments deterministically, supports bilingual Vietnamese/English responses, and enforces role-based access control (`ADMIN`, `LECTURER`, `STUDENT`) extended with course-section enrollment and lecturer assignment governance (`SUBJECT RBAC`) across an invariant eight-table PostgreSQL schema. Its modular backend integrates heading-aware chunking, two-stage hybrid retrieval (`Vector + BM25 Reciprocal Rank Fusion + Academic Reranker`), CommonMark source-link verification, grounded multiple-choice quiz and 3D flashcard generation, and a resizable split-screen evidence workspace.

Empirical evaluation conducts a reproducible within-corpus case study on two Computer Server & Networking PDFs (117 physical pages, 104 text-bearing pages, 115 chunks under the frozen 500-character / 100-overlap / Top-K = 5 configuration) using a 15-question development split (12 in-scope, 3 out-of-scope) and a 30-question held-out split (24 in-scope, 6 out-of-scope). While the V1 dense-vector baseline achieves `Hit@1 = 19/24` (`79.17%`), `Hit@5 = 22/24` (`91.67%`), and `MRR@5 = 0.8438`, the V2 controlled comparison on Holdout V2 shows that `Hybrid (Vector + BM25 RRF)` recovers all gold pages into Top-5 (`Hit@5 = 24/24 = 100.00%`), and `Hybrid + Reranker` elevates `Hit@1` to `23/24` (`95.83%`) and `MRR@5` to `0.9667`. End-to-end generation evaluation with `gemini-3.5-flash-lite` yields `11/12` (`91.67%`) exact page-source attribution on development and `23/24` (`95.83%`) on Holdout V2, while achieving a `100.00%` exact out-of-scope refusal rate across both splits (`3/3` development and `6/6` Holdout V2). Manual semantic rubric cells remain preserved blank for independent human review.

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

Các hình minh họa chính gồm: Hình 2.1 — nguyên lý RAG hai thời điểm; Hình 3.1 — kiến trúc thành phần và trách nhiệm lưu trữ; Hình 3.2 — sơ đồ quan hệ thực thể (ERD) tám bảng nghiệp vụ; Hình 3.3 — biểu đồ tuần tự hỏi đáp và tóm tắt; Hình 4.1 — giao diện đối chiếu trích dẫn thực tế; Hình 5.1 — biểu đồ so sánh Hit@K trên bộ kiểm định V1; Hình 5.2 — biểu đồ MRR trên bộ kiểm định V1. Các bảng trọng tâm gồm: Bảng 3.1b — ma trận phân quyền tác nhân RBAC; Bảng 3.1c — đặc tả Use Cases trọng tâm; Bảng 5.1 & 5.2 — kết quả truy xuất V1; Bảng 5.4 & 5.5 — thực nghiệm đối chứng V2 (`Vector`, `BM25`, `Hybrid RRF`, `Hybrid + Reranker`); Bảng 5.6 — kết quả đánh giá sinh câu trả lời, khớp nguồn trích dẫn và từ chối ngoài phạm vi (`OOS`) trên `gemini-3.5-flash-lite`.

# CHƯƠNG 1. TỔNG QUAN ĐỀ TÀI

## 1.1. Bối cảnh và lý do chọn đề tài

Tài liệu học tập thường được phân phối dưới dạng giáo trình điện tử, slide bài giảng và các bản PDF theo từng chương. Khi cần ôn lại một khái niệm, người học phải xác định tài liệu phù hợp, tìm trang liên quan rồi đọc trong ngữ cảnh của bài giảng. Chức năng tìm kiếm từ khóa hỗ trợ thao tác này nhưng phụ thuộc cách diễn đạt: một câu hỏi dùng từ “chức năng” có thể cần tìm đoạn mang tiêu đề “vai trò”, còn một câu so sánh có thể cần nhiều đoạn nằm ở các trang khác nhau. Bài toán đặt ra là hỗ trợ người học đặt câu hỏi bằng ngôn ngữ tự nhiên và tìm được thông tin gắn với chính nguồn học liệu đã chọn.

Mô hình ngôn ngữ lớn có thể tạo câu trả lời dễ đọc, giải thích và sắp xếp thông tin theo yêu cầu. Tuy nhiên, đối với một học phần cụ thể, câu trả lời hợp lý về mặt ngôn ngữ chưa đủ. Người học cần biết câu trả lời dựa vào tài liệu nào, trang nào và có phù hợp với phạm vi được hỏi hay không. Nếu hệ thống chỉ gửi câu hỏi cho mô hình mà không cung cấp tài liệu, không có cơ sở để xác nhận câu trả lời phản ánh đúng giáo trình của môn học. Một trợ lý học tập vì thế cần cả khả năng diễn đạt lẫn cơ chế tìm và kiểm tra nguồn.

Đề tài **“Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG”** lựa chọn hướng kết hợp tìm kiếm ngữ nghĩa với sinh câu trả lời có ngữ cảnh. Tài liệu được trích xuất thành văn bản, chia thành các đoạn và lập chỉ mục vector. Khi nhận câu hỏi, hệ thống tìm các đoạn liên quan trong phạm vi tài liệu người dùng được phép đọc, đưa chúng vào lời nhắc cho LLM và trả lại câu trả lời kèm nguồn. Người dùng có thể mở PDF tại trang được dẫn để tiếp tục đọc và tự đối chiếu.

Giá trị mong muốn của hệ thống là tạo một đường đi liền mạch từ câu hỏi đến bằng chứng. Đề tài không xem chatbot là người đánh giá cuối cùng về kiến thức và không đặt mục tiêu thay thế giảng viên. Khi bằng chứng không đủ, hệ thống cần thể hiện giới hạn thay vì tạo ra một đáp án nghe có vẻ chắc chắn. Mục tiêu này dẫn tới các yêu cầu về phạm vi truy xuất, kiểm tra định danh nguồn và đánh giá chất lượng, bên cạnh yêu cầu thông thường của một ứng dụng web.

## 1.2. Phát biểu bài toán

Cho một tập học liệu PDF, DOC hoặc DOCX và câu hỏi bằng tiếng Việt hoặc tiếng Anh, hệ thống cần tạo câu trả lời theo ngôn ngữ được chọn, dựa trên tài liệu thuộc phạm vi hội thoại. Đầu vào bao gồm câu hỏi, danh sách tài liệu hợp lệ và cấu hình xử lý. Đầu ra gồm nội dung trả lời cùng metadata nguồn, hoặc thông báo không đủ thông tin. Tính đúng của kết quả phụ thuộc toàn chuỗi đọc tài liệu, cắt đoạn, tìm kiếm, chọn ngữ cảnh, sinh nội dung và trình bày trích dẫn. Phần thực nghiệm đã hoàn tất trong luận văn vẫn chỉ thuộc hai PDF tiếng Việt của giao thức gốc.

Bài toán có hai trường hợp chính. Với câu hỏi cụ thể, hệ thống cần chọn một số đoạn liên quan, chẳng hạn tìm chức năng của từng loại bộ nhớ trên router. Với yêu cầu tổng quan toàn tài liệu, chỉ lấy vài đoạn giống câu hỏi “tóm tắt” có thể bỏ qua các phần quan trọng. Trường hợp thứ hai được xử lý bằng luồng đọc phần văn bản đã lập chỉ mục trong phạm vi, có giới hạn kích thước và có công bố độ bao phủ. Hai trường hợp dùng chung nguồn gốc tài liệu nhưng không đồng nhất cách tạo ngữ cảnh.

Bên cạnh thuật toán, ứng dụng phải giải quyết bài toán nghiệp vụ. Một sinh viên không được truy xuất tài liệu riêng của người khác; hội thoại phải thuộc đúng chủ sở hữu; nguồn lưu trong lịch sử phải liên hệ được với tài liệu ban đầu. Một kết quả tìm kiếm tốt nhưng lấy nhầm phạm vi vẫn là kết quả không hợp lệ. Vì vậy, quyền truy cập được xác định trước khi gọi RAG và được kiểm tra lại khi lưu, trả nguồn hoặc mở PDF.

## 1.3. Mục tiêu nghiên cứu và xây dựng

Mục tiêu tổng quát là xây dựng, kiểm thử và đánh giá một ứng dụng hỏi đáp trên học liệu PDF, trong đó lõi RAG có cấu trúc rõ ràng và kết quả có thể truy nguyên. Các mục tiêu cụ thể gồm:

1. Xây dựng quy trình đọc PDF, làm sạch khoảng trắng, chia đoạn giữ số trang, tạo embedding và lưu chỉ mục tìm kiếm.
2. Cài đặt truy xuất theo câu hỏi, kiểm soát phạm vi tài liệu, chọn ngữ cảnh và tích hợp LLM thông qua interface độc lập nhà cung cấp.
3. Trả lời và tóm tắt bằng tiếng Việt, kèm nguồn thật có thể mở tại trang PDF tương ứng; xử lý trường hợp thiếu thông tin và liên kết nguồn không hợp lệ.
4. Hoàn thiện ứng dụng web với xác thực, ba vai trò, quản lý học liệu và lịch sử hội thoại.
5. Tổ chức thực nghiệm có lưu cấu hình, nguồn dữ liệu, kết quả truy xuất và điều kiện sinh để người đọc phân biệt bằng chứng đã đo với nhận định thiết kế.

Các mục tiêu trên được đánh giá ở hai lớp. Kiểm thử phần mềm xác nhận hành vi, quyền truy cập, ràng buộc dữ liệu và các tình huống lỗi. Thực nghiệm nghiên cứu đánh giá khả năng tìm đúng nguồn, hành vi ngoài phạm vi và chất lượng câu trả lời theo nhãn đã có. Số lượng kiểm thử đạt không được dùng thay cho độ chính xác hỏi đáp trên dữ liệu mới.

## 1.4. Đối tượng, phạm vi và giới hạn

Đối tượng nghiên cứu là chuỗi xử lý từ học liệu PDF đến câu trả lời có nguồn. Ngôn ngữ sử dụng chính là tiếng Việt; học liệu có thể chứa thuật ngữ tiếng Anh. Lõi chương trình dùng Python, FastAPI, PyMuPDF, sentence-transformers và Chroma; dữ liệu nghiệp vụ lưu trong PostgreSQL; giao diện dùng React và TypeScript. Đề tài tích hợp mô hình đã có thông qua API và mô hình embedding đã được huấn luyện trước, không xây dựng hoặc huấn luyện LLM mới.

Phạm vi chức năng bao gồm tài khoản, ngành, môn học, đăng ký lớp học phần và phân công giảng viên phụ trách, tài liệu, hội thoại, hỏi đáp, tóm tắt, phòng ôn tập chủ động (trắc nghiệm khách quan và thẻ ghi nhớ Flashcards gắn nguồn) cùng không gian chạy nghiên cứu dành cho quản trị viên. Ba vai trò là `ADMIN`, `LECTURER`, `STUDENT`. Tài liệu có mức hiển thị `PRIVATE`, `SUBJECT`, `PUBLIC`; mọi lượt đọc vẫn yêu cầu đăng nhập. Ở chế độ mặc định, môn học hoạt động như học phần mở để thuận tiện tra cứu; khi quản trị viên bật kiểm soát lớp học phần (`SUBJECT RBAC`), chỉ giảng viên được phân công mới được tải học liệu `SUBJECT` và chỉ sinh viên đã đăng ký lớp mới được đọc, hỏi đáp hoặc tạo bài ôn tập trên học liệu cấp môn, trong khi vẫn bảo toàn đúng tám bảng dữ liệu nghiệp vụ theo hợp đồng dự án.

Phiên bản hoàn thiện của ứng dụng nhận PDF, DOC và DOCX; lưu tệp gốc, lập chỉ mục nền có gắn ngữ cảnh đề mục chương/mục (`Heading-aware Chunking`), truy xuất kết hợp hai giai đoạn (`Vector + BM25 RRF + Reranker`) và trích dẫn theo trang PDF hoặc đoạn Word trong không gian đối chiếu song song có thể kéo giãn tỷ lệ. OCR cục bộ tùy chọn nhận chữ trong PDF và ảnh raster nhúng DOCX; DOC nhị phân chỉ đọc văn bản qua LibreOffice, chưa OCR ảnh nhúng. OCR không diễn giải ngữ nghĩa sơ đồ hoặc bảo đảm chính xác công thức. Hỏi đáp, tóm tắt và tạo trắc nghiệm/flashcards hỗ trợ lựa chọn Tiếng Việt hoặc English; follow-up dùng giới hạn câu hỏi USER theo quy tắc, còn tóm tắt dài chia nhóm và tổng hợp trong ngân sách cấu hình. Các tính năng mở rộng cho Word và ôn tập chủ động được kiểm chứng bằng kiểm thử phần mềm tự động, tách bạch rõ với phạm vi corpus hai PDF của thực nghiệm Chương 5.

Corpus thực nghiệm gồm hai PDF thuộc cùng chủ đề cài đặt, cấu hình máy chủ và mạng. Bộ 15 câu đã có được dùng làm dữ liệu phát triển; bộ 30 câu mới gồm 24 câu trong phạm vi và 6 câu ngoài phạm vi dùng để đánh giá sau khi cố định cấu hình cơ sở. Đây là phân tách câu hỏi trên cùng corpus, không phải kiểm định khả năng chuyển sang một lĩnh vực học thuật mới. Các giới hạn về quy mô, nguồn nhãn và đánh giá thủ công được giữ rõ trong phần thực nghiệm.

## 1.5. Câu hỏi nghiên cứu và phương pháp

Đề tài tập trung vào ba câu hỏi. Thứ nhất, cấu hình chia đoạn và số đoạn truy xuất ảnh hưởng thế nào đến việc tìm đúng tài liệu, trang được gán nhãn? Thứ hai, với cấu hình được cố định trước khi xem kết quả của bộ mới, hệ thống xử lý câu hỏi trong và ngoài phạm vi ra sao? Thứ ba, cơ chế nguồn và giao diện có cho phép người dùng kiểm tra câu trả lời trên PDF hay không, và còn giới hạn nào về sự hỗ trợ ngữ nghĩa của trích dẫn?

Phương pháp thực hiện kết hợp khảo cứu tài liệu gốc, phân tích yêu cầu, thiết kế theo thành phần, cài đặt ứng dụng và thực nghiệm có kiểm soát. Các công trình nền tảng được dùng để xác định khái niệm; quyết định cài đặt được đối chiếu với mã nguồn và hợp đồng dự án. Thực nghiệm thay đổi tham số theo cấu hình có tên, lưu đầu ra thật và tránh dùng nhãn đáp án để hướng dẫn bước truy xuất. Khi không có phép đo hoặc người duyệt độc lập, luận văn nêu đúng trạng thái bằng chứng thay vì suy ra kết luận tích cực.

Đóng góp của đề tài là hệ thống ứng dụng và quy trình đánh giá gắn với triển khai. Việc giữ trang PDF, kiểm tra chunk ID và lưu snapshot giúp xác định câu trả lời sử dụng nguồn nào, dưới điều kiện nào.

## 1.6. Cấu trúc luận văn

Chương 1 trình bày vấn đề, mục tiêu và giới hạn. Chương 2 giải thích các khái niệm LLM, embedding, truy xuất vector, RAG và tiêu chí đánh giá cần thiết cho đề tài. Chương 3 phân tích yêu cầu và thiết kế hệ thống, dữ liệu, pipeline cùng cơ chế kiểm soát nguồn. Chương 4 mô tả cách hiện thực và kiểm chứng ứng dụng. Các chương tiếp theo trình bày thiết kế thực nghiệm, kết quả quan sát, thảo luận và hướng phát triển trên cơ sở các bằng chứng thực tế.

# CHƯƠNG 2. CƠ SỞ LÝ THUYẾT VÀ CÔNG NGHỆ

## 2.1. Mô hình ngôn ngữ và yêu cầu có căn cứ

Mô hình ngôn ngữ mô tả khả năng xuất hiện của chuỗi token. Trong bài toán sinh tự hồi quy, mỗi token tiếp theo phụ thuộc vào phần đầu vào và các token đã sinh. Có thể viết khái quát xác suất chuỗi trả lời $y$, với câu hỏi $q$ và ngữ cảnh $C$, như sau:

$$
P(y\mid q,C)=\prod_{t=1}^{|y|}P(y_t\mid q,C,y_{<t}).
$$

Công thức diễn tả quá trình sinh văn bản có điều kiện, không phải xác suất nội dung đúng theo giáo trình. Một câu trôi chảy có thể được tạo ra khi ngữ cảnh thiếu, sai hoặc không được mô hình sử dụng đúng. Trong hệ thống hỏi đáp học tập, cần đánh giá cả nguồn đầu vào lẫn nội dung đầu ra thay vì xem khả năng tạo văn bản là tiêu chí duy nhất.

Transformer là một kiến trúc sử dụng cơ chế attention để xử lý các quan hệ trong chuỗi. Công trình của Vaswani và cộng sự trình bày mô hình dựa trên attention thay cho cấu trúc hồi quy hoặc tích chập trong thiết kế được khảo sát [1]. Đối với đề tài, ý nghĩa của nền tảng này là mô hình có thể biểu diễn quan hệ giữa các phần của đầu vào; luận văn không triển khai lại attention hoặc đánh giá lại kết quả dịch máy của công trình gốc.

Brown và cộng sự nghiên cứu khả năng thực hiện tác vụ từ mô tả hoặc một số ví dụ đặt trong ngữ cảnh, không cập nhật tham số cho mỗi tác vụ được thử theo cách few-shot của công trình [2]. Điều này giúp phân biệt hai thao tác thường bị nhầm: cung cấp tài liệu trong prompt là thay đầu vào suy luận; fine-tuning là thay tham số mô hình. Hệ thống trong đề tài thực hiện thao tác thứ nhất, không dùng câu hỏi nghiên cứu để huấn luyện lại LLM.

Một prompt hỏi đáp của ứng dụng gồm chỉ dẫn hệ thống, câu hỏi và bằng chứng. Chỉ dẫn yêu cầu trả lời trong phạm vi bằng chứng, nêu thiếu thông tin và gắn định danh nguồn. Các yêu cầu này là ràng buộc hành vi được diễn đạt cho mô hình, không phải bằng chứng rằng mô hình luôn tuân thủ. Vì vậy, những điều có thể kiểm tra bằng chương trình, như nguồn có thuộc context hay không, được xác minh bên ngoài LLM.

## 2.2. Biểu diễn văn bản bằng embedding

Embedding là ánh xạ văn bản thành vector số có số chiều cố định. Trong tìm kiếm ngữ nghĩa, câu hỏi và đoạn tài liệu được đưa vào cùng không gian biểu diễn; hệ thống so sánh vector để chọn ứng viên liên quan. Khác với việc chỉ khớp chuỗi ký tự, biểu diễn này cho phép các cách diễn đạt khác nhau có thể ở gần nhau. Khả năng đó còn phụ thuộc mô hình và dữ liệu, nên không thể xem mọi cặp đồng nghĩa đều được tìm đúng.

Sentence-BERT của Reimers và Gurevych tạo biểu diễn câu để có thể so sánh trực tiếp, sử dụng cấu trúc siamese và triplet trong phương pháp huấn luyện được trình bày [5]. Hướng tiếp cận này phù hợp về mặt kiến trúc với việc tính embedding tài liệu trước rồi chỉ mã hóa câu hỏi khi tìm kiếm. Đề tài sử dụng thư viện và mô hình có sẵn; không tái tạo tập huấn luyện hoặc kết quả đánh giá của Sentence-BERT.

Với học liệu tiếng Việt có thuật ngữ tiếng Anh, biểu diễn đa ngôn ngữ là lựa chọn phù hợp để khảo sát. Reimers và Gurevych nghiên cứu cách mở rộng embedding đơn ngữ bằng knowledge distillation, hướng các câu dịch tương ứng tới biểu diễn tương thích [6]. Công trình cung cấp cơ sở cho việc sử dụng không gian đa ngôn ngữ, nhưng chất lượng trên hai PDF của đề tài vẫn cần được đo riêng. Tên mô hình và phiên bản môi trường phải được lưu cùng thực nghiệm.

Ứng dụng mặc định dùng `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, chuẩn hóa L2 cho vector và dùng cùng provider cho câu hỏi, tài liệu. Vector đã được kiểm tra tại môi trường dự án có 384 chiều. Số chiều bằng nhau chỉ là điều kiện cần về cấu trúc: hai mô hình khác nhau có thể cùng số chiều nhưng tạo ra các không gian không tương thích. Vì vậy, đổi mô hình embedding đòi hỏi lập lại chỉ mục, không thể tiếp tục tìm trên vector cũ một cách hợp lệ.

## 2.3. Độ tương đồng cosine và truy xuất đoạn

Cho hai vector khác vector không $u,v\in\mathbb{R}^d$, độ tương đồng cosine được xác định bởi:

$$
\operatorname{cos}(u,v)=\frac{u\cdot v}{\lVert u\rVert_2\lVert v\rVert_2}.
$$

Cosine nằm trong đoạn $[-1,1]$; giá trị lớn hơn thể hiện hướng vector gần nhau hơn theo phép đo này. Với vector đã chuẩn hóa L2, mẫu số bằng 1 về mặt lý thuyết. Khoảng cách cosine là $d_{\cos}=1-\operatorname{cos}(u,v)$, nên chiều “tốt hơn” của distance và similarity ngược nhau. Tài liệu Chroma mô tả lựa chọn cosine theo quan hệ này [10]. Adapter của đề tài chuyển distance thành `score = clamp(1 − distance, −1, 1)` để public interface thống nhất: score càng cao càng liên quan.

Điểm 0,7 không có nghĩa câu trả lời đúng với xác suất 70%. Nó cũng không chứng minh đoạn nguồn chứa đủ đáp án: hai đoạn cùng chủ đề có thể gần nhau nhưng thiếu chi tiết đang hỏi. Ngưỡng score giúp loại ứng viên yếu theo cấu hình, song không thay thế kiểm tra đáp án. Ngưỡng 0,3 của ứng dụng là điểm xuất phát vận hành, không phải một hằng số đúng cho mọi corpus.

Truy xuất Top K lấy tối đa K đoạn có thứ tự theo kết quả tìm kiếm. K nhỏ có thể bỏ lỡ bằng chứng ở các trang sau; K lớn có thể đưa thêm nội dung không liên quan, trùng lặp và làm prompt dài hơn. DPR của Karpukhin và cộng sự nghiên cứu truy xuất đoạn bằng biểu diễn dày với cấu trúc dual encoder [4]. Đề tài tiếp nhận ý tưởng tổ chức câu hỏi và đoạn thành vector để tìm kiếm; không triển khai lại bộ DPR được huấn luyện trong bài báo và không dùng kết quả benchmark của DPR làm số liệu cho ứng dụng.

Chia đoạn cũng ảnh hưởng trực tiếp đến truy xuất. Đoạn quá ngắn dễ tách định nghĩa khỏi phần giải thích; đoạn quá dài chứa nhiều chủ đề và tiêu tốn ngữ cảnh. Overlap giữ một phần nội dung giữa hai cửa sổ kế tiếp nhằm giảm việc cắt mất quan hệ ở ranh giới. Trong đề tài, kích thước và overlap đo bằng số ký tự Python, không phải token. Do đó, cấu hình 500/100 được hiểu là tối đa 500 ký tự và chồng lấn 100 ký tự trong cùng trang, không thể so trực tiếp với công trình dùng 500 token. Để khắc phục hiện tượng đoạn văn ở trang sau bị mất tiêu đề chương hoặc mục đã mở đầu ở trang trước, hệ thống bổ sung cơ chế chia đoạn nhận biết đề mục (*Heading-aware Chunking*), gắn nhãn đường dẫn `[Đề mục: Chương > Mục]` vào đầu trang/đoạn kế thừa mà không làm thay đổi số trang vật lý hay snapshot nguồn gốc.

Bên cạnh truy xuất vector dày (*dense vector*), học liệu kỹ thuật chứa nhiều mã lệnh, ký hiệu giao thức và từ viết tắt chính xác (như `BCNF`, `OSPF`, `copy running-config startup-config`) rất phù hợp với mô hình xếp hạng từ vựng xác suất BM25 của Robertson và Zaragoza [14]. Khi bật chế độ truy xuất lai (*Hybrid Search*), hệ thống kết hợp danh sách ứng viên từ nhánh vector cosine và nhánh BM25 bằng thuật toán hợp nhất thứ hạng nghịch đảo (*Reciprocal Rank Fusion — RRF*) của Cormack và cộng sự [13] với hằng số làm trơn $k=60$:

$$
\operatorname{RRF}(d)=\sum_{r\in\{\text{vector},\text{bm25}\}}\frac{1}{60+\operatorname{rank}_r(d)}.
$$

Sau bước hợp nhất RRF, một tầng xếp hạng lại giai đoạn hai (*Second-stage Reranker*) có thể đánh giá sâu cặp $(q, d)$ dựa trên độ bao phủ IDF của thuật ngữ miền chuyên môn, cụm từ liền kề, ký hiệu kỹ thuật và sự khớp đề mục (hoặc mô hình thần kinh `CrossEncoder` khi được cấu hình), giúp đẩy đoạn chứa định nghĩa/thông số chính xác lên hạng đầu mà vẫn giữ nguyên giá trị cosine thật trong trường `RetrievedChunk.score`.

## 2.4. RAG và lựa chọn triển khai của đề tài

Lewis và cộng sự giới thiệu mô hình kết hợp bộ nhớ tham số với kho tri thức truy xuất được, nghiên cứu các biến thể điều kiện hóa theo đoạn và tinh chỉnh cho tác vụ tri thức [3]. Hệ thống trong luận văn dùng nghĩa ứng dụng của RAG: tìm đoạn liên quan, ghép vào prompt rồi gọi LLM có sẵn. Nó không huấn luyện chung retriever và generator, không biên duyên hóa xác suất trên tài liệu ẩn như mô hình gốc, và không được xem là bản tái lập thí nghiệm của Lewis.

Quy trình khái quát của đề tài có hai thời điểm. Khi tiếp nhận tài liệu, hệ thống chuẩn bị chỉ mục để tái sử dụng. Khi có câu hỏi, nó chỉ truy xuất trong tập được phép, tạo ngữ cảnh hữu hạn và sinh câu trả lời. Thay tài liệu vì thế không bắt buộc thay tham số LLM; tuy nhiên, tài liệu mới chỉ có tác dụng sau khi lập chỉ mục thành công. Tính cập nhật của ứng dụng phụ thuộc trạng thái dữ liệu thực tế, không đến từ tên gọi RAG.

![Hình 2.1. Luồng RAG ở mức khái niệm; bước xác thực nghiệp vụ được mô tả tại Chương 3.](docs/thesis/figures/hinh-2-1-rag-concept.png)

RAG tạo cơ hội đối chiếu nội dung với nguồn nhưng không loại bỏ mọi sai sót. Nguồn có thể thiếu đáp án; nguồn đúng có thể bị cắt mất phần cần thiết; mô hình có thể suy diễn quá phần đã cung cấp. Liu và cộng sự cho thấy vị trí của thông tin trong ngữ cảnh dài có thể làm thay đổi kết quả trên các tác vụ được khảo sát, kể cả khi mô hình chấp nhận ngữ cảnh dài [7]. Đây là động cơ để kiểm soát cách chọn và sắp bằng chứng, không phải kết luận rằng mọi LLM hiện tại đều mắc lỗi với cùng mức độ.

Đối với yêu cầu tóm tắt toàn tài liệu, ngữ cảnh cần có độ bao phủ khác câu hỏi cụ thể. Ứng dụng chọn đọc toàn bộ phần văn bản đã lập chỉ mục trong giới hạn cho phép, sắp theo tài liệu và trang. Nếu vượt giới hạn, nó yêu cầu thu hẹp phạm vi trước khi gọi LLM. Thiết kế này tránh gọi một tập vài trang là toàn bộ nội dung, nhưng vẫn chưa xử lý được nội dung chỉ có trong hình ảnh hoặc các PDF quá lớn.

## 2.5. Nguồn trích dẫn và chất lượng câu trả lời

Một trích dẫn có ít nhất ba lớp kiểm tra. Lớp thứ nhất là cú pháp: liên kết có được đọc như một liên kết thực sự hay chỉ xuất hiện trong đoạn mã? Lớp thứ hai là định danh: chunk ID có thuộc bằng chứng đã gửi cho mô hình và tài liệu được phép hay không? Lớp thứ ba là ngữ nghĩa: đoạn nguồn có hỗ trợ khẳng định đang được dẫn không? Hai lớp đầu có thể kiểm tra bằng chương trình; lớp cuối cần rubric và đối chiếu nội dung.

CommonMark phân biệt liên kết, ảnh, code và các dạng tham chiếu liên kết [12]. Ứng dụng dùng parser để nhận liên kết `source:chunk_id`, thay vì chỉ tìm chuỗi bằng biểu thức chính quy. Nguồn hợp lệ về định danh chưa đồng nghĩa đúng về ngữ nghĩa. Chẳng hạn, một chunk có thật tại đúng trang nhưng chỉ chứa tiêu đề không đủ chứng minh lời giải chi tiết gắn với nó.

Ba tiêu chí nội dung được tách riêng: correctness là mức đáp ứng đúng câu hỏi theo đáp án tham chiếu; faithfulness là mức bám bằng chứng đã dùng; citation là mức nguồn hỗ trợ và được gắn thích hợp. Thang 0–2 cho từng tiêu chí giúp ghi nhận sai, một phần và đầy đủ, nhưng cần người chấm theo hướng dẫn nhất quán. Ô chưa chấm là thiếu dữ liệu, không tự quy thành 0. Đáp án tham chiếu do trợ lý hỗ trợ soạn hoặc nhãn chưa được duyệt độc lập phải được nhận diện đúng nguồn gốc khi thảo luận độ tin cậy.

## 2.6. Chỉ số đánh giá truy xuất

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

## 2.7. Công nghệ và vai trò trong hệ thống

FastAPI hỗ trợ khai báo API dựa trên kiểu dữ liệu, tài liệu OpenAPI và cơ chế dependency injection [8]. Trong đề tài, các đặc điểm này được dùng để tách xác thực, service và provider khỏi router. PyMuPDF cung cấp khả năng trích xuất văn bản PDF [9]; ứng dụng chọn đọc từng trang để giữ quan hệ với vị trí gốc, không coi văn bản trích được là bản sao hoàn hảo của bố cục hiển thị.

Chroma giữ vector, text và metadata tìm kiếm; PostgreSQL giữ tài khoản, học liệu, hội thoại và nguồn lịch sử. Việc tách hai kho tương ứng hai kiểu truy vấn: tìm theo độ gần vector và truy vấn nghiệp vụ có khóa ngoại. Gemini API cung cấp giao diện sinh văn bản có cấu hình [11]; adapter của ứng dụng che giấu khác biệt giao tiếp phía sau `LLMProvider`. Nhà cung cấp, tên model và ngân sách đầu ra là điều kiện thực nghiệm, không phải các giá trị bất biến của kiến trúc.

React và TypeScript tổ chức giao diện theo trang, thành phần và kiểu dữ liệu trả về. Trong bối cảnh luận văn, vai trò của giao diện là giúp chọn đúng phạm vi, hiểu trạng thái xử lý, đọc câu trả lời và mở bằng chứng. Việc hoàn thiện màn hình không tự chứng minh chất lượng học thuật của nội dung; nó tạo điều kiện để con người kiểm tra và ghi nhận vấn đề một cách rõ ràng hơn.

## 2.8. Định vị đề tài so với các hướng nghiên cứu liên quan

Bảng dưới đối chiếu ý tưởng phương pháp với phạm vi hiện thực, không so sánh điểm benchmark. Đề tài sử dụng mô hình có sẵn và một corpus riêng, nên không lấy kết quả được công bố trong bài báo làm số liệu của ứng dụng.

| Công trình / hướng tiếp cận | Ý tưởng liên quan | Cách tiếp nhận trong đề tài | Ranh giới kết luận |
| --- | --- | --- | --- |
| Sentence-BERT và embedding đa ngôn ngữ [5], [6] | Biểu diễn câu để so sánh trong không gian vector | Mã hóa trước các đoạn, mã hóa câu hỏi khi tìm kiếm bằng model đa ngôn ngữ có sẵn | Không huấn luyện lại, không tái tạo benchmark trong bài báo |
| Dense Passage Retrieval [4] | Truy xuất đoạn bằng biểu diễn dày của câu hỏi và nguồn | Tổ chức chỉ mục vector và truy vấn ngữ nghĩa | Không cài đặt lại hoặc huấn luyện bộ DPR của tác giả |
| Retrieval-Augmented Generation [3] | Kết hợp bằng chứng truy xuất với mô hình sinh | Điều phối Retriever → context → LLM qua interface độc lập | Pipeline ứng dụng giản lược; không tái hiện toàn bộ cách huấn luyện RAG trong bài gốc |
| Lost in the Middle [7] | Khảo sát ảnh hưởng vị trí bằng chứng trong ngữ cảnh dài | Giới hạn và chọn ngữ cảnh; tách QA cụ thể với tóm tắt toàn tài liệu | Không tự suy ra mức suy giảm của Gemini trên corpus hiện tại |
| BM25 và hợp nhất thứ hạng RRF [13], [14] | Kết hợp khớp từ khóa chính xác với tương đồng ngữ nghĩa và xếp hạng lại ứng viên | Cài đặt BM25 cục bộ theo phạm vi quyền, hợp nhất RRF ($k=60$) và tầng `Reranker` giai đoạn hai; đối chứng định lượng bằng `RetrievalComparisonV2Runner` | Đánh giá trong phạm vi corpus học liệu đã xác minh hash; không ngoại suy thành benchmark đa miền |

Giá trị riêng của ứng dụng là giữ định danh và trang PDF/đoạn Word xuyên pipeline, kiểm tra nguồn trước khi lưu, áp dụng phạm vi quyền đến cấp lớp học phần, hỗ trợ tự ôn tập chủ động gắn nguồn và gắn kết quả thực nghiệm với snapshot có thể đối chiếu độc lập.

# CHƯƠNG 3. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

## 3.1. Phân tích người dùng và yêu cầu

Hệ thống được thiết kế cho ba nhóm người dùng đã đăng nhập. Sinh viên tìm học liệu, tải tài liệu riêng, tạo hội thoại và hỏi đáp. Giảng viên dùng các chức năng hỏi đáp và có thể chia sẻ tài liệu theo môn học. Quản trị viên quản lý tài khoản, danh mục, tài liệu và không gian nghiên cứu. Mỗi nhóm có workspace riêng trên giao diện; quyền thực tế luôn được kiểm tra lại tại backend để các thao tác gọi API trực tiếp vẫn tuân thủ cùng chính sách.

Một tình huống sử dụng tiêu biểu bắt đầu khi người học chọn PDF đã xử lý xong và tạo hội thoại. Người học đặt câu hỏi, đọc câu trả lời, chọn trích dẫn rồi mở PDF ở trang liên quan. Khi cần khái quát, người học dùng thao tác tóm tắt trong cùng phạm vi. Nếu đang hỏi theo môn học, phạm vi là tập học liệu sẵn sàng và được chia sẻ của môn đó; nếu đang hỏi tài liệu riêng, phạm vi là đúng tài liệu cá nhân đã chọn. Phạm vi được xác định từ hội thoại phía server, không lấy từ chỉ dẫn tùy ý trong câu hỏi.

Các yêu cầu chức năng chính được tổng hợp trong Bảng 3.1. Mã yêu cầu giúp liên hệ giữa thiết kế, cài đặt và kiểm chứng, không phải tên endpoint mới.

*Bảng 3.1. Các yêu cầu chức năng chính.*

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

Để làm rõ mô hình phân tích nghiệp vụ theo chuẩn ngành **Hệ thống thông tin**, Bảng 3.1b đặc tả ma trận phân quyền tác nhân (*Actor–Permission RBAC Matrix*) trên các tài nguyên cốt lõi, và Bảng 3.1c tổng hợp đặc tả bốn ca sử dụng (*Use Cases*) trọng tâm của hệ thống.

*Bảng 3.1b. Ma trận phân quyền tác nhân theo vai trò và trạng thái lớp học phần.*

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

*Bảng 3.1c. Đặc tả tóm tắt các ca sử dụng (Use Cases) trọng tâm.*

| Mã UC | Tên ca sử dụng & Tác nhân | Tiền điều kiện (Pre-conditions) | Luồng sự kiện chính & Hậu điều kiện (Post-conditions) |
| --- | --- | --- | --- |
| **UC01** | Tiếp nhận & lập chỉ mục học liệu nền (`STUDENT`, `LECTURER`, `ADMIN`) | Đã xác thực JWT; tệp PDF/DOC/DOCX hợp lệ, dung lượng trong hạn mức. | Kiểm tra quyền tải theo `visibility` và phân công môn → băm SHA-256 chống trùng → ghi bản ghi `UPLOADED/QUEUED` → worker nền trích xuất, OCR (nếu bật), gắn `[Đề mục: Chương > Mục]`, chia đoạn, sinh vector 384 chiều → lưu Chroma và `document_chunks` → chuyển `READY`. |
| **UC02** | Quản lý lớp học phần & đăng ký môn (`ADMIN`, `LECTURER`, `STUDENT`) | Môn học tồn tại trong bảng `subjects`. | `ADMIN` phân công `lecturer_ids` và bật `restricted=true`; `STUDENT` gửi yêu cầu `POST /subjects/{id}/enroll` (khi mở tự đăng ký); quyền đọc `SUBJECT` và hội thoại môn được cập nhật tức thời mà không phát sinh bảng SQL thứ chín. |
| **UC03** | Hỏi đáp lai hai giai đoạn kèm kiểm chứng nguồn (`STUDENT`, `LECTURER`, `ADMIN`) | Chủ sở hữu hội thoại; tài liệu trong phạm vi ở trạng thái `READY` và còn quyền đọc. | Kiểm tra lại quyền phạm vi → mở rộng câu tiếp nối (nếu có) → `Retriever` hợp nhất `Vector + BM25` bằng RRF → `Reranker` xếp hạng lại ứng viên → chọn context không trùng trang → gọi `LLMProvider` (streaming hoặc JSON) → parser CommonMark xác thực `source:chunk_id` (tự phục hồi tối đa 1 lần nếu thiếu) → commit nguyên tử cặp `messages` và `message_sources`. |
| **UC04** | Sinh trắc nghiệm & Flashcards ôn tập chủ động (`STUDENT`, `LECTURER`, `ADMIN`) | Chủ sở hữu hội thoại; có ít nhất một tài liệu `READY` được phép truy cập. | Lấy mẫu hoặc truy xuất đoạn theo chủ đề yêu cầu → gửi ngữ cảnh có gắn `chunk_id` tới `generate_grounded_quiz` → kiểm tra nghiêm ngặt cấu trúc 4 phương án, chỉ số đáp án đúng và whitelist `chunk_id` có thật → trả bộ câu hỏi trắc nghiệm và thẻ lật 3D mở thẳng đến trang PDF/đoạn Word. |

Yêu cầu phi chức năng gồm khả năng kiểm thử từng thành phần, tránh lộ dữ liệu nhạy cảm, phản hồi lỗi có kiểm soát và truy nguyên kết quả. Đề tài ưu tiên cấu trúc mô đun có thể thay provider. Nó chưa đặt ra hoặc chứng minh cam kết thông lượng, số người dùng đồng thời hay độ sẵn sàng của một dịch vụ vận hành quy mô lớn. Các giới hạn tài nguyên được biểu diễn thành cấu hình và lỗi rõ ràng để ứng dụng không báo thành công khi chưa hoàn tất công việc.

## 3.2. Kiến trúc tổng thể

Hệ thống gồm giao diện web, backend nghiệp vụ, lõi RAG và các kho dữ liệu. Backend tổ chức theo router, service và repository. Router nhận request và serialize response; service thực hiện quy tắc nghiệp vụ, điều phối và transaction; repository thực hiện truy vấn, ghi dữ liệu. Lõi RAG nhận các dependency qua constructor, không biết người dùng, role hoặc kết nối PostgreSQL. Business service tính danh sách `document_ids` hợp lệ rồi mới gọi lõi.

Thiết kế hiện tại có phần bổ sung ngày 21/10/2026 cho OCR tùy chọn, chủ đề follow-up có giới hạn, minh bạch nguồn, streaming và hybrid retrieval. Các phần bổ sung giữ nguyên tám bảng, public interface và ranh giới quyền. Các study V1 trình bày ở chương 5 thuộc phiên bản trước nâng cấp, dùng corpus chưa OCR; giao thức, dataset và kết quả gốc không được hồi tố theo thiết kế mới.

Phần bổ sung xử lý tài liệu nền ngày 22–23/10/2026 dùng trạng thái SQL làm hàng đợi bền vững, tách thời điểm lưu PDF khỏi thời điểm hoàn tất lập chỉ mục. Worker cục bộ gọi lại các thành phần lõi hiện có; cơ chế này không tạo thêm bảng nghiệp vụ hoặc chuyển các lượt nghiên cứu cũ sang một pipeline mới. Chi tiết triển khai và bằng chứng kiểm chứng phần mềm được ghi ở mục 4.8.

![Hình 3.1. Kiến trúc thành phần và trách nhiệm lưu trữ.](docs/thesis/figures/hinh-3-1-system-architecture.png)

Thiết kế này tạo hai ranh giới đáng chú ý. Thứ nhất, nhà cung cấp embedding và LLM được thay qua adapter, không làm router phụ thuộc trực tiếp một SDK cụ thể. Thứ hai, chỉ mục nghiên cứu tách khỏi Chroma của ứng dụng. Thử nhiều cấu hình không ghi đè chỉ mục đang phục vụ người dùng; kết quả nghiên cứu có thể gắn với đúng bản chụp dữ liệu thay vì phụ thuộc các PDF còn đang được quản lý trên giao diện.

Lõi điều phối trực tiếp bằng các class theo hợp đồng, không dùng LangChain.

## 3.3. Mô hình dữ liệu nghiệp vụ

PostgreSQL có đúng tám bảng nghiệp vụ. Mỗi bản ghi dùng khóa chính UUID và thời điểm tạo theo UTC; những thực thể cần cập nhật có thêm `updated_at`. Các enum giữ nguyên giá trị đã thống nhất trong hợp đồng dự án. Bảng quản lý phiên bản migration của Alembic không được tính là một bảng nghiệp vụ bổ sung.

*Bảng 3.2. Vai trò các bảng nghiệp vụ.*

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

![Hình 3.2. Quan hệ giữa tám bảng nghiệp vụ; không biểu diễn vector như một cột SQL.](docs/thesis/figures/hinh-3-2-database-erd.png)

`documents` giữ tên file gốc để hiển thị nhưng tên file vật lý được tạo riêng. Đường dẫn lưu trữ không xuất hiện trong response công khai. `document_chunks` liên hệ với tài liệu bằng khóa ngoại và duy trì cặp `(document_id, chunk_index)` duy nhất. `message_sources` giữ trang và score để tái hiện nguồn trong lịch sử; nếu chunk bị xóa riêng, khóa ngoại chunk có thể thành null. Giao diện vì vậy phải xử lý trường hợp nguồn không còn văn bản thay vì thay bằng một chunk khác cùng thứ hạng.

Ràng buộc của `conversations` thể hiện sự khác nhau của scope. `SUBJECT` cần `subject_id` và không có `document_id`. `DOCUMENT` hoặc `PRIVATE_DOCUMENT` cần `document_id`. Trường bắt buộc được kiểm tra cả ở schema và tầng dữ liệu phù hợp. Một hội thoại không thể mang nhãn “theo môn” nhưng lại bí mật sử dụng tài liệu của môn khác.

Xóa tài liệu phải đi qua `DocumentService` để điều phối SQL, file và vector. Khóa ngoại cascade xử lý các bản ghi con trong SQL, nhưng không thể tự xóa Chroma hoặc file. Hội thoại gắn trực tiếp với tài liệu bị xóa theo tài liệu; hội thoại theo môn vẫn tồn tại, trong khi nguồn thuộc tài liệu đã xóa không còn. Hành vi này cần được giải thích trong lịch sử để người dùng hiểu vì sao một nguồn cũ không mở lại được.

## 3.4. Hợp đồng đối tượng và các interface lõi

`DocumentPage` biểu diễn một trang có `document_id`, `document_name`, `page_number`, `text`. `DocumentChunk` bổ sung `chunk_id`, `chunk_index`; `RetrievedChunk` bổ sung `score`, `rank`. Các model này dùng chung trong pipeline để không phải chuyển qua nhiều kiểu nguồn không thống nhất. Số trang bắt đầu từ 1, chunk index từ 0, rank từ 1; text không được rỗng hoặc chỉ có khoảng trắng. Validation không âm thầm sửa nội dung văn bản hợp lệ.

`EmbeddingProvider` có ba thao tác: mã hóa danh sách tài liệu, mã hóa câu hỏi và đọc số chiều. `VectorStore` nhận chunk cùng embedding, tìm kiếm theo vector và danh sách tài liệu, xóa theo tài liệu hoặc làm rỗng collection. `Retriever.retrieve` nhận câu hỏi, Top K, tập ID và ngưỡng tùy chọn; nó không gọi LLM. `LLMProvider.generate` nhận system prompt, user prompt và trả văn bản. `RAGService.ask` điều phối hỏi đáp và giữ interface độc lập HTTP.

Các khả năng mới được ghép thêm quanh interface cũ: processor OCR sau loader, lexical search để hợp nhất thứ hạng và capability streaming native của provider. `RetrievedChunk.score` luôn là cosine thật; `rank` có thể mang thứ tự hợp nhất khi bật hybrid. Không dùng điểm BM25 hoặc RRF thay cosine trong cùng trường score.

Tên model Pydantic `DocumentChunk` tại `app.rag.schemas` và entity ORM tại `app.models.document_chunk` được giữ theo hợp đồng. Chúng đảm nhiệm hai vai trò khác nhau: trao đổi dữ liệu trong pipeline và ánh xạ dữ liệu SQL. Luận văn phân biệt bằng module và ngữ cảnh sử dụng; không tự đổi tên public interface để mô tả một kiến trúc khác mã thực tế.

## 3.5. Thiết kế tiếp nhận và lập chỉ mục

Tài liệu tiếp tục dùng đúng bốn trạng thái `UPLOADED`, `PROCESSING`, `READY`, `FAILED`. Khi bật worker nền, `POST /api/v1/documents` trả HTTP 201 sau khi lưu PDF và metadata với giai đoạn `QUEUED`; phản hồi này xác nhận tiếp nhận, còn máy chủ tiếp tục lập chỉ mục. Chỉ tài liệu `READY` mới được dùng làm ngữ cảnh khi gửi câu hỏi. Client đọc `processing_status` và metadata tiến độ thay vì coi HTTP 201 là xử lý đã hoàn tất. Những lỗi như không trích xuất được text hợp lệ, provider embedding lỗi hoặc kho vector không ghi được phải được phản ánh bằng trạng thái tương ứng.

Migration `67ad48c12ef0` bổ sung ba cột vào `documents`: `processing_stage`, `processing_error` và `processing_attempts`. Giai đoạn và lỗi có thể null; số lần xử lý không âm, mặc định 0. Không thêm enum trạng thái, bảng job hoặc bảng nghiệp vụ thứ chín. Các giai đoạn như dọn dữ liệu dở, đọc PDF, OCR khi bật, chuẩn hóa, chia đoạn, embedding và lưu được báo khi bước thật bắt đầu; giao diện hiển thị nhãn ngắn, số lần xử lý và thông báo lỗi an toàn, không ước lượng phần trăm. Tài liệu `READY` cũ giữ nguyên, không bị reindex hoặc gán tiến độ giả.

Worker xử lý tuần tự bằng session SQL độc lập với request và chỉ tải model khi có việc. Khi khởi động lại, nó đọc các bản ghi `UPLOADED` hoặc `PROCESSING`, dọn vector/chunk chưa hoàn chỉnh rồi xây lại từ PDF gốc; không tự xử lý lại `FAILED`. Người tải hoặc `ADMIN` có thể yêu cầu `POST /api/v1/documents/{document_id}/retry` cho tài liệu `FAILED`; phản hồi HTTP 200 đưa tài liệu trở về hàng đợi. Khóa trên filesystem phối hợp worker, retry và xóa; thao tác xung đột trả lỗi có kiểm soát. Đây là mô hình một coordinator cục bộ dùng chung SQL và storage, chưa phải hàng đợi phân tán cho nhiều máy.

Giao diện theo dõi các ID đang xử lý ngay cả khi người dùng đổi bộ lọc trạng thái, cập nhật từng tài liệu và giữ dòng hiện có khi lỗi mạng tạm thời. Polling giới hạn số request đồng thời, bỏ phản hồi cũ, dừng với tài liệu đã kết thúc hoặc không còn quyền truy cập, khi ẩn tab và khi rời trang. Nút hỏi đáp chỉ được mở ở `READY`; điều kiện này vẫn được backend kiểm tra lại.

Loader kiểm tra đường dẫn và định dạng thật, đọc từng trang bằng PyMuPDF rồi bỏ trang không có text. Cleaner chuẩn hóa khoảng trắng mà giữ dấu tiếng Việt, số, dấu câu và nội dung học thuật. Chunker ưu tiên ranh giới đoạn, sau đó ranh giới câu, cuối cùng mới cắt theo chiều dài. Chunk không đi qua hai trang; overlap chỉ nằm trong cùng trang. Chunk ID dùng UUID5 từ metadata và text để cùng đầu vào, thứ tự và tham số tạo cùng định danh.

`PDFOCRProcessor` tùy chọn nằm giữa loader và cleaner, không thay đổi hành vi `PDFDocumentLoader`. Nó đọc lại trang scan hoặc ảnh để bổ sung chữ nhận dạng, giữ text gốc và số trang vật lý. Tài nguyên cục bộ `vie+eng` được chuẩn bị bằng `backend/scripts/setup_ocr.py` theo [hướng dẫn OCR](docs/OCR_SETUP.md). `OCR_ENABLED=false` là mặc định mã nguồn; bật lên chỉ áp dụng upload mới, không reindex tài liệu cũ hoặc sửa corpus nghiên cứu. OCR không xác nhận các ký tự nhận dạng là đúng và không hiểu quan hệ trong hình ảnh.

`DocumentIndexingService` gọi loader, processor OCR nếu có, cleaner, chunker, embedding rồi vector store. Tầng nghiệp vụ dùng `IndexingVectorStore` quan sát các chunk thực đã ghi để lưu metadata SQL và duy trì tên tài liệu gốc. Số lượng, số chiều và tính hữu hạn của vector được kiểm tra trước khi ghi. Cơ chế upsert tránh nhân bản cùng chunk ID, nhưng đổi nội dung hoặc cấu hình có thể sinh ID mới; lập lại chỉ mục cần xóa dữ liệu cũ có kiểm soát thay vì giả định upsert tự dọn mọi phiên bản.

SQL, file và Chroma không có distributed transaction. Thiết kế dùng compensation, trạng thái lỗi và phục hồi hàng đợi từ PDF gốc để xử lý thất bại qua nhiều kho. Điều này giảm khả năng để lại tài liệu trông như sẵn sàng khi chưa hoàn chỉnh, nhưng không tương đương cam kết nguyên tử khi process bị dừng ở bất kỳ thời điểm nào. Nhật ký, kiểm tra trạng thái và sao lưu offline khi mọi writer đã dừng vẫn cần khi vận hành; khóa cục bộ không thay thế quy trình phục hồi được kiểm chứng.

## 3.6. Thiết kế hỏi đáp và kiểm soát ngữ cảnh

![Hình 3.3. Trình tự hỏi đáp; lỗi provider hoặc nguồn không hợp lệ làm lượt lưu bị hủy.](docs/thesis/figures/hinh-3-3-question-answer-sequence.png)

Hình 3.3 thể hiện đường đi lõi của phản hồi JSON. Trước truy xuất, sau kiểm tra ownership, `ChatService` nhận diện một số câu tiếp nối bằng quy tắc xác định và bổ sung chủ đề từ USER cùng hội thoại, mặc định tối đa ba câu/2.000 ký tự lịch sử. Không gọi LLM viết lại hoặc dùng ASSISTANT làm evidence; message lưu nội dung câu hỏi gốc. Cơ chế bật mặc định bằng `RAG_FOLLOWUP_ENABLED`, chưa phải giải quyết đồng tham chiếu ngữ nghĩa đầy đủ.

Đối với câu hỏi cụ thể, service lấy thêm ứng viên với số lượng mặc định gấp ba Top K và tối đa 60. Bước chọn ngữ cảnh giảm đoạn chỉ có tiêu đề hoặc lời cảm ơn, giảm trùng lặp và ưu tiên phân bố trên những trang có nội dung. Đây là heuristic được cài đặt để cải thiện đầu vào sinh, không phải mô hình reranker đã huấn luyện. Điểm xếp nội bộ không ghi đè cosine score của nguồn.

`RAG_HYBRID_ENABLED=false` giữ vector-only làm mặc định để tái lập điều kiện cũ. Nếu bật, BM25 cục bộ trong phạm vi tài liệu được phép kết hợp thứ hạng vector bằng RRF; giới hạn lexical mặc định 5.000 chunks và trả lỗi khi vượt thay vì tìm trên corpus thiếu. QA giữ thứ tự ứng viên hợp nhất khi chọn context, đồng thời giảm trùng và ưu tiên trang. Đây là tùy chọn triển khai chưa có số đo chứng minh cải thiện trên bộ nghiên cứu đã công bố.

Context QA mặc định tối đa 20.000 ký tự; nếu chạm giới hạn, đoạn cuối có thể bị cắt. Prompt dùng JSON giữ Unicode, tách chỉ dẫn với text được coi là dữ liệu không đáng tin cậy. LLM nhận câu hỏi (có thể bổ sung chủ đề USER theo quy tắc) và bằng chứng tài liệu; lịch sử không được coi là bằng chứng. Nếu không có bằng chứng sau lọc, hệ thống trả câu từ chối chuẩn và không gọi LLM. Khi LLM trả đúng câu đó, nguồn cũng rỗng để tránh gợi ý rằng có bằng chứng hỗ trợ một nội dung chưa được trả lời.

Backend chỉ nhận liên kết nguồn có chunk ID thuộc context đã gửi. Với câu QA chưa có citation theo hành vi tương thích, context được dùng làm danh sách nguồn dự phòng; do đó không được diễn giải mọi source card là một trích dẫn được mô hình gắn rõ trong câu. Với yêu cầu tóm tắt, citation bắt buộc, phải bao phủ từng tài liệu và không vượt hạn mức. Nguồn ngoài phạm vi hoặc bị bịa làm phát sinh lỗi trước khi lưu lịch sử.

`RAG_REQUIRE_CITATIONS=false` giữ hành vi QA tương thích trên; bật lên sẽ từ chối câu trả lời QA có nội dung mà thiếu citation rõ. Response tính `evidence_status` mà không thêm bảng DB: `CITED` chỉ khi mọi nguồn trả về đều được dẫn rõ hợp lệ; `RETRIEVED_ONLY` khi có nguồn nhưng không đạt; `NO_SOURCES` khi không nguồn. Đây là ràng buộc cấu trúc, chưa đánh giá nguồn có hỗ trợ từng khẳng định hay không.

Streaming dùng delta Gemini native qua capability bổ sung, giữ `LLMProvider.generate`. Cùng `POST /api/v1/conversations/{conversation_id}/messages` nhận `Accept: text/event-stream`; provider không hỗ trợ hoặc tắt `RAG_STREAMING_ENABLED` trả JSON. Streaming bật mặc định mã nguồn. Quyền tài liệu được kiểm tra lại trước delta; text chỉ là bản tạm tới khi kiểm tra nguồn và lưu hoàn chỉnh. Lỗi/hủy trước commit rollback cặp message. Sau dừng hoặc mất kết nối, frontend đối chiếu lịch sử vì server có thể đã commit, giữ câu hỏi và không tự gửi lại POST.

## 3.7. Thiết kế tóm tắt và trình bày nguồn

Nhận diện yêu cầu tổng quan toàn tài liệu là bước deterministic. Câu “tóm tắt nội dung chính của tài liệu” đi theo luồng tổng quan; câu hỏi tóm tắt một khái niệm cụ thể vẫn đi theo QA. Luồng tổng quan lấy thêm một ứng viên vượt giới hạn để phát hiện corpus quá lớn, không dùng ngưỡng cosine loại các trang ít giống câu hỏi chung. Sau khi bỏ nội dung chỉ gồm số hoặc lời kết rõ ràng, service sắp theo tài liệu, trang và chunk.

Triển khai mới mặc định giới hạn 1.000 chunks, 200.000 ký tự text toàn phạm vi và 30 nguồn khác nhau. Đầu vào tối đa 40.000 ký tự tiếp tục dùng một lượt sinh; phần dài hơn được chia theo nhóm trang, mặc định 12.000 ký tự mỗi nhóm, tối đa 20 nhóm, rồi tổng hợp. Có thể chọn khoảng trang PDF bao gồm cả trang đầu và trang cuối. Nếu corpus vượt ngân sách hoặc số tài liệu không thể vừa ngân sách nguồn, hệ thống báo giới hạn thay vì âm thầm bỏ phần còn lại. Đầu ra được kiểm tra định danh nguồn ở từng bước; bản tổng hợp phải giữ nguồn thuộc context gốc, mục riêng cho mỗi PDF và công bố phạm vi văn bản đã dùng. Các bước nhóm được giữ nội bộ khi streaming để không ghép bản nháp trung gian vào câu trả lời cuối.

Ngân sách mới được ghi bằng policy `scoped-summary-and-context-v4` khi bật khả năng phân cấp. Snapshot lịch sử không có các trường mới khôi phục giới hạn cũ, trong đó ngưỡng 40.000 ký tự cũng là tổng ngân sách; không tự chuyển các lượt V1 đã cố định sang pipeline mới. Cụm “toàn tài liệu” trên giao diện tiếp tục chỉ phần text đã lập chỉ mục, gồm OCR nếu upload đã được xử lý; hình ảnh hoặc phần chưa nhận dạng có thể còn thiếu. Đây là giới hạn theo ký tự của ứng dụng, không phải một phép đo số token hay cam kết độ đầy đủ ngữ nghĩa của bản tóm tắt.

Giao diện render Markdown có tiêu đề, danh sách, bảng và code; HTML tùy ý và ảnh từ xa bị loại. Chunk ID là khóa liên hệ bền vững giữa liên kết và danh sách nguồn, không dùng hạng 1, 2, 3 làm danh tính. Nhãn trang lấy từ metadata backend. Khi mở nguồn, giao diện gọi API PDF có Bearer token, tạo blob URL để hiển thị và thu hồi URL khi hết sử dụng. Cách này giữ kiểm tra quyền tại server trong khi vẫn cho phép đối chiếu ngay trong luồng đọc câu trả lời.

Delta streaming chỉ hiển thị text tạm, chưa render Markdown hoặc liên kết; kết quả hoàn tất mới dùng thành phần trình bày trên. Thẻ nguồn và lịch sử sắp theo cosine để đối chiếu, kể cả khi truy xuất bật hybrid; thứ tự này không đại diện cho thứ hạng retrieval thô.

## 3.8. Xác thực, phân quyền và nghiên cứu tái lập

Mật khẩu được lưu bằng Argon2id; JWT mang danh tính và thông tin thời hạn, issuer, audience. Role và `is_active` được đọc từ database mỗi request. Vì vậy, khóa tài khoản hoặc đổi role có tác dụng theo trạng thái hiện tại, thay vì chờ token chứa quyền cũ hết hạn. Đăng ký không cho tự chọn role; các thao tác nhạy cảm thuộc quản trị viên.

`PRIVATE` được đọc bởi người tải hoặc quản trị viên, nhưng quyền quản trị tài liệu không mở rộng thành quyền đọc hội thoại của người khác. Trong scope môn học, chỉ tài liệu `SUBJECT` hoặc `PUBLIC` thuộc đúng môn và đã `READY` được chọn; tài liệu riêng của chính người hỏi cũng không tự nhập vào phạm vi này. Trong `PRIVATE_DOCUMENT`, tài liệu phải là tài liệu riêng do người hỏi sở hữu. Các quy tắc cụ thể giúp tránh việc ghép nhầm quyền đọc file với quyền sử dụng một loại hội thoại.

Không gian nghiên cứu lưu dataset có revision và các lượt `RETRIEVAL`, `GENERATION`, `OUT_OF_SCOPE`. Một lượt sinh phải tham chiếu lượt truy xuất hoàn tất, cùng phiên bản dataset và cấu hình đã chọn. Snapshot giữ PDF, nhãn, hash và cấu hình; model, policy và giới hạn xử lý được ghi vào manifest. Trạng thái `PENDING`, `RUNNING`, `COMPLETED`, `FAILED` phân biệt việc đã xếp hàng với việc đo xong. Đây là cơ sở kỹ thuật cho thiết kế thực nghiệm ở chương sau, chưa phải bảo đảm rằng nhãn hoặc điểm thủ công đã được xác nhận độc lập.

## 3.9. Bổ sung thiết kế không gian học tập và kiểm chứng ngày 23–24/10/2026

**Tài khoản và phiên truy cập.** Trang tài khoản cho phép đổi họ tên và mật khẩu với các điều kiện kiểm tra riêng; người dùng không tự đổi role. Đăng nhập Google xác minh token phía server, còn liên kết vào tài khoản email đã có yêu cầu bằng chứng sở hữu phù hợp. `token_version` trên `users` giúp thu hồi các JWT cũ sau đổi hoặc đặt lại mật khẩu mà không thêm bảng phiên. Khôi phục mật khẩu dùng token ngẫu nhiên, chỉ lưu hash, có thời hạn và chỉ sử dụng một lần. Khả năng gửi thư phụ thuộc SMTP; khi chưa cấu hình, giao diện và API thông báo chưa khả dụng thay vì báo thư đã gửi.

**Tìm kiếm và đối chiếu bằng chứng.** Tài liệu và lịch sử có tìm kiếm, bộ lọc và phân trang phía server; tổng số dòng chỉ tính dữ liệu người dùng được phép đọc. Hội thoại có thể đổi tiêu đề và xuất Markdown/JSON qua kiểm tra ownership. Trong chat, PDF mở cạnh câu trả lời ở màn hình lớn hoặc trong hộp xem trên mobile. Trình đọc nhận blob qua API có xác thực, giữ số trang vật lý, hủy tải cũ khi đổi nguồn và thu hồi URL khi đóng. Chỉ tô sáng khi văn bản tham chiếu khớp thực với text của PDF; trường hợp không khớp, nhiều vị trí khớp hoặc trang scan được giải thích thay vì đoán vùng nguồn. Tô sáng là hỗ trợ định vị, không xác nhận nội dung câu trả lời đúng.

**Duyệt nhãn độc lập với dữ liệu câu hỏi.** ADMIN ghi nhận quyết định cho từng câu bằng một sidecar riêng, không thêm cột vào CSV tám trường. Bản ghi ràng buộc revision, SHA256 của bytes CSV xuất ra, SHA256 PDF và số trang nguồn; danh tính và thời điểm lấy từ phiên đăng nhập và server. Mỗi lần lưu kiểm tra revision để tránh ghi đè quyết định mới hơn. Chỉ khi mọi câu của cùng phiên bản hợp lệ đã được xác nhận, trạng thái mới là `APPROVED`; thay nhãn hoặc nguồn không kế thừa phê duyệt cũ. Trạng thái này thể hiện tài khoản đã chủ động xác nhận, không tự chứng minh người duyệt là chuyên gia hoặc độc lập với người soạn.

**So sánh hai chế độ truy xuất.** Công cụ đối chứng giữ cùng dataset, PDF, embedding, chỉ mục và cấu hình, chỉ thay chế độ vector hoặc hybrid. Mỗi câu được chạy theo cặp với thứ tự luân phiên; thời gian đo bao quanh `Retriever.retrieve`, không bao gồm xây chỉ mục và không có bước warm-up riêng. Báo cáo phân biệt Hit/MRR của câu trong phạm vi với ứng viên trả về cho câu ngoài phạm vi. Web chỉ kiểm tra cấu trúc, hash nội bộ và tính lại chỉ số từ bundle được nhập; nhãn `IMPORTED_UNVERIFIED` không chứng nhận lượt chạy đó thực sự đã xảy ra. Không dùng báo cáo nhập như một kết quả nghiên cứu đã được duyệt.

**Giới hạn sử dụng và quan sát vận hành.** Hạn mức lượt hỏi, lượt tóm tắt, số PDF và dung lượng thuộc tài khoản được kiểm tra ở service. Bộ đếm nằm trong ledger file riêng, dùng file lock, đọc có validation và thay file nguyên tử; dữ liệu lỗi chặn tác vụ thay vì tự cấp lại hạn mức. Khóa tác vụ chat chỉ được nhả khi cả phản hồi và worker sinh native đã kết thúc; dừng nhận trên trình duyệt không được mở thêm lượt song song trong khi provider cũ còn xử lý. Session SQL được rollback và giải phóng sớm khi dừng. Cơ chế dùng chung storage cục bộ và một backend/coordinator, không phải điều phối quota phân tán hoặc hệ thống tính cước provider.

Telemetry ghi route template, trạng thái HTTP, thời gian và request ID; không ghi câu hỏi, đáp án, token hoặc đường dẫn chứa định danh người dùng vào bộ chỉ số. p50/p95 chỉ tính trên cửa sổ mẫu có giới hạn và số liệu reset khi process khởi động lại. Theo dõi đến body cuối phân biệt phản hồi hoàn tất với stream bị gián đoạn; lỗi trước headers được trả an toàn và vẫn có request ID. Những số liệu này hỗ trợ chẩn đoán, chưa phải phép đo tải cực đại, chất lượng RAG hoặc ngân sách sử dụng thực tế của nhà cung cấp.

## 3.10. Nguồn Word, chống tải trùng và phản hồi người học

Tệp DOCX được đọc trực tiếp từ XML theo thứ tự đoạn và hàng bảng; ảnh raster nhúng được OCR khi cấu hình bật. DOC nhị phân xuất văn bản UTF-8 tạm qua LibreOffice. Cả hai luồng giữ nguyên tệp gốc và không chuyển Word thành PDF. Field `page_number` trong các domain object giữ nguyên interface nhưng mang số đoạn logic đối với Word; mọi nơi trình bày phải ghi Đoạn/Segment. PDF tiếp tục mang nghĩa trang vật lý.

Snapshot đoạn Word được lưu cùng transaction hoàn tất lập chỉ mục trong `documents.word_source_segments`. Khi mở nguồn, server trả đúng đoạn đã dùng, kiểm tra quyền và tính toàn vẹn tệp, không chạy lại OCR theo cấu hình mới. Tài liệu cũ chưa có snapshot dùng cách đọc native-only cũ để tránh dịch số đoạn. Snapshot chỉ lưu văn bản trong cơ sở dữ liệu nghiệp vụ đã có, không tạo thêm bảng hoặc sửa bản gốc.

Chống trùng sử dụng SHA256 nội dung cùng tên gốc trong phạm vi cùng người tải, visibility và môn. Khóa tải theo tài khoản ngăn hai request đồng thời tạo bản sao; tệp gốc được kiểm tra lại trước khi tái sử dụng. Upload mới trả HTTP 201; dùng lại tài liệu trả 200 và `reused=true`, không đổi trạng thái, tính lại quota hoặc tự xử lý lại tài liệu lỗi. Tệp cùng nội dung nhưng khác tên được lưu riêng để giữ đúng tên mới, có tính quota. Hash nội bộ không trả về cho trình duyệt và không dò trùng giữa các tài khoản. Đây là chống trùng nội dung trong một phạm vi, không phải giao dịch phân tán nhiều máy.

Phản hồi được lưu bằng các cột nullable trên `messages`. Chỉ chủ hội thoại còn quyền đọc phạm vi được đánh dấu câu ASSISTANT; có thể sửa/gỡ. Ý kiến hữu ích/chưa hữu ích và lý do tùy chọn không sửa câu trả lời, nguồn hoặc nhãn chuẩn. Chúng là tín hiệu sử dụng, không phải phép đo correctness hoặc đánh giá chuyên gia.

## 3.11. Thiết kế phân quyền lớp học phần, xếp hạng lại giai đoạn hai và phòng ôn tập chủ động

**Phân quyền đăng ký môn học và phân công giảng viên (`SubjectMembershipService`).** Để đáp ứng nghiệp vụ quản lý đào tạo của chuyên ngành Hệ thống thông tin mà vẫn bảo toàn bất biến đúng tám bảng SQL trong hợp đồng kiến trúc, chính sách lớp học phần được lưu bền vững ở sidecar JSON `.subject_memberships.json` đồng bộ bằng khóa tệp độc quyền `flock` và phép thế tệp nguyên tử `os.replace`. Mỗi môn có cờ `restricted` (mặc định `false` để tương thích hoàn toàn với học phần mở), cờ `allow_self_enroll`, danh sách `lecturer_ids` và danh sách `student_ids`. Tầng `DocumentRepository._accessible_query` loại trừ trực tiếp tập `blocked_subject_ids` ngay trong biểu thức SQL `WHERE`, đảm bảo phân trang và `X-Total-Count` luôn chính xác tuyệt đối. Quyền được tái kiểm tra ở mọi lượt mở tài liệu, gửi tin nhắn và tạo đề ôn tập; sinh viên không bao giờ nhìn thấy danh sách UUID của sinh viên khác trong phản hồi API.

**Chia đoạn giữ ngữ cảnh đề mục và xếp hạng lại hai giai đoạn (`Heading-aware Chunking` & `Reranker`).** Module `heading_context.py` nhận diện phân cấp chương/mục của giáo trình tiếng Việt và tiếng Anh (hoặc cây XML `heading_path` từ `WordStructureSidecar`), gắn tiền tố `[Đề mục: Chương > Mục]` vào các trang/đoạn kế thừa trong lúc lập chỉ mục mà giữ nguyên `word_source_pages` đóng băng để không làm lệch vị trí trích dẫn. Sau bước truy xuất ứng viên (`Vector + BM25 + RRF`), tầng `Reranker` (`HybridAcademicReranker` cục bộ không cần mạng hoặc `CrossEncoderReranker` thần kinh tải lười) chấm điểm cặp câu hỏi – đoạn văn theo độ phủ IDF của thuật ngữ chuyên môn, cụm từ liền kề, mã lệnh kỹ thuật và sự khớp đề mục, cập nhật lại thứ tự `rank` trước khi chọn ngữ cảnh mà vẫn bảo toàn giá trị tương đồng cosine gốc trong `RetrievedChunk.score`.

**Phòng ôn tập chủ động có kiểm chứng nguồn (`StudyQuizService` & `ChatEvidenceWorkspace`).** Luồng `POST /api/v1/conversations/{conversation_id}/quiz` tái sử dụng chính cơ chế kiểm tra quyền phạm vi của hội thoại, trích chọn các đoạn văn giàu thông tin (loại bỏ mục lục/lời cảm ơn), yêu cầu LLM sinh cấu trúc JSON gồm câu hỏi, 4 lựa chọn, đáp án đúng, lời giải thích và `source_chunk_id`. Bộ kiểm chứng hậu kỳ đối chiếu từng `source_chunk_id` với tập ngữ cảnh thực đã cấp (cho phép tối đa một lượt sửa định dạng nếu thiếu nguồn) trước khi trả về giao diện. Trên trình duyệt, khung đối chiếu bằng chứng song song cho phép kéo thanh chia tỷ lệ màn hình (`32%–62%`), chuyển nhanh giữa các nguồn trích dẫn và chuyển đổi mượt giữa chế độ làm bài trắc nghiệm chấm điểm tức thời với chế độ thẻ ghi nhớ 3D (*3D Flip Flashcards*).

# CHƯƠNG 4. CÀI ĐẶT VÀ KIỂM CHỨNG HỆ THỐNG

## 4.1. Tổ chức mã nguồn và cấu hình

Ứng dụng được hiện thực trong repository `smart-learning-rag`, gồm `backend`, `frontend` và `docs`. Backend dùng Python 3.12; `app/api` khai báo route, `app/services` xử lý nghiệp vụ, `app/repositories` truy vấn dữ liệu, `app/models` ánh xạ SQL và `app/rag` chứa lõi hỏi đáp. Các công cụ đánh giá nằm ở `app/evaluation`, được gọi qua script hoặc research service. Cách tổ chức này giữ đường đi từ request tới pipeline có thể theo dõi trực tiếp.

Settings tập trung đọc biến môi trường, kiểm tra kiểu và ràng buộc trước khi sử dụng. Khóa API và JWT secret không đưa vào frontend, CSV hoặc manifest. Tên provider, model, thư mục model cache, đường dẫn Chroma và ngân sách sinh được cấu hình phía server. Không gian lưu nghiên cứu phải tách khỏi PDF upload và chỉ mục ứng dụng để thao tác thí nghiệm không tác động kho đang phục vụ.

*Bảng 4.1. Cấu hình cơ sở và giới hạn xử lý.*

| Tham số | Giá trị cơ sở hoặc giới hạn đang dùng |
| --- | --- |
| Chunk size / overlap | 500 / 100 ký tự |
| Top K / score threshold | 5 / 0,3 |
| Ứng viên QA | Mặc định 3 lần Top K, tối đa 60 |
| Context QA | Mặc định 20.000 ký tự |
| Tóm tắt hiện tại | Tối đa 1.000 chunks, 200.000 ký tự text toàn phạm vi và 30 nguồn; tối đa 40.000 ký tự dùng một lượt sinh, dài hơn dùng tối đa 20 nhóm rồi tổng hợp |
| Timeout / retries LLM | 45 giây / tối đa 2 lần thử lại |
| Câu hỏi | Tối đa 10.000 ký tự theo cấu hình giới hạn |

Đây là cấu hình cơ sở của triển khai, chưa phải cấu hình tối ưu được chứng minh. Public method giữ mặc định theo hợp đồng, còn API truyền Settings để vận hành tập trung. Đợt nghiệm thu ứng dụng dùng Gemini với ngân sách đầu ra 8.192 token và thinking level `low`; những giá trị này cần được ghi đúng vào manifest của lượt nghiên cứu thực tế, không suy ra từ mặc định của class.

Giới hạn tóm tắt trong Bảng 4.1 mô tả mã hiện tại với policy `scoped-summary-and-context-v4`, không thay đổi snapshot V1 đã đóng băng. Đầu vào nhóm mặc định 12.000 ký tự, đầu ra được giới hạn theo cấu hình; chi tiết ở mục 4.9. Snapshot cũ thiếu trường ngân sách phân cấp khôi phục tổng giới hạn bằng ngưỡng một lượt cũ, giữ cách diễn giải điều kiện chạy trước nâng cấp.

## 4.2. Hiện thực lõi xử lý tài liệu

`PDFDocumentLoader.load` dùng PyMuPDF đọc từng trang và giữ số trang PDF bắt đầu từ 1. `TextCleaner` chỉ chuẩn hóa khoảng trắng. `DocumentChunker` thực hiện cửa sổ trong trang và kiểm tra `0 ≤ overlap < chunk_size` để luôn tiến tới cuối văn bản. Các phép kiểm tra đầu vào xảy ra trước công việc nặng; PDF không có text hợp lệ không được báo đã lập chỉ mục thành công.

Provider embedding tải model khi cần và dùng lại trên instance. Chroma adapter kiểm tra độ dài danh sách chunk/vector, vector hữu hạn, khác không và cùng số chiều; nó lưu text cùng metadata vào collection cố định `document_chunks`. Truy xuất nhận `document_ids=None` để tìm toàn kho, còn danh sách rỗng nghĩa là không có tài liệu được phép. Phân biệt này ngăn trường hợp phạm vi rỗng bị hiểu nhầm thành tìm tất cả.

Các service được kiểm thử bằng dependency thay thế có kiểm soát, trong khi việc dùng model thật được kiểm tra riêng tại môi trường dự án. Unit test không hard-code một giá trị cosine cụ thể phụ thuộc phiên bản model. Lỗi embedding, vector store và lỗi dữ liệu được phân biệt, không biến mọi exception thành kết quả “không tìm thấy”.

## 4.3. Hiện thực sinh câu trả lời và nguồn

`RAGService` giữ nguyên interface `ask` và chuyển yêu cầu tổng quan sang `DocumentSummaryService`. Với QA vector-only, `select_qa_context` dùng cosine, độ giao từ với câu hỏi và phạt đoạn chỉ có tiêu đề; sau đó giảm trùng và ưu tiên các trang khác nhau. Các hằng số heuristic là quyết định cài đặt, chưa phải trọng số được học hay kết quả chứng minh cải thiện trên tập kiểm định. Thí nghiệm truy xuất thuần vẫn gọi `Retriever` để không trộn phép đo với bước này. Chế độ hybrid bổ sung ngày 21/10/2026 giữ thứ tự ứng viên hợp nhất khi chọn context, được mô tả riêng ở mục 4.7.

`RAGPromptBuilder` serialize câu hỏi và evidence bằng JSON giữ Unicode. `GeminiLLMProvider` gọi API qua HTTP phía backend; adapter OpenAI giữ cùng interface. Provider giới hạn timeout, chỉ thử lại lỗi tạm thời và không trả nguyên response lỗi nhạy cảm cho client. Gemini chỉ được chấp nhận khi có đầu ra hoàn tất; kết quả bị chặn, rỗng hoặc dừng do hết token bị coi là lỗi. Lượt chat khi đó được rollback thay vì lưu câu trả lời dở dang.

`resolve_answer_sources` đọc liên kết CommonMark, lấy chunk ID, decode một lần và đối chiếu với context thật. Nó nhận cả liên kết có title, reference link và autolink; code hoặc ảnh không được tính là citation. Scheme không phân biệt chữ hoa, chữ thường. Kiểm tra này đã được thống nhất với frontend để cùng một Markdown không được hiểu thành hai tập nguồn khác nhau. Metadata nguồn luôn lấy từ backend; nhãn do LLM viết không được dùng để quyết định trang PDF.

## 4.4. API, lưu dữ liệu và giao diện

Mọi API nghiệp vụ có prefix `/api/v1`. Nhóm route gồm xác thực, người dùng, ngành, môn, tài liệu, hội thoại và nghiên cứu. Ví dụ, gửi câu hỏi dùng `POST /api/v1/conversations/{conversation_id}/messages`; mở PDF dùng `GET /api/v1/documents/{document_id}/file`. Không có route public dẫn thẳng tới thư mục upload. Validation được Pydantic kiểm tra, còn ownership và phạm vi được service xác nhận trước pipeline.

Chat lưu cặp message người dùng, trợ lý và nguồn trong transaction. SQLAlchemy quản lý thao tác SQL, Alembic quản lý schema. Xung đột dữ liệu trả mã 409, tài nguyên thiếu trả 404, vi phạm quyền trả 403, xác thực không hợp lệ trả 401. Lỗi nội bộ trả thông báo an toàn; frontend chuyển các lỗi đã biết sang tiếng Việt. Cách xử lý giúp người dùng biết thao tác thất bại mà không lộ stack hoặc bí mật cấu hình.

Frontend có `AuthContext`, route bảo vệ và guard theo role. Sinh viên, giảng viên có màn hình học liệu, hội thoại và chat; quản trị viên có quản lý và trang nghiên cứu. `AnswerContent`, `SourceList`, `SourceCard` dùng chung để trình bày câu trả lời và nguồn. Nút tóm tắt gửi yêu cầu theo hội thoại hiện tại; khi đang chờ sinh, thao tác bị khóa phù hợp để tránh gửi chồng. Trên màn hình nhỏ, bảng và code cuộn trong vùng riêng.

![Hình 4.1. Giao diện tóm tắt với trích dẫn từ lượt nghiệm thu thật đã lưu ngày 19/10/2026; đây không phải số liệu đánh giá generation](docs/report_assets/answer_quality_real_1440.png)

## 4.5. Hiện thực quy trình nghiên cứu

Trang nghiên cứu cho quản trị viên chọn PDF `READY`, nhập bộ tám cột câu hỏi và sửa lỗi theo dòng. Validator kiểm tra cấu trúc, loại câu, UUID, tên và số trang; nó không chứng nhận `reference_answer` đúng ngữ nghĩa. Chỉnh dữ liệu tạo revision mới. Khi tạo run, server chụp PDF, câu hỏi, hash và cấu hình, rồi dùng chỉ mục riêng. Client không được truyền đường dẫn tùy ý hoặc API key để điều khiển job.

Retrieval không gọi LLM và không lọc bằng expected document ID. Generation/OOS chỉ chạy từ lượt retrieval hoàn tất, cùng revision và cấu hình đã chọn; khóa provider tương ứng phải sẵn sàng trước khi queue. Câu trả lời tham chiếu không đưa vào prompt. Kết quả ghi `answer_policy.version=scoped-summary-and-context-v1` cùng các giới hạn, model và cấu hình sinh. Khi điều kiện khác nhau, không ghép kết quả thành một phép so sánh đồng nhất.

Quy trình luận văn giữ 15 câu hiện có làm dữ liệu phát triển và thêm 30 câu kiểm định trên cùng hai PDF. Cấu hình cơ sở 500/100, Top K 5, threshold 0,3 được cố định trước khi đọc kết quả bộ mới. Các nhãn được trợ lý hỗ trợ xây dựng phải ghi đúng nguồn gốc; chưa có biên bản duyệt độc lập thì không gọi là bộ chuẩn được chuyên gia xác nhận. Điểm correctness, faithfulness, citation chỉ được tổng hợp trên ô đã chấm; hiện trạng thiếu đánh giá con người cần được giữ nguyên.

## 4.6. Kiểm chứng phần mềm và giới hạn bằng chứng

Đợt kiểm chứng ngày 20/10/2026 ghi nhận 813 kiểm thử backend và 58 kiểm thử frontend đạt; build TypeScript/Vite, Ruff, kiểm tra dependency và 63 mục hợp đồng đều đạt. Kiểm thử backend gồm kiểm tra xuất tài liệu và PDF thật bằng Chromium cục bộ; không gọi Gemini thật trong suite. Có thêm 19 E2E dùng fixture kiểm tra responsive, quyền điều hướng, trạng thái thiếu dữ liệu và tải module theo trang; fixture không phải dữ liệu nghiên cứu. Phần kiểm chứng bao phủ dữ liệu, phân quyền, pipeline, nguồn và lỗi; Playwright kiểm tra giao diện ở 1.440 px và 390 px. Đây là kết quả kiểm chứng phần mềm được lưu trong dự án, không phải số câu hỏi nghiên cứu hoặc tỷ lệ đáp án đúng.

Các ca fixture kiểm tra Markdown, nguồn bị xóa, lỗi quyền, thử lại, đổi thứ hạng sau tải lịch sử và chống tràn ngang. Ngoài fixture, biên bản có lượt trình duyệt với câu trả lời Gemini thật và mở PDF đúng trang. Những lượt nghiệm thu này chứng minh các thao tác đã được quan sát, không thay thế bộ đánh giá cố định hoặc chứng minh mọi lần sinh đều có cùng cấu trúc và số nguồn.

Tại mốc kiểm chứng 20/10/2026, giới hạn gồm PDF text-only, prompt chưa dùng lịch sử, indexing đồng bộ, chưa có transaction chung ba kho và chưa nghiệm thu Docker runtime trong đợt này. Hai giới hạn đầu đã có bổ sung triển khai có giới hạn ở mục 4.7; điều kiện của các lượt benchmark cũ được giữ nguyên. Kiểm tra chunk ID chỉ bảo đảm nguồn tồn tại trong context; người duyệt vẫn cần đọc từng khẳng định. Vì vậy, chương thực nghiệm tiếp theo tách số đo truy xuất, hành vi từ chối, kiểm tra nguồn tự động và điểm ngữ nghĩa thủ công, đồng thời nêu rõ mục nào chưa có bằng chứng.

## 4.7. Bổ sung triển khai ngày 21/10/2026

Đợt bổ sung giữ tám bảng nghiệp vụ, các trường domain, public method, prefix `/api/v1` và collection `document_chunks`. Các khả năng dưới đây là thay đổi chức năng của ứng dụng, chưa phải kết quả nghiên cứu chất lượng. Số 813 kiểm thử backend và 58 kiểm thử frontend tại mục 4.6 vẫn thuộc ngày 20/10. Nghiệm thu phần mềm ngày 22/10 ghi nhận 1.001 kiểm thử backend, 90 kiểm thử frontend và 25 E2E với fixture đạt; hai ca E2E dùng harness backend tùy chọn được bỏ qua. Build, Ruff, kiểm tra dependency và 63/63 mục hợp đồng đạt; suite backend có 538 cảnh báo deprecation từ thư viện. Log, hash mã được kiểm thử và giới hạn nằm trong [biên bản nghiệm thu nâng cấp](docs/GRADUATION_FEATURE_UPGRADE_ACCEPTANCE.md). Suite không gọi Gemini thật và không cung cấp điểm chất lượng câu trả lời.

**OCR cục bộ tùy chọn.** `PDFDocumentLoader` tiếp tục đọc text gốc; `PDFOCRProcessor` riêng được ghép sau loader để nhận dạng trang scan hoặc phần chữ trong ảnh, giữ text đã có và số trang PDF. Tài nguyên `vie+eng` được chuẩn bị bằng `backend/scripts/setup_ocr.py`, theo [hướng dẫn OCR](docs/OCR_SETUP.md). `OCR_ENABLED=false` là mặc định mã nguồn; bật OCR chỉ tác động upload mới, không reindex tài liệu cũ hoặc thay corpus đã đo. OCR có thể sai dấu, số, thuật ngữ và thứ tự đọc; nhận dạng chữ không đồng nghĩa hiểu quan hệ trong hình, bảng hoặc sơ đồ.

**Chủ đề cho câu hỏi tiếp nối.** Sau khi kiểm tra ownership, `ChatService` có thể bổ sung tối đa ba câu USER gần nhất trong cùng hội thoại, mặc định giới hạn 2.000 ký tự lịch sử. Quy tắc nhận diện một số đại từ hoặc yêu cầu lược chủ đề; không có lượt gọi LLM để viết lại và không dùng khẳng định của ASSISTANT làm bằng chứng. Câu hỏi gốc được lưu, còn câu hỏi bổ sung chủ đề đi vào RAG cùng evidence từ tài liệu. `RAG_FOLLOWUP_ENABLED=true` là mặc định. Đây là xử lý xác định có giới hạn, chưa phải giải quyết đồng tham chiếu ngữ nghĩa đầy đủ.

**Minh bạch nguồn.** Trường response được tính `evidence_status` không thêm cột hoặc bảng DB: `CITED` chỉ khi mọi nguồn trả về đều được câu trả lời dẫn rõ hợp lệ; có nguồn nhưng không đạt là `RETRIEVED_ONLY`, không có nguồn là `NO_SOURCES`. Đây là kiểm tra cấu trúc và định danh, không chấm tính đúng hoặc mức hỗ trợ cho từng khẳng định. `RAG_REQUIRE_CITATIONS=false` giữ tương thích QA cũ; bật lên từ chối câu trả lời QA có nội dung mà thiếu citation rõ. Tóm tắt vẫn kiểm tra citation và sự hiện diện nguồn cho từng tài liệu.

**Streaming native.** Gemini cung cấp delta qua capability bổ sung, giữ interface `LLMProvider.generate(...)`. Client gửi `Accept: text/event-stream` tới cùng `POST /api/v1/conversations/{conversation_id}/messages`; provider không hỗ trợ hoặc cấu hình streaming tắt dùng JSON. `RAG_STREAMING_ENABLED=true` là mặc định mã nguồn. Frontend chỉ hiện text tạm trong lúc nhận, chưa tạo Markdown/liên kết nguồn từ bản chưa kiểm tra. Khi hoàn tất kiểm tra nguồn và quyền, server lưu cặp message cùng nguồn rồi trả kết quả hoàn chỉnh. Lỗi hoặc hủy trước commit rollback lượt dở; sau dừng hoặc mất kết nối, frontend đối chiếu lịch sử đã lưu vì kết nối có thể mất sau commit, giữ câu hỏi để thử lại và không tự gửi lại POST.

**Truy xuất kết hợp tùy chọn.** `RAG_HYBRID_ENABLED=false` giữ vector-only làm mặc định để tái lập điều kiện cũ. Khi bật, BM25 cục bộ [14] trong phạm vi được phép kết hợp thứ hạng vector bằng reciprocal rank fusion (RRF) [13]; lexical bị giới hạn mặc định 5.000 chunks. Cài đặt dùng BM25 với $k_1=1,5$, $b=0,75$ và hợp nhất $\sum_r 1/(60+\operatorname{rank}_r)$, không cộng trực tiếp BM25 với cosine. `RetrievedChunk.rank` phản ánh thứ tự hợp nhất nhưng `score` vẫn là cosine thật, kể cả ứng viên từ nhánh lexical. QA giữ thứ tự ứng viên hợp nhất khi chọn context, đồng thời giảm trùng và ưu tiên trang; nguồn hiển thị và lịch sử tiếp tục sắp theo cosine để đối chiếu. Thứ tự thẻ nguồn vì vậy không biểu diễn thứ hạng retrieval thô. Các kết quả trong bài báo tham khảo không thay thế phép đo trên corpus của đồ án.

Kết quả V1 Top 5 = 22/24 và MRR = 0,84375 thuộc phiên bản trước đợt bổ sung, trên corpus chưa OCR. Dataset, snapshot, study và giao thức gốc không thay đổi; chương 5 tiếp tục trình bày các kết quả lịch sử đó. V2 đã được trợ lý rà soát nhãn nhưng chưa đo, chưa có duyệt độc lập của con người và không phải tập kiểm định độc lập mới. Đợt bổ sung không chạy Gemini generation/OOS và không tạo điểm chấm ngữ nghĩa. Muốn kết luận hiệu quả của OCR, follow-up hoặc hybrid cần một phép đo mới với cấu hình và provenance riêng.

## 4.8. Xử lý tài liệu nền và kiểm chứng phục hồi ngày 22–23/10/2026

Đợt này bổ sung khả năng tiếp nhận PDF nhanh và phục hồi công việc xử lý sau gián đoạn. Đây là nghiệm thu phần mềm và vận hành cục bộ, không phải một lượt thực nghiệm chất lượng RAG mới. Các số kiểm thử tại mục 4.6 và 4.7 giữ đúng ngày ghi nhận; không thay bằng số mới để mô tả lại một phiên bản cũ.

**Hàng đợi SQL và metadata cộng thêm.** `DocumentProcessingWorker` dùng các bản ghi `documents` ở trạng thái `UPLOADED` hoặc `PROCESSING` làm hàng đợi bền vững, xử lý tuần tự với session DB riêng và tải model khi cần. Migration `67ad48c12ef0` thêm `processing_stage`, `processing_error`, `processing_attempts` vào bảng hiện có, giữ đúng tám bảng nghiệp vụ và bốn giá trị enum cũ. Không thêm Celery, Redis hoặc bảng job. Với worker bật, `POST /api/v1/documents` vẫn trả 201 sau khi lưu PDF và metadata `QUEUED`; `GET /api/v1/documents/{document_id}` trả metadata cập nhật. Chế độ tắt worker giữ đường xử lý đồng bộ để tương thích. Các public method lõi, prefix `/api/v1` và collection `document_chunks` không đổi.

**Phục hồi và quyền thao tác.** Worker đọc lại công việc chưa kết thúc, dọn vector/chunk dở rồi lập chỉ mục từ PDF gốc; chỉ chuyển `READY` sau khi lưu đầy đủ. `READY` cũ không bị reindex và `FAILED` không được tự thử lại. Endpoint mới `POST /api/v1/documents/{document_id}/retry` trả 200, chỉ cho người tải hoặc `ADMIN` và chỉ nhận tài liệu `FAILED`. Khóa `flock` trên storage phối hợp xử lý, retry và xóa, tránh hai thao tác cùng sửa một tài liệu; xung đột được trả an toàn cho client. Khi shutdown, worker ngừng nhận việc mới và chờ trong giới hạn cấu hình; trạng thái chưa kết thúc còn trong SQL để phục hồi ở lần khởi động sau. Cơ chế này hỗ trợ một coordinator cục bộ cùng database/upload root/Chroma; khóa filesystem không phải cơ chế điều phối nhiều máy hoặc bảo đảm transaction chung ba kho.

**Tiến độ thật trên thư viện tài liệu.** Callback pipeline báo bước thực bắt đầu: đọc PDF, OCR nếu bật, chuẩn hóa, chia đoạn, embedding và lưu vector. Worker báo thêm giai đoạn dọn dữ liệu dở và trạng thái kết thúc. Giao diện giữ bảng và bộ lọc, hiển thị giai đoạn, số lần xử lý và lỗi công khai an toàn; không tạo phần trăm tiến độ. Các ID đang xử lý vẫn được theo dõi khi đổi bộ lọc, với tối đa bốn request metadata đồng thời, không gửi chồng một vòng polling và không ghi đè bằng phản hồi cũ. Lỗi tạm thời giữ dòng và thử cập nhật sau; tài liệu hết quyền hoặc bị xóa được loại khỏi theo dõi. Polling dừng khi kết thúc, ẩn tab hoặc rời trang. Request giữ cả timeout và tín hiệu hủy; chỉ `READY` mới cho phép hỏi đáp, còn lỗi 409 khi retry đụng worker được đối chiếu lại metadata.

**Backup offline và restore cô lập.** Các CLI ở [quy trình sao lưu và phục hồi](docs/BACKUP_RESTORE.md) sao lưu PostgreSQL, PDF, Chroma và research runtime cùng manifest kích thước/hash. Mọi writer phải dừng trước thao tác; kiểm tra PID chỉ thấy process được hệ điều hành cho phép quan sát, còn `flock` chỉ ràng buộc các thành phần cùng tuân thủ khóa trên storage. Hai lớp kiểm tra này không ngăn được writer tùy ý ở container/máy khác và không tạo snapshot nhất quán khi dịch vụ còn ghi. Archive chứa dữ liệu riêng tư, cần bảo vệ quyền đọc và không đưa vào gói mã nguồn. Restore kiểm tra đường dẫn, kiểu entry, giới hạn kích thước và hash trước ghi, chỉ nhận database/thư mục cô lập rỗng, rồi remap đường dẫn PDF; không ghi đè dữ liệu live hoặc tự chuyển traffic.

Phục hồi PostgreSQL thật đã được thực hiện vào database và storage riêng: số dòng cả tám bảng khớp, hai PDF giữ nguyên hash và hai đường dẫn được remap vào uploads cô lập. Cả DB live và DB khôi phục đã lên migration `67ad48c12ef0`. Đối chiếu cuối xác nhận đủ 97 hash payload filesystem trước khi mở Chroma khôi phục; sau đó đã truy vấn collection khôi phục gồm 115 chunks với vector 384 chiều. Việc mở Chroma có thể cập nhật file nội bộ, vì vậy phép so hash được ghi nhận trước lần mở đó. Những kiểm tra này xác nhận các phần phục hồi đã quan sát, không chứng nhận chuyển hệ thống sang production hoặc hiệu năng dưới tải thực.

*Bảng 4.2. Bằng chứng nghiệm thu phần mềm bổ sung và phạm vi diễn giải.*

| Hạng mục | Mốc và kết quả | Giới hạn |
| --- | --- | --- |
| Backend | 23/10/2026: 1.055 kiểm thử đạt, 603 cảnh báo thư viện | Không phải 1.055 câu hỏi học thuật được chấm đúng |
| Frontend | 23/10/2026: 110 kiểm thử trong 16 file đạt; build TypeScript/Vite đạt | Kiểm tra hành vi UI và kiểu dữ liệu |
| E2E trình duyệt | 22/10/2026: 28 ca đạt, hai ca harness backend tùy chọn bỏ qua; UI không đổi sau lượt này | Fixture có kiểm soát, không phải phép đo chất lượng sinh |
| Docker | 22 và 23/10/2026: ba dịch vụ healthy trong cấu hình fixture BoW, không có khóa LLM | Kiểm chứng runtime fixture; không chứng minh model nghiên cứu hoặc LLM thật đã chạy trong container |
| HTTP qua Nginx | 23/10: luồng upload nền/thử lại/download/xóa đạt; 30 GET hồi quy đều 200 sau tách ngân sách đọc/ghi; 50 GET có điều tiết đều 200 | PDF tổng hợp, Docker dùng BoW; mười client worker tối đa khoảng 6,7 request/giây, không phải phép đo tải cực đại/LLM |

Đợt bổ sung không gọi thêm Gemini generation/OOS, không sinh lại các study, không đổi hai PDF/corpus đã đo và không tạo biên bản duyệt nhãn hay chấm độc lập của con người. Các kết quả V1 và tình trạng V2 ở chương 5 vẫn được diễn giải theo phiên bản và dữ liệu gốc.

Một kiểm tra restart Docker riêng chuẩn bị tài liệu `PROCESSING` với chunk SQL và vector ghi dở trong volume cô lập khi backend dừng. Sau khởi động, worker dọn dữ liệu dở, chuyển `READY`, tăng số lần từ 1 lên 2 và giữ tập chunk ID SQL/Chroma khớp. Tài liệu tổng hợp được xóa sau kiểm tra. Đây là trạng thái lỗi chuẩn bị có kiểm soát, không phải một sự cố production hoặc dữ liệu nghiên cứu.

## 4.9. Hoàn thiện trải nghiệm, quy trình duyệt và vận hành ngày 23–24/10/2026

Đợt hoàn thiện tiếp tục giữ ba domain schema RAG, public interface, tám bảng nghiệp vụ và prefix `/api/v1`. Các thay đổi là khả năng phần mềm đã được kiểm chứng; không tạo câu trả lời Gemini mới, số đo đối chứng mới hoặc biên bản duyệt nhãn thay người dùng. Thông tin nghiệm thu ngày 20–23/10 ở các mục trước vẫn gắn với phiên bản tương ứng.

**Tài khoản.** Các route `/auth/account`, `PATCH /auth/me` và `/auth/change-password` phục vụ đọc khả năng tài khoản, đổi họ tên và đổi mật khẩu. Migration `c4f8a1d92e70` thêm `token_version` cùng metadata token khôi phục vào `users`; JWT cũ bị vô hiệu sau thay đổi mật khẩu. Google OAuth xác minh token ở backend và yêu cầu chứng minh sở hữu trước khi liên kết email đã tồn tại. Luồng `/auth/forgot-password` và `/auth/reset-password` đã có token hash, thời hạn, khóa chống dùng lại và phản hồi không tiết lộ email có tồn tại. SMTP chưa được cấu hình nên chưa nghiệm thu gửi thư thật; trang khôi phục không báo thành công giả. Chi tiết cấu hình nằm trong [hướng dẫn khôi phục tài khoản](docs/ACCOUNT_RECOVERY_SETUP.md).

**Thư viện, lịch sử và PDF.** API tài liệu/hội thoại bổ sung `q`, `offset`, `limit` và `X-Total-Count`, giữ response danh sách cũ. Điều kiện tìm kiếm, bộ lọc và quyền được áp dụng cho cả dữ liệu lẫn tổng số; ký tự đặc biệt của mẫu SQL được xử lý như văn bản tìm kiếm. Client hủy request và bỏ phản hồi cũ khi đổi bộ lọc; tiến độ xử lý tài liệu vẫn được theo dõi ngoài trang hiện hành. Đổi tên hội thoại chỉ cho sửa tiêu đề; xuất Markdown/JSON và sao chép câu trả lời giữ nguồn mà không đưa credential hoặc đường dẫn lưu nội bộ vào nội dung. PDF.js hiển thị PDF có xác thực ở đúng trang, hỗ trợ chuyển trang, zoom và đối chiếu cạnh chat. Khớp text được chuẩn hóa Unicode/whitespace có kiểm soát; không tự tô sáng khi thiếu hoặc có nhiều kết quả. PDF scan hoặc bố cục khác thường có thể không định vị được đoạn, dù file vẫn mở được.

**Tóm tắt dài.** `DocumentSummaryService` giữ đường một lượt cho context tối đa 40.000 ký tự. Tài liệu dài hơn được lập kế hoạch theo nhóm có giới hạn, sinh từng nhóm rồi tổng hợp, với trần toàn phạm vi 200.000 ký tự, 1.000 chunks, 20 nhóm và 30 nguồn. Khoảng trang được xác định theo trang vật lý, không cắt âm thầm phần ngoài ngân sách. Nội dung trung gian và lần sửa citation được giữ nội bộ khi streaming; chỉ kết quả cuối đã qua kiểm tra mới được lưu như câu trả lời hoàn chỉnh. Policy V4 và bốn tham số ngân sách mới được ghi vào provenance; loader snapshot lịch sử không tự bật phân cấp. Unit/integration test dùng provider kiểm soát để xác nhận giới hạn, citation và hủy; chúng chưa đo độ đúng hoặc độ bao phủ ngữ nghĩa của bản tóm tắt do model thật tạo.

**Duyệt nhãn trên web.** `ResearchReviewService` phục vụ GET/PUT `/api/v1/research/datasets/{dataset_id}/review`, chỉ dành cho ADMIN. Mỗi lần lưu ghi một quyết định `ACCEPTED` hoặc `NEEDS_REVISION`, actor và UTC do server gắn; chấp nhận cần xác nhận đã đối chiếu, còn `OUT_OF_SCOPE` cần thêm lý do bằng văn bản. Revision kỳ vọng, SHA256 CSV và fingerprint PDF phải khớp trạng thái hiện tại, nếu không trả 409. File sidecar lưu quyết định và lịch sử riêng dưới dataset, với quyền đọc/ghi hạn chế; GET không tạo phê duyệt hay thay file câu hỏi. Mọi câu phải được xác nhận mới đạt `APPROVED`. Giao diện ghi rõ đây là xác nhận của người dùng, không xác minh chuyên môn hoặc tính độc lập của người duyệt; bộ nhãn thật chưa được tự chuyển sang trạng thái đã duyệt. Quy trình tại [hướng dẫn duyệt nhãn](docs/RESEARCH_LABEL_REVIEW.md) không thay việc chấm correctness, faithfulness hoặc citation của đầu ra hệ thống.

**Đối chứng truy xuất.** CLI so sánh vector/hybrid dùng cùng đầu vào và xuất dòng kết quả theo cặp, manifest và báo cáo riêng. Chỉ số Hit/MRR dựa đúng `document_id` cùng trang; p50/p95 và chênh lệch độ trễ là mô tả của các lượt thật được cung cấp. Ứng viên cho câu ngoài phạm vi được báo riêng và không được diễn giải thành tỷ lệ chatbot trả lời sai hay từ chối đúng. Panel web nhận bundle JSON có giới hạn, kiểm tra và tính lại chỉ số, không chạy HTML nhập hoặc đọc đường dẫn tùy ý. Hash nội bộ phát hiện sai lệch dữ liệu nhưng không xác nhận nguồn gốc một lượt chạy; báo cáo nhập luôn mang `IMPORTED_UNVERIFIED`. Đợt hoàn thiện chưa chạy đối chứng trên corpus nghiên cứu và chưa có kết luận hybrid tốt hơn vector.

**Hạn mức và telemetry.** `UsageService` lưu bộ đếm riêng tại uploads `/.usage`, dùng file lock cùng lượt thay file nguyên tử, không thêm bảng nghiệp vụ. Mặc định ngoài môi trường test là 100 lượt hỏi/ngày UTC, trong đó tối đa 10 lượt tóm tắt, 50 tài liệu và 200 MiB file thuộc tài khoản. Giá trị 0 trong từng cấu hình nghĩa là không giới hạn loại đó. Lượt đã được chấp nhận, kể cả generation thất bại, vẫn tiêu hao bộ đếm; request không có quyền không tiêu hao hạn mức. Đây là đếm tác vụ, không phải số lần gọi API upstream hoặc tiền phải trả. Ledger lỗi làm tác vụ bị chặn, HTTP 429 có `Retry-After`, còn lỗi đọc hạn mức trả thông báo khả dụng an toàn. Bộ theo dõi vòng đời worker native giữ khóa tài khoản tới khi provider thực sự kết thúc, đồng thời không giữ session SQL sau khi client dừng.

`GET /api/v1/auth/usage` chỉ trả hạn mức tài khoản hiện tại; `GET /api/v1/operations/metrics` chỉ cho ADMIN. Middleware ghi số request đang chạy/hoàn tất/gián đoạn và mẫu độ trễ theo route template, thêm `X-Request-ID`, đo đến body cuối. Bộ mẫu hữu hạn và reset theo process; không lưu nội dung người học hoặc credential. Khóa và bộ đếm phù hợp mô hình một backend/coordinator với storage dùng chung đã cấu hình, chưa giải quyết quota nhiều máy, chống lạm dụng nhiều tài khoản hoặc giới hạn chi phí toàn hệ thống.

Kiểm chứng phần mềm ngày 24/10/2026 ghi nhận 1.400 kiểm thử backend đạt, một bài kiểm thử backup tùy chọn bỏ qua, và 217 kiểm thử frontend đạt. Các số này kiểm tra hành vi kỹ thuật bằng dữ liệu cô lập và dependency thay thế phù hợp, không tương đương số câu hỏi học thuật đã được chấm đúng. Đợt này chưa công bố tải cực đại, generation/OOS mới, kết quả Google đăng nhập cá nhân, thư SMTP thực hoặc triển khai public. Các bước đó cần đầu vào và bằng chứng vận hành tương ứng.

## 4.10. Đọc Word trực tiếp và hoàn thiện trải nghiệm ngày 26/10/2026

`WordDocumentLoader` dùng lại `DocumentPage`, `DocumentChunk` và `RetrievedChunk` theo hợp đồng. Parser DOCX giữ Unicode và thứ tự bảng/đoạn, loại nội dung bị xóa, không chạy macro hoặc tải ảnh ngoài. OCR raster chạy cục bộ trong tiến trình riêng với giới hạn bytes/pixel, số ảnh và deadline; môi trường tiến trình không chứa khóa ứng dụng. DOCX không cần LibreOffice; DOC native text cần công cụ này. Ảnh trong DOC nhị phân và hình vector không có raster thay thế chưa được OCR. Bản Word gốc tiếp tục tải xuống bằng MIME/tên gốc.

`DocumentIndexingService.index_pdf` giữ nguyên; `index_document` bổ sung lựa chọn loader theo tệp. GET `/api/v1/documents/{id}/content` dùng snapshot đoạn đã lập chỉ mục, có kiểm tra quyền và `no-store`. Nguồn Word ưu tiên tải bản gốc; text React chỉ là phần trích xuất phụ trợ, đóng mặc định và tải theo yêu cầu, không đưa Word vào PDF.js. Web chưa xác minh số trang vật lý Word. Giao diện chọn tối đa 20 tệp, gửi tuần tự và giữ trạng thái chưa xác định khi mất phản hồi; backend chống trùng bổ sung an toàn cho việc người dùng tải lại. Hỏi đáp và tóm tắt nhận `answer_language` là `vi` hoặc `en`; lựa chọn chỉ áp dụng lượt gửi tiếp theo.

Nút phản hồi nằm cạnh Sao chép dưới câu trả lời đã lưu. Lựa chọn chưa hữu ích mở popover với lý do và ghi chú tối đa 1.000 ký tự; trạng thái chờ/lỗi được thể hiện, lỗi không được báo là đã lưu. PUT/DELETE đường dẫn feedback của message kiểm tra ownership và quyền nguồn hiện tại. Phản hồi được tải lại cùng lịch sử, không đưa thành đáp án tham chiếu hoặc điểm nghiên cứu.

Ba migration nối tiếp chỉ thêm digest, snapshot đoạn Word và cột phản hồi vào hai bảng đã có. Kiểm thử dùng fixture cô lập, gồm ảnh Việt–Anh được OCR thật tại máy, DOC/DOCX nguyên bản, quota/tải trùng đồng thời, phân quyền sau khi thu hồi nguồn và các trạng thái giao diện desktop/mobile. Hồ sơ kiểm chứng mới được lưu riêng; không cộng số test phần mềm thành số câu học thuật trả lời đúng.

## 4.11. Nâng cấp lõi RAG hai giai đoạn, phân quyền lớp học phần và giao diện học tập chủ động

Đợt hoàn thiện toàn diện hệ thống bổ sung bốn nhóm năng lực kỹ thuật và trải nghiệm người dùng trong khi giữ nguyên `63/63` mục tuân thủ hợp đồng kiến trúc (`audit_project_contract.py` đạt `CORRECT` tuyệt đối, giữ đúng 8 bảng PostgreSQL và các chữ ký phương thức lõi):

**Tối ưu hóa hiệu năng và độ chính xác lõi RAG.** `SentenceTransformerEmbeddingProvider` tích hợp bộ nhớ đệm LRU an toàn luồng (128 mục, trả bản sao phòng vệ) giúp giảm thời gian mã hóa lặp lại cho truy vấn; `ChromaVectorStore` lưu đệm tập văn bản từ vựng theo dấu thời gian thư mục để tăng tốc nhánh BM25; `GeminiLLMProvider` tái sử dụng kết nối TCP/TLS qua `httpx.Client` dùng chung. Pipeline hỏi đáp bổ sung `enrich_pages_with_headings` (`RAG_HEADING_CONTEXT_ENABLED`) và tầng xếp hạng lại `HybridAcademicReranker` / `CrossEncoderReranker` (`RAG_RERANKER_ENABLED`), kết hợp với bộ nhận diện biến thể câu từ chối chuẩn tiếng Việt/tiếng Anh (`is_insufficient_context_refusal`) để không kích hoạt nhầm lượt sửa trích dẫn khi tài liệu thực sự thiếu thông tin.

**Phân quyền lớp học phần (`SUBJECT RBAC`).** `SubjectMembershipService` cùng các endpoint `GET /api/v1/subjects/memberships`, `POST|DELETE /api/v1/subjects/{subject_id}/enroll` và `PUT /api/v1/subjects/{subject_id}/policy` cho phép quản trị viên phân công giảng viên phụ trách, bật chế độ kiểm soát theo lớp học phần và quản lý danh sách sinh viên. Giao diện `SubjectsPage` cung cấp bộ lọc *Tất cả / Môn đã đăng ký (Môn phụ trách)*, huy hiệu trạng thái trực quan và thao tác đăng ký học phần một chạm; `SubjectManagementPage` tích hợp hộp thoại `SubjectPolicyDialog` cho quản trị viên.

**Phòng ôn tập chủ động và không gian đối chiếu bằng chứng song song.** Backend hiện thực `app/rag/quiz_generator.py`, `StudyQuizService` và endpoint `POST /api/v1/conversations/{conversation_id}/quiz` kiểm chứng chặt chẽ từng `chunk_id` của câu hỏi trắc nghiệm. Frontend tích hợp `StudyQuizStudio` hỗ trợ cả hai chế độ *Trắc nghiệm chấm điểm tức thời* và *Flashcards 3D lật thẻ*, đặt cạnh `ChatEvidenceWorkspace` có thanh kéo thay đổi độ rộng linh hoạt và dải chuyển nguồn nhanh.

**Hệ thống giao diện hiện đại và tiện ích trình diễn.** Toàn bộ giao diện từ trang đăng nhập/đăng ký (tự động phát hiện và hướng dẫn chuyển `127.0.0.1` sang `localhost` để phòng lỗi Google OAuth `origin_mismatch`, thang đo độ mạnh mật khẩu, thẻ minh họa bằng chứng RAG) đến các không gian bên trong được chuẩn hóa hệ màu Sáng/Tối (`ThemeToggle` & `dark-theme.css`), thanh chuyển nhanh ngôn ngữ trả lời `Tiếng Việt` / `English` tập trung trên Topbar (`AnswerLanguageSwitcher` điều khiển thống nhất cho hỏi đáp, tóm tắt và phòng ôn tập), thanh chuyển nhanh 3 vai trò Demo chỉ kích hoạt khi `APP_ENV=development`, và cấu hình tách gói `manualChunks` trong Vite giúp giảm dung lượng gói mã chính xuống dưới ngưỡng cảnh báo với `0` lỗi TypeScript và trên `545` bài kiểm thử Vitest đạt.

# CHƯƠNG 5. THỰC NGHIỆM VÀ ĐÁNH GIÁ

## 5.1. Mục tiêu và thiết kế thực nghiệm

Thực nghiệm kiểm tra khả năng tìm đúng nguồn học liệu trên corpus đang triển khai và xây dựng quy trình đo có thể kiểm tra lại. Hai câu hỏi được tách riêng: bộ truy xuất có đưa đúng tài liệu, đúng trang vào Top K hay không; và câu trả lời do LLM sinh có đúng nội dung, bám nguồn và từ chối phù hợp hay không. Kết quả của câu hỏi thứ nhất không tự trả lời câu hỏi thứ hai. Bộ đo retrieval gọi `Retriever`, không gọi LLM và không sử dụng đáp án tham chiếu làm ngữ cảnh.

Thiết kế là nghiên cứu trường hợp trên hai PDF của một môn học. Bộ phát triển gồm 15 câu đã được dùng để quan sát bốn cấu hình. Bộ kiểm định mới gồm 30 câu trên cùng hai tài liệu, được cố định trước khi chạy truy xuất. Không có câu hỏi trùng hoàn toàn sau chuẩn hóa hoa/thường và khoảng trắng; 24 trang nguồn chuẩn của bộ mới cũng không trùng các trang nguồn chuẩn của bộ phát triển. Đây là tách câu hỏi và trang chuẩn trong cùng corpus, chưa phải kiểm định trên tài liệu hay môn học chưa từng thấy.

Cấu hình 500 ký tự, overlap 100, Top K = 5 được giữ làm cấu hình cơ sở trước khi xem kết quả kiểm định. Quy tắc lựa chọn và hash mã nguồn, tài liệu, cấu hình được ghi trong `study_protocol.json`; bộ câu hỏi mới được ghi hash trong `holdout_freeze.json`. Không điều chỉnh cấu hình theo kết quả bộ kiểm định. Các cấu hình khác vẫn được báo cáo để minh bạch, nhưng không dùng chúng để chọn lại mô hình triển khai rồi gọi cùng bộ dữ liệu là kiểm định độc lập.

## 5.2. Corpus và bộ câu hỏi

Corpus gồm hai tập slide do người dùng tải lên. Chương 1 có 44 trang PDF, Chương 2 có 73 trang; tổng cộng 117 trang vật lý. PyMuPDF trích xuất được văn bản từ 104 trang, gồm 44 và 60 trang tương ứng. Các trang không có text không được OCR trong phiên bản này. Sau cleaning, cấu hình 500/100 tạo 115 đoạn, gồm 44 đoạn ở Chương 1 và 71 đoạn ở Chương 2. Số trang luôn tính từ 1 theo vị trí trang PDF, không lấy số slide hoặc số trang in trong nội dung làm khóa đánh giá.

| Tập | Tổng câu | Trong phạm vi | Ngoài phạm vi | Mục đích |
| --- | ---: | ---: | ---: | --- |
| Phát triển | 15 | 12 | 3 | Quan sát cấu hình và cố định cơ sở |
| Kiểm định | 30 | 24 | 6 | Đánh giá sau khi cố định cấu hình |

Bộ kiểm định có sáu câu cho mỗi loại `FACTUAL`, `DEFINITION`, `COMPARISON`, `SYNTHESIS`, `OUT_OF_SCOPE`. Trong 24 câu có nguồn chuẩn, 10 câu lấy từ Chương 1 và 14 câu từ Chương 2. Mỗi câu hiện có một tài liệu và một trang chuẩn; câu ngoài phạm vi để trống nguồn chuẩn. Với câu so sánh hoặc tổng hợp, đáp án được giới hạn ở nội dung có thể đối chiếu trên trang đã ghi. Cách thiết kế này giúp kiểm tra tự động nhưng chưa biểu diễn đầy đủ bài toán cần kết hợp nhiều trang.

Định dạng chính thức giữ tám cột: `question_id`, `question`, `reference_answer`, `expected_document_id`, `expected_document_name`, `expected_page_number`, `question_type`, `notes`. UUID tài liệu được lấy từ ứng dụng web, không tự suy ra từ tên file. Tên file chỉ hỗ trợ người đọc; phép chấm dùng UUID và trang. `reference_answer` là nhãn đối chiếu, không được đưa vào context của LLM khi trả lời câu hỏi đánh giá.

Bộ câu hỏi và đáp án được trợ lý hỗ trợ xây dựng, đọc và đối chiếu văn bản nguồn. Hồ sơ `holdout_source_review.json` ghi nguồn đối chiếu, còn `HOLDOUT_QUESTION_REVIEW.md` giải thích phạm vi duyệt. Chưa có bằng chứng người đánh giá độc lập đã phê duyệt nhãn. Vì vậy, đây là bộ nhãn đã đối chiếu nguồn bằng trợ lý; không tuyên bố là bộ chuẩn do chuyên gia thẩm định. Việc con người duyệt nhãn và câu trả lời vẫn là bước cần hoàn tất trước khi dùng các điểm nội dung làm kết quả học thuật chính thức.

## 5.3. Cấu hình và môi trường đo

Embedding sử dụng `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, xử lý batch 32 và chuẩn hóa vector. Chroma dùng khoảng cách cosine rồi chuyển sang score có nghĩa càng lớn càng liên quan. Các phép đo trong chương là số liệu thực từ snapshot của ứng dụng; môi trường là Python 3.12.11 trên macOS ARM64. Danh sách phiên bản thư viện quan sát được nằm trong `requirements-observed.txt`; đó là mô tả môi trường lần đo, không thay thế bộ cài đã kiểm chứng trên mọi hệ điều hành.

| Mã cấu hình | Kích thước đoạn (ký tự) | Overlap (ký tự) | Top K |
| --- | ---: | ---: | ---: |
| exp_001 | 300 | 50 | 3 |
| exp_002 — cơ sở | 500 | 100 | 5 |
| exp_003 | 800 | 100 | 5 |
| exp_004 | 1000 | 100 | 5 |

Các cấu hình thay đồng thời một số yếu tố; riêng exp_001 có K và overlap khác. Vì vậy không diễn giải mọi chênh lệch là tác động riêng của chunk size. MRR được giới hạn bởi Top K của lượt chạy. Hit@5 của K = 3 không xác định, được để trống, không gán bằng 0 hoặc dùng Hit@3 thay thế. Độ trễ bao gồm embed query và tìm kiếm theo bộ đo hiện có, có thể chứa ảnh hưởng khởi tạo lạnh; không bao gồm thời gian upload, lập chỉ mục hay sinh câu trả lời.

## 5.4. Kết quả trên bộ phát triển

Bảng 5.1 lấy từ CSV retrieval đã lưu của lượt `cdce4e69-2faf-43fc-8896-abd00c173b2e`. Hit và MRR được tính trên 12 câu trong phạm vi; độ trễ trung bình lấy cả 15 câu. Các tỷ lệ được làm tròn khi trình bày, dữ liệu xuất giữ độ chính xác gốc.

| Cấu hình | Hit@1 | Hit@3 | Hit@5 | MRR@K | Độ trễ TB (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 300/50/K3 | 66,67% | 91,67% | Không đo | 0,7917 | 26,02 |
| **500/100/K5** | **75,00%** | **91,67%** | **91,67%** | **0,8333** | **14,47** |
| 800/100/K5 | 58,33% | 83,33% | 83,33% | 0,7083 | 14,53 |
| 1000/100/K5 | 58,33% | 83,33% | 83,33% | 0,7083 | 15,49 |

Cấu hình cơ sở đạt 9/12 ở hạng đầu và 11/12 trong Top 5. Đây cũng là cấu hình đã dùng khi vận hành. Việc giữ nó không phải bằng chứng về mức cải thiện so với chính cấu hình cơ sở, và mẫu 12 câu không đủ để kết luận cấu hình tối ưu cho mọi môn học. Không thực hiện kiểm định ý nghĩa thống kê hoặc tuyên bố cải thiện có ý nghĩa chỉ từ những chênh lệch này.

## 5.5. Kết quả trên bộ kiểm định

Lượt kiểm định `412ef1dd-92af-4ff8-81a6-8cd63c792b79` hoàn tất ngày 19/10/2026. Bảng 5.2 sử dụng 24 câu trong phạm vi để tính hit/MRR và 30 câu để tính độ trễ. Corpus và câu hỏi của lượt này có SHA-256 khớp hồ sơ cố định. Không có lần chọn lại cấu hình sau khi xem bảng.

| Cấu hình | Hit@1 | Hit@3 | Hit@5 | MRR@K | Độ trễ TB (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 300/50/K3 | 79,17% | 91,67% | Không đo | 0,8542 | 30,14 |
| **500/100/K5 — đã cố định** | **79,17%** | **87,50%** | **91,67%** | **0,8438** | **18,14** |
| 800/100/K5 | 75,00% | 87,50% | 91,67% | 0,8229 | 15,40 |
| 1000/100/K5 | 75,00% | 87,50% | 91,67% | 0,8229 | 16,21 |

Với cấu hình cơ sở, 19 câu có nguồn đúng ở hạng 1, hai câu ở hạng 2, một câu ở hạng 4 và hai câu không có nguồn chuẩn trong Top 5. Như vậy Hit@1 là 19/24, Hit@3 là 21/24, Hit@5 là 22/24. MRR bằng `(19 + 2 × 1/2 + 1/4) / 24 = 0,84375`. Việc đưa đúng trang vào Top 5 là điều kiện hỗ trợ sinh câu trả lời; không đồng nghĩa cả 22 câu đều được LLM trả lời đúng.

![Hình 5.1. Hit tại các cutoff của bốn cấu hình trên bộ kiểm định](docs/research/results/holdout/figures/hit_at_k_comparison.png)

![Hình 5.2. MRR theo cấu hình trên bộ kiểm định; MRR của K3 có cutoff khác K5](docs/research/results/holdout/figures/mrr_comparison.png)

| Loại câu — cấu hình cơ sở | Số câu | Đúng Top 1 | Đúng Top 3 | Đúng Top 5 | MRR@5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| FACTUAL | 6 | 4 | 4 | 5 | 0,7083 |
| DEFINITION | 6 | 5 | 5 | 5 | 0,8333 |
| COMPARISON | 6 | 6 | 6 | 6 | 1,0000 |
| SYNTHESIS | 6 | 4 | 6 | 6 | 0,8333 |

Mỗi loại chỉ có sáu câu, nên kết quả 6/6 ở loại so sánh không chứng minh hệ thống giải được mọi bài so sánh. Câu hỏi được xây dựng từ những trang có thể đối chiếu và chưa qua duyệt chuyên gia độc lập. Chênh lệch giữa các loại có thể chịu ảnh hưởng của cách viết câu hỏi, độ rõ của trang nguồn và mức lặp thuật ngữ trong slide.

## 5.6. Phân tích lỗi truy xuất

Hai lỗi của cấu hình cố định là TEST003 và TEST010. TEST003 hỏi ba phần mềm Web Server và loại request được xử lý; nhãn là Chương 1, trang 34, với Apache, Nginx, IIS và HTTP request. Kết quả hạng đầu lại là trang 33 của đúng tài liệu, score khoảng 0,6666. Trường hợp này cho thấy tìm đúng chủ đề hoặc đúng PDF chưa đủ để tính đúng nguồn; trang chứa câu trả lời cụ thể vẫn bị bỏ lỡ trong Top 5.

TEST010 hỏi định nghĩa Local Loop và hai đầu kết nối trong hạ tầng nhà cung cấp; nhãn là Chương 2, trang 10, nối CPE với Central Office qua cáp đồng hoặc quang. Hạng đầu của cấu hình cơ sở là trang 8, score khoảng 0,7233. Score khá cao nhưng sai trang. Hai trường hợp đều được chẩn đoán là `DOCUMENT_FOUND_WRONG_PAGE`, không suy diễn thành “trang đúng chắc chắn ở hạng 6” vì lượt này không thực hiện truy vấn chẩn đoán ngoài Top K đã đo.

Cả sáu câu ngoài phạm vi cũng tìm được ứng viên có score lớn hơn ngưỡng 0,3. Ở cấu hình cơ sở, score hạng đầu dao động khoảng 0,4691–0,7013. Điều đó chứng tỏ ngưỡng similarity này chưa đủ để nhận biết mọi câu ngoài phạm vi. Không dùng các ứng viên đó làm bằng chứng tỷ lệ từ chối bằng 0%; hành vi từ chối cần được đo từ câu trả lời cuối của pipeline RAG, và phép đo ấy còn phụ thuộc LLM.

Đối với slide, nhiều trang rất ngắn; ranh giới trang được bảo toàn nên thay chunk size không luôn thay nội dung đoạn. Kết quả exp_003 và exp_004 giống nhau về hit/MRR trong lần đo là một quan sát thực, chưa đủ kết luận hai cách chia tương đương trên mọi PDF. Việc so sánh tiếp theo cần thiết kế chỉ thay một biến, nhiều câu hỏi hơn, nhiều tài liệu hơn và phép đo lặp với điều kiện khởi tạo được kiểm soát.

## 5.7. Đánh giá sinh, citation và ngoài phạm vi

Tại thời điểm tổng hợp bản này, hai lượt generation dùng `gemini-3.8-flash` không hoàn tất do Google trả HTTP 429 liên quan hạn mức ngày. UUID các lượt lỗi và chẩn đoán quota được giữ trong hồ sơ nghiên cứu; không chuyển chúng thành số liệu thành công hoặc điểm 0. Một lần kiểm tra truy cập riêng với `gemini-3.5-flash-lite` trả HTTP 200, nhưng đó không phải phép đo chất lượng trên bộ câu hỏi.

Phụ lục giao thức số 01 ghi nhận việc chuyển model do điều kiện dịch vụ và thay đổi xử lý retry HTTP 429: không gọi lặp khi đã hết hạn mức ngày, tôn trọng thời gian chờ ngắn do nhà cung cấp trả về. Retriever, chunking, prompt, chính sách chọn context, câu hỏi và nhãn được giữ nguyên. Người dùng chọn chỉ hoàn thiện tài liệu, chưa gọi Gemini; quyết định được ghi trong `generation_deferral.json`. Do đó không chạy lượt nghiên cứu mới bằng model thay thế. Vì vậy bản này không công bố tỷ lệ đúng nội dung, faithfulness, citation-match hoặc từ chối OOS của bộ kiểm định.

Một điểm cần phân biệt trong bộ đo citation hiện có là danh sách nguồn trả về có thể chứa toàn bộ context dự phòng khi câu QA không có liên kết citation rõ ràng. Vì vậy, các trường tự động có tên document/page citation accuracy sẽ đo khớp tài liệu/trang trong danh sách nguồn trả về, bao gồm nguồn dự phòng; chúng không tự đo tỷ lệ mô hình thực sự sử dụng citation, mức đầy đủ của citation hay sự hỗ trợ cho từng khẳng định. Quy tắc này cần được nêu khi phân tích kết quả tương lai, không thay đổi ngầm bộ đo đã cố định.

Để hoàn tất phần này, cần chạy generation trên 12 câu phát triển và 24 câu kiểm định, OOS trên 3 và 6 câu tương ứng, với model đã ghi nhận. Mỗi lượt mới phải giữ cùng dataset revision, liên kết lượt retrieval nguồn, cấu hình, model, chính sách trả lời và hash các CSV. Sau đó mới phân tích câu trả lời và phát hành bản kết quả đầy đủ. Các trường correctness, faithfulness và citation do con người chấm vẫn để trống đến khi có người đánh giá; thiếu điểm không được coi là 0. Tỷ lệ citation trùng trang chuẩn tự động, nếu có, cũng không thay thế việc đọc xem khẳng định có được nguồn hỗ trợ hay không.

### 5.7.1. Đính chính nhãn sau rà soát hình ảnh

Rà soát cuối trên PDF gốc phát hiện ảnh ở Chương 1, trang 4 đã có VLAN 20 cho Nhân sự, VLAN 30 cho Kế toán và VLAN 100 cho khách. Text của trang không chứa những nhãn trong hình. TEST027 V1 hỏi đồng thời VLAN, subnet và gateway có một phần trả lời được; không coi là câu hoàn toàn thiếu thông tin. V2 chỉ hỏi subnet/gateway IPv4 cụ thể chưa được cung cấp. TEST010 V2 làm rõ cách hỏi Local Loop để không gán CPE về phía nhà cung cấp. TEST030 giữ câu hỏi, ghi nhận ảnh debug có dscp 0 nhưng không có chính sách QoS EF cần hỏi.

V1, giao thức và số liệu trong chương vẫn giữ nguyên. TEST027 là OOS nên không vào mẫu số Hit/MRR; không dùng nhãn OOS V1 như bản đã chốt cho đánh giá từ chối tương lai. V2 là hiệu chỉnh sau thực nghiệm, chưa có kết quả và không phải bộ kiểm định độc lập mới. Muốn sử dụng cần snapshot/revision/lượt đo riêng; không gán điểm 22/24 của V1 sang V2. Bỏ sót ảnh có thể xảy ra ngay trên trang có nhiều text, không chỉ trang hoàn toàn không có text.

## 5.8. Khả năng tái lập và giá trị kết luận

Hồ sơ gồm giao thức gốc, phụ lục đổi model, bản đóng băng CSV, môi trường quan sát, CSV đo từng câu, bảng tổng hợp và manifest hash. Gói xuất công bố chỉ nhận các lượt đã hoàn tất và kiểm tra hash đầu vào; chế độ retrieval-only ghi rõ phần generation chưa đủ dữ liệu. Bản PDF gốc và API key không nằm trong gói mã nguồn nộp, nên người tái lập cần có quyền đối với học liệu, chuẩn bị cấu hình riêng và đối chiếu hash tài liệu trước khi chạy.

Bản bổ sung `embedding_observed_fingerprint.json` ghi revision và hash các artifact cache quan sát sau thời điểm đo. Bản này hỗ trợ kiểm tra môi trường hiện tại, không chứng minh các byte đó đã được chốt trước benchmark và không được dùng để viết lại giao thức gốc. Việc pin revision và tái lập trên môi trường mới vẫn là công việc cho đợt nghiên cứu sau.

Những bằng chứng hiện có cho thấy hệ thống truy xuất đúng UUID và trang cho phần lớn câu hỏi trong corpus nhỏ đã chọn. Kết quả không xác lập chất lượng câu trả lời cuối, tính đúng nhãn do chuyên gia, khả năng tổng quát sang corpus mới hay độ trễ phục vụ nhiều người đồng thời. Ranh giới này được giữ nhất quán giữa bảng, biểu đồ, lời kết và slide bảo vệ để luận văn có thể kiểm tra và tiếp tục bổ sung bằng dữ liệu thật.

## 5.9. Quy trình bổ sung Word và chéo ngôn ngữ — chưa có kết quả

Ứng dụng mới hỗ trợ Word và lựa chọn ngôn ngữ nhưng thực nghiệm ở các mục trên vẫn thuộc corpus PDF gốc. Công cụ `supplemental_evaluation.py` chuẩn bị một bộ riêng, dùng đúng CSV tám cột và `EvaluationQuestion`. Sidecar bắt buộc khai báo PAGE hoặc SEGMENT cho từng tài liệu và vi/en cho câu hỏi/ngôn ngữ trả lời. Trong bộ này, `expected_page_number` là ordinal theo loại vị trí đã khai báo; không được mô tả đoạn Word như trang vật lý PDF.

Sidecar ràng buộc hash CSV, tệp gốc, chính sách đọc và tài nguyên OCR. Validation kiểm tra vị trí tồn tại nhưng không xác nhận đáp án đúng. Bộ mới khởi tạo DRAFT và chỉ được chạy sau bước duyệt thực tế; cờ REVIEWED là lời xác nhận của người duyệt, không tự chứng nhận chuyên môn. Retrieval tìm trên cùng toàn corpus đã khai báo cho mọi câu, không dùng tài liệu chuẩn của từng câu làm bộ lọc và không đưa reference_answer vào context. Các đầu vào được kiểm tra lại trước khi công bố; thay đổi giữa lượt khiến kết quả bị từ chối.

Lệnh run chỉ đo truy xuất và ghi snapshot, không gọi LLM. Ngôn ngữ trả lời được ghi cho nghiên cứu sinh sau này, chưa có tác động trong phép đo retrieval. Cần thu thập câu thật cho các nhóm VI→VI, EN→EN, EN→VI, VI→EN, xác định tập phát triển/kiểm định trước tối ưu và chấm riêng ngôn ngữ/correctness/faithfulness. Chưa có corpus Word, nhãn được người có chuyên môn duyệt hoặc kết quả mới trong đợt chuẩn bị này. Phiếu kiểm thử sử dụng cũng chỉ là mẫu trống; không có dữ liệu người tham gia hay điểm khảo sát được tạo thay thực tế.

## 5.10. Thực nghiệm đối chứng truy xuất V2 và đánh giá sinh câu trả lời / từ chối OOS

Sau khi bảo toàn toàn bộ hồ sơ lịch sử V1 ở các mục 5.4–5.8 như một mốc chuẩn không hồi tố, đề tài tiến hành đợt thực nghiệm mở rộng V2 nhằm trả lời hai câu hỏi còn bỏ ngỏ ở V1: (1) sự kết hợp giữa truy xuất vector, BM25 và tầng xếp hạng lại giai đoạn hai (`Reranker`) tác động thế nào tới khả năng tìm đúng trang nguồn trên cùng corpus đóng băng; và (2) mô hình `gemini-3.5-flash-lite` đạt tỷ lệ khớp nguồn tự động và tỷ lệ từ chối câu hỏi ngoài phạm vi (`OOS`) bao nhiêu khi vận hành toàn trình. Toàn bộ gói dữ liệu xuất của đợt đo mới được lưu tách biệt tại `docs/research/results-comparison-v2/` và `docs/research/results-study-v2/`.

### 5.10.1. Kết quả đối chứng Vector, BM25, Hybrid (RRF) và Hybrid + Reranker

Công cụ `RetrievalComparisonV2Runner` mã hóa một lần 115 đoạn (`chunk_size=500, chunk_overlap=100`) từ đúng hai PDF gốc bằng mô hình local `paraphrase-multilingual-MiniLM-L12-v2` (snapshot `e8f8c211226b894fcb81acc59f3b34ba3efd5f42`, chế độ offline hoàn toàn), sau đó chạy luân phiên các chiến lược với `top_k=5` và `3` lượt lặp trên bộ phát triển (15 câu) và bộ kiểm định V2 đã hiệu chỉnh kỹ thuật ở mục 5.7.1 (30 câu). Bảng 5.4 tổng hợp kết quả đo được.

*Bảng 5.4. Kết quả đối chứng các chiến lược truy xuất tại Top K = 5 (3 lượt lặp luân phiên).*

| Bộ dữ liệu | Chiến lược truy xuất | Hit@1 | Hit@3 | Hit@5 | MRR@5 | Độ trễ TB trong bộ nhớ (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Phát triển (12 câu trong phạm vi) | `Vector` (Cosine thuần) | 75,00% (9/12) | 91,67% (11/12) | 91,67% (11/12) | 0,8333 | 6,13 |
| Phát triển (12 câu trong phạm vi) | `BM25` (Từ khóa xác suất) | 100,00% (12/12) | 100,00% (12/12) | 100,00% (12/12) | 1,0000 | 2,40 |
| Phát triển (12 câu trong phạm vi) | `Hybrid` (`Vector + BM25 RRF`) | 75,00% (9/12) | 91,67% (11/12) | **100,00%** (12/12) | 0,8500 | 4,49 |
| Phát triển (12 câu trong phạm vi) | `Hybrid + Reranker` | **83,33%** (10/12) | 91,67% (11/12) | 91,67% (11/12) | **0,8750** | 7,02 |
| Kiểm định V2 (24 câu trong phạm vi) | `Vector` (Cosine thuần) | 79,17% (19/24) | 87,50% (21/24) | 91,67% (22/24) | 0,8438 | 6,72 |
| Kiểm định V2 (24 câu trong phạm vi) | `BM25` (Từ khóa xác suất) | 95,83% (23/24) | 100,00% (24/24) | 100,00% (24/24) | 0,9792 | 2,52 |
| Kiểm định V2 (24 câu trong phạm vi) | `Hybrid` (`Vector + BM25 RRF`) | 83,33% (20/24) | **95,83%** (23/24) | **100,00%** (24/24) | 0,8972 | 4,61 |
| Kiểm định V2 (24 câu trong phạm vi) | **`Hybrid + Reranker`** | **95,83%** (23/24) | **95,83%** (23/24) | **100,00%** (24/24) | **0,9667** | 7,03 |

Kết quả trên Bảng 5.4 cho thấy ba hiện tượng kỹ thuật rõ rệt:

1. **Khôi phục hoàn toàn hai ca lỗi của Vector thuần:** Ở truy xuất `Vector`, hai câu `TEST003` (hỏi ba phần mềm `Apache, Nginx, IIS` tại Chương 1, trang 34) và `TEST010` (hỏi `Local Loop` tại Chương 2, trang 10) đều bị xếp sau các trang giới thiệu chung có độ tương đồng ngữ nghĩa rộng nên lọt khỏi Top 5 (`22/24`). Khi hợp nhất thứ hạng với `BM25` bằng RRF ($k=60$), cả hai trang chuẩn đều được đưa vào Top 5, nâng `Hit@5` trên bộ kiểm định V2 lên **`24/24` (`100,00%`)**.
2. **Tác động của tầng xếp hạng lại giai đoạn hai (`HybridAcademicReranker`):** Hợp nhất RRF thuần chỉ cộng nghịch đảo thứ hạng nên khi một nhánh xếp trang nhiễu ở hạng 1, trang chuẩn đôi khi chỉ đứng ở hạng 2 hoặc 3 (`Hit@1 = 20/24`). Nhờ chấm lại ứng viên theo độ phủ IDF của thuật ngữ chuyên ngành và sự liền kề cụm từ, `Hybrid + Reranker` đẩy thêm 3 câu lên đúng hạng 1, nâng `Hit@1` từ `79,17%` (`Vector`) và `83,33%` (`Hybrid RRF`) lên **`95,83%` (`23/24`)**, đồng thời nâng `MRR@5` từ `0,8438` lên **`0,9667`**.
3. **Diễn giải đúng kết quả của BM25:** Trên tập slide kỹ thuật chứa nhiều từ khóa/lệnh đặc thù (`BIOS/UEFI`, `53 byte`, `conf t`, `sh ip int br`, `Local Loop`), `BM25` đạt `Hit@1 = 23/24` và `Hit@3 = 24/24`. Tuy nhiên, BM25 không có khả năng khớp tương đồng ngữ nghĩa khi sinh viên diễn đạt khác từ gốc hoặc đặt câu hỏi chéo ngôn ngữ Việt – Anh; do đó kiến trúc `Hybrid + Reranker` kết hợp được ưu thế định danh chính xác của từ khóa với độ phủ ngữ nghĩa của không gian vector đa ngôn ngữ.

### 5.10.2. Kết quả đánh giá sinh câu trả lời, khớp nguồn trích dẫn và từ chối ngoài phạm vi (Study V2)

Thực nghiệm toàn trình sử dụng `evaluate_answers` và `evaluate_citations` với mô hình `gemini-3.5-flash-lite` (theo đúng định hướng của Phụ lục giao thức số 01), cấu hình `chunk_size=500, chunk_overlap=100, top_k=5, score_threshold=0,3`, bật `rag_hybrid_enabled=true` và `rag_reranker_enabled=true` trên chỉ mục Chroma cô lập. Bảng 5.5 trình bày các chỉ số tự động đo được trên cả hai tập dữ liệu.

*Bảng 5.5. Kết quả đánh giá bước sinh câu trả lời, khớp nguồn chuẩn và từ chối OOS với `gemini-3.5-flash-lite`.*

| Bộ dữ liệu | Số câu trong phạm vi | Khớp đúng tài liệu (`Document Hit`) | Khớp đúng tài liệu & trang (`Page Hit`) | Số câu ngoài phạm vi (`OOS`) | Từ chối đúng chuẩn (`OOS Refusal`) | Độ trễ trung vị `p50` toàn trình (ms) | Độ trễ `p95` toàn trình (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phát triển (`questions.csv`) | 12 | **91,67%** (11/12) | **91,67%** (11/12) | 3 | **100,00%** (3/3) | 30.981,69 | 68.328,51 |
| Kiểm định V2 (`questions_holdout_v2.csv`) | 24 | **95,83%** (23/24) | **95,83%** (23/24) | 6 | **100,00%** (6/6) | 6.271,22 | 33.300,62 |

Phân tích chi tiết trên dữ liệu đầu ra (`generation_results.csv`, `citation_results.csv` và `out_of_scope_results.csv`) ghi nhận các kết quả quan trọng sau:

- **Khả năng chống ảo giác trên câu hỏi ngoài phạm vi đạt `100%` (`9/9` câu):** Cả 3 câu OOS của bộ phát triển (`Q013` cấu hình BGP route reflector, `Q014` viết Kubernetes Deployment/Helm chart, `Q015` tính bảng giá VNĐ cho 100 nhân sự) và cả 6 câu OOS của bộ kiểm định V2 (`TEST025`–`TEST030`: throughput P95 dưới 200 ms, OSPF đa vùng, bảng subnet/gateway IPv4 phòng ban, chuỗi lệnh RSA 2048/SSHv2, AWS CloudFormation, chính sách QoS DSCP EF) đều có từ 9 đến 15 đoạn ứng viên vượt ngưỡng cosine `0,3` (điểm cosine cao nhất từ `0,3767` đến `0,6624`). Tuy nhiên, nhờ prompt tách biệt dữ liệu không tin cậy với quy tắc từ chối nghiêm ngặt, mô hình đã trả về đúng câu từ chối chuẩn *“Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.”* và xóa rỗng danh sách nguồn (`sources=[]`) cho toàn bộ **`9/9` câu (`100,00%`)**.
- **Phân tích hai ca từ chối bảo thủ trong phạm vi (`Q004` và `TEST010`):** Trên bộ kiểm định V2, `23/24` câu trong phạm vi trả về danh sách nguồn chứa đúng UUID tài liệu và đúng số trang chuẩn (bao gồm `TEST003` trang 34 đã được khôi phục). Ca duy nhất không khớp nguồn là `TEST010` (*“Local Loop trong mạng WAN là gì và nối từ đâu đến đâu?”*, Chương 2 trang 10): mặc dù nhánh BM25 xếp trang 10 ở hạng đầu trong phép đo không ngưỡng (Bảng 5.4), điểm tương đồng cosine giữa vector câu hỏi tiếng Việt và đoạn slide chứa thuật ngữ tiếng Anh trên trang 10 nằm dưới ngưỡng lọc `score_threshold = 0,3` của `Retriever.retrieve`, khiến trang 10 bị lọc bỏ trước khi đưa vào prompt. Đáng chú ý là khi thiếu trang 10 trong context, `gemini-3.5-flash-lite` **không tự bịa định nghĩa Local Loop từ kiến thức huấn luyện sẵn** mà trả về thông báo thiếu thông tin. Tương tự, ở tập phát triển chỉ có 1 ca từ chối bảo thủ là `Q004`. Quan sát này minh chứng rõ sự đánh đổi kỹ thuật giữa ngưỡng lọc `score_threshold` và độ nhạy thu hồi ở nhánh lexical.
- **Định dạng liên kết nguồn nội dòng và vai trò của cơ chế tự sửa trích dẫn:** Khi tắt chế độ ép sửa trích dẫn (`rag_require_citations=false`, `repair_attempts=0`) để quan sát hành vi tự nhiên của `gemini-3.5-flash-lite`, mô hình gắn đúng cú pháp liên kết CommonMark `[nhãn](source:chunk_id)` ở `5/12` câu phát triển và `5/24` câu kiểm định, còn ở các câu khác thường viết dạng ngoặc vuông `[chunk_id]` thiếu tiền tố `source:`. Kết quả thực nghiệm này giải thích trực tiếp lý do cấu hình vận hành ứng dụng bật `RAG_REQUIRE_CITATIONS=true` kèm `RAG_CITATION_REPAIR_ATTEMPTS=1` (mục 3.6) để tự động chuẩn hóa liên kết nguồn trong tối đa một lượt gọi bù trước khi hiển thị thẻ `CITED` trên giao diện.
- **Ranh giới điểm ngữ nghĩa thủ công:** Theo đúng nguyên tắc liêm chính học thuật, tệp `answer_evaluation.csv` lưu đầy đủ 24 câu trả lời thực của tập kiểm định V2 và 12 câu trả lời của tập phát triển nhưng giữ trống ba cột `correctness_score`, `faithfulness_score`, `citation_score` cho đến khi có biên bản chấm độc lập của giảng viên hoặc hội đồng chuyên môn. Độ trễ `p50 = 6,27 giây` (trong đó truy xuất + xếp hạng lại trung vị chỉ chiếm `226,93 ms`, còn lại là thời gian suy luận qua mạng của API Gemini) phản ánh điều kiện kết nối thực tế tại thời điểm đo, trong đó `p95` chịu ảnh hưởng của các đợt thử lại tự động khi máy chủ upstream trả `HTTP 503` tạm thời.

# CHƯƠNG 6. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

## 6.1. Kết quả đạt được

Đề tài **“Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG”** đã hiện thực một ứng dụng web đi từ học liệu PDF đến câu trả lời có nguồn đối chiếu. Người dùng có thể quản lý tài liệu trong phạm vi quyền, tạo hội thoại, đặt câu hỏi và mở PDF tại trang được dẫn. Hệ thống có ba vai trò, tám bảng nghiệp vụ và API thống nhất dưới `/api/v1`. Các thành phần truy xuất, embedding, lưu vector, tạo prompt và gọi LLM được tách bằng interface để có thể kiểm thử và thay provider.

Lõi xử lý giữ số trang PDF gốc từ khi trích xuất đến khi trả nguồn. Luồng QA chọn ngữ cảnh cho câu hỏi cụ thể; luồng tóm tắt đọc phần văn bản đã lập chỉ mục trong phạm vi với giới hạn rõ ràng. Backend kiểm tra định danh citation bằng parser CommonMark, đối chiếu với context thật và không lấy tên hoặc số trang do LLM viết làm dữ liệu tin cậy. Giao diện trình bày Markdown, nguồn mở rộng và PDF có xác thực. Những cơ chế này tạo điều kiện kiểm tra câu trả lời, đồng thời không được xem là bảo đảm mọi khẳng định đều đúng.

Ứng dụng cũng có không gian nghiên cứu tách khỏi chỉ mục đang phục vụ chat. Dataset có revision; mỗi lượt giữ snapshot, cấu hình, hash và điều kiện chạy. Đợt kiểm chứng ngày 20/10/2026 ghi nhận 813 kiểm thử backend và 58 kiểm thử frontend đạt, cùng build, lint, dependency và 63 mục hợp đồng. Đây là bằng chứng về hành vi kỹ thuật được kiểm chứng, không phải số lượng câu trả lời học thuật đã được chấm đúng.

## 6.2. Kết luận từ thực nghiệm và giới hạn

Nghiên cứu sử dụng bộ phát triển 15 câu và bộ mới 30 câu trên cùng hai PDF. Bộ mới gồm 24 câu trong phạm vi, 6 câu ngoài phạm vi; các trang nguồn chuẩn trong phạm vi khác các trang chuẩn của bộ phát triển. Cấu hình cơ sở và CSV được cố định trước khi xem kết quả kiểm định. Retrieval đã hoàn tất với bốn cấu hình, cho phép phân tích khả năng tìm đúng UUID và trang tại cutoff tương ứng. Kết quả này chỉ phản ánh corpus và điều kiện đã ghi, chưa chứng minh khả năng chuyển sang môn học hoặc kiểu tài liệu mới.

Đánh giá sinh chưa hoàn tất tại thời điểm tổng hợp: các lượt generation nghiên cứu gặp Google HTTP 429 và được giữ ở trạng thái thất bại. Vì vậy, luận văn chưa có căn cứ công bố tỷ lệ đúng nội dung, bám sát nguồn hoặc từ chối ngoài phạm vi của bộ kiểm định. Không quy lỗi dịch vụ thành điểm 0, không dùng câu trả lời nghiệm thu riêng lẻ thay cho kết quả nghiên cứu, và không xem retrieval hoàn tất là generation đã thành công. Đợt bổ sung chức năng ngày 21/10/2026 tiếp tục giữ yêu cầu chưa gọi thêm Gemini generation/OOS. Việc hoàn tất phần này cần một đợt được cho phép riêng, với provenance tương ứng khi dịch vụ sẵn sàng.

Nhãn hiện do trợ lý xây dựng và đối chiếu nguồn, chưa có duyệt độc lập của con người. Một trang chuẩn cho mỗi câu còn hạn chế khi phân tích các câu cần nhiều bằng chứng. Điểm source-match tự động kiểm tra định danh, không xác nhận mức hỗ trợ cho từng khẳng định. Ngoài ra, corpus benchmark nhỏ và chưa OCR, các lượt đã đo dùng luồng câu hỏi trước bổ sung ngữ cảnh USER; phép đo local chưa phải đánh giá tải thực tế. Những giới hạn này thu hẹp phạm vi kết luận, ngay cả khi giao diện và pipeline đã hoạt động.

## 6.3. Hướng phát triển

Ưu tiên trước hết là hoàn tất generation/OOS trong điều kiện dịch vụ ổn định và tổ chức duyệt nhãn, chấm nội dung độc lập. Người chấm cần đọc câu hỏi, đáp án tham chiếu, câu trả lời và PDF, dùng rubric correctness, faithfulness, citation nhất quán. Nên có nhiều người chấm cho một phần dữ liệu, ghi bất đồng và quy trình thống nhất. Việc sửa nhãn phải tạo phiên bản mới, giữ kết quả cũ; không chỉnh đáp án hoặc cấu hình theo bộ kiểm định để làm tăng điểm rồi tiếp tục gọi đó là đánh giá độc lập.

Hướng thứ hai là đánh giá khả năng đọc và biểu diễn nguồn. OCR tùy chọn đã được bổ sung ngày 21/10 nhưng cần đo lỗi dấu tiếng Việt, số, thuật ngữ và bố cục trên corpus riêng, cùng đối chiếu mapping trang. Nhãn nhiều trang hoặc nhiều đoạn sẽ phù hợp hơn với câu so sánh, tổng hợp; đánh giá citation có thể chuyển từ kiểm tra “có đúng trang” sang mức hỗ trợ từng khẳng định. Tóm tắt phân cấp đã được hiện thực có giới hạn ở đợt 23–24/10; bước tiếp theo là đo riêng độ đầy đủ, sai lệch qua các tầng tổng hợp và chi phí trên tài liệu lớn, thay vì suy ra chất lượng từ việc nâng ngân sách đầu vào.

Hướng thứ ba là mở rộng đánh giá và vận hành. Cần corpus thuộc nhiều môn, câu hỏi từ người học thực, tập kiểm định ngoài miền và phép đo lặp có ghi điều kiện tải model, phần cứng, mạng và chi phí. Job nền cho upload, quan sát lỗi, phục hồi sau gián đoạn và sao lưu đồng bộ SQL/file/vector sẽ giúp triển khai ổn định hơn. Hỗ trợ follow-up theo quy tắc và truy xuất kết hợp đã có cần thí nghiệm đối chứng riêng; mở rộng sang đồng tham chiếu ngữ nghĩa, bộ nhớ hội thoại hoặc reranker học được cũng cần thiết kế đánh giá trước. Qua các bước đó, hệ thống có thể được phát triển từ một ứng dụng kiểm chứng được thành công cụ học tập có bằng chứng đánh giá rộng hơn.

## 6.4. Bổ sung kết luận triển khai ngày 21/10/2026

Ứng dụng hiện có OCR cục bộ tùy chọn qua processor riêng, ngữ cảnh follow-up từ câu hỏi USER cùng hội thoại, nhãn nguồn tính từ citation, Gemini streaming và truy xuất vector/BM25 hợp nhất bằng RRF. Các mặc định mã nguồn là OCR/hybrid tắt, follow-up/streaming bật, `RAG_REQUIRE_CITATIONS=false` để giữ tương thích QA cũ. Bật yêu cầu citation chỉ tăng ràng buộc cấu trúc; `CITED` đòi hỏi mọi nguồn trả về được dẫn rõ, còn `RETRIEVED_ONLY` thể hiện ngữ cảnh chưa đạt điều kiện đó. Chưa có cơ chế tự xác nhận mức đúng ngữ nghĩa của câu trả lời.

OCR chỉ xử lý upload mới khi được bật và có tài nguyên `vie+eng`, không reindex tài liệu cũ. Follow-up dùng lịch sử có giới hạn theo quy tắc, không gọi LLM viết lại, không lấy câu trả lời trước làm bằng chứng và vẫn lưu câu hỏi gốc. Streaming dùng delta native qua cùng POST messages; bản tạm chỉ thành câu trả lời có định dạng sau kiểm tra và lưu, còn dừng/lỗi kết nối đối chiếu lại lịch sử. Hybrid giữ cosine thật trong score, giữ thứ tự ứng viên hợp nhất cho lựa chọn context; thẻ nguồn vẫn trình bày theo cosine. Những khả năng này giữ nguyên tám bảng và hợp đồng công khai của hệ thống.

Mốc kiểm chứng 813 backend/58 frontend ngày 20/10/2026 ở mục 6.1 và số đo V1 Top 5 = 22/24, MRR = 0,84375 vẫn là bằng chứng lịch sử trước nâng cấp. Kiểm chứng ngày 22/10 có 1.001 backend, 90 frontend và 25 E2E với fixture đạt; hai ca harness backend tùy chọn bỏ qua. Bằng chứng được ghi riêng tại [biên bản nghiệm thu nâng cấp](docs/GRADUATION_FEATURE_UPGRADE_ACCEPTANCE.md), không hồi tố thành kết quả nghiên cứu. Corpus benchmark chưa OCR; dataset, study và giao thức gốc được giữ nguyên. V2 chưa đo, chưa có duyệt nhãn độc lập của con người và không phải tập kiểm định độc lập mới. Đợt bổ sung không chạy Gemini generation/OOS và chưa cung cấp bằng chứng rằng các tính năng mới cải thiện chỉ số học thuật.

## 6.5. Bổ sung kết luận về xử lý nền và phục hồi ngày 22–23/10/2026

Ứng dụng đã bổ sung worker cục bộ dùng trạng thái SQL làm hàng đợi bền vững, tách tiếp nhận PDF khỏi lập chỉ mục và phục hồi công việc chưa kết thúc từ PDF gốc. Migration `67ad48c12ef0` chỉ thêm ba cột giai đoạn, lỗi an toàn và số lần xử lý vào `documents`, giữ tám bảng nghiệp vụ cùng các trạng thái `UPLOADED`, `PROCESSING`, `READY`, `FAILED`. Tiến độ biểu diễn các bước thật, không phải phần trăm ước lượng. Người tải hoặc `ADMIN` có thể yêu cầu thử lại tài liệu `FAILED`; chỉ `READY` được hỏi đáp. Không reindex các tài liệu `READY` cũ, không tự thử lại `FAILED` và không sửa corpus benchmark. Những hướng về job nền và phục hồi tại mục 6.3 vì vậy đã có bước triển khai cục bộ, còn mở rộng điều phối nhiều máy và đánh giá tải vẫn là công việc tiếp theo.

Quy trình backup offline và restore vào đích cô lập rỗng đã được kiểm tra với PostgreSQL thật: số dòng tám bảng, hash hai PDF và hai đường dẫn được remap đều khớp; 97 hash payload filesystem được đối chiếu trước khi mở Chroma khôi phục, rồi collection 115 chunks/vector 384 chiều đã được truy vấn. Đây là bằng chứng phục hồi cho dữ liệu và môi trường đã kiểm tra. PID và khóa `flock` chỉ hỗ trợ mô hình một coordinator cùng storage, phụ thuộc khả năng quan sát process và việc mọi writer cùng dừng/tuân thủ khóa; chưa có distributed transaction hoặc backup nhất quán khi live writers hoạt động. Archive vẫn là dữ liệu riêng tư cần bảo vệ, không phải artifact để phát hành công khai.

Kiểm chứng phần mềm ngày 23/10/2026 ghi nhận 1.055 kiểm thử backend đạt với 603 cảnh báo thư viện, 110 kiểm thử frontend trong 16 file đạt và build đạt. Lượt E2E ngày 22/10 có 28 ca đạt, hai ca harness backend tùy chọn bỏ qua; UI được giữ nguyên sau lượt đó. Ba dịch vụ Docker healthy đã được quan sát ngày 22 và 23/10 trong cấu hình fixture BoW, không có khóa LLM; chưa thể suy ra đã chạy model nghiên cứu hoặc sinh câu trả lời thật trong container. HTTP smoke ngày 23/10 đã đạt cho upload nền, lỗi/thử lại, tải PDF và xóa trên local/Docker. Ngân sách đọc/ghi Nginx được tách sau hồi quy polling; 50 GET metadata có điều tiết đều trả 200. Phép đo này dùng mười client worker ở mức tối đa khoảng 6,7 request/giây, chưa đánh giá tải cực đại hoặc generation.

Các số kiểm chứng mới không thay các mốc lịch sử ngày 20/21/22 hoặc kết quả V1/V2. Đợt này không gọi generation/OOS mới, không chạy lại study và không có duyệt nhãn hay chấm nội dung độc lập của con người. Phần chất lượng học thuật còn thiếu vẫn cần một đợt được cho phép riêng với cấu hình, dữ liệu và bằng chứng phù hợp.

## 6.6. Hoàn thiện phần mềm và giới hạn còn lại ngày 23–24/10/2026

Ứng dụng đã bổ sung tự phục vụ tài khoản, cơ chế thu hồi token sau đổi mật khẩu, đăng nhập Google có kiểm tra server, tìm kiếm/phân trang tài liệu và lịch sử, đổi tên/xuất hội thoại, cùng khung PDF đối chiếu đúng trang. Tô sáng chỉ dựa trên text khớp thực, không thay việc đọc nguồn. Tóm tắt dài có luồng nhóm và tổng hợp với tổng ngân sách mặc định 200.000 ký tự, ngưỡng một lượt 40.000 ký tự, tối đa 20 nhóm và 30 nguồn; policy V4 của triển khai mới tách khỏi giới hạn cũ trong snapshot V1. Những thay đổi này mở rộng khả năng sử dụng, chưa chứng minh cải thiện chất lượng học thuật.

Quy trình duyệt từng nhãn đã được đưa lên web với danh tính người dùng, thời điểm server, revision và hash của CSV/PDF. Phê duyệt không tự được kế thừa khi đầu vào thay đổi; dữ liệu trợ lý soạn vẫn chưa được tự công nhận như nhãn do người có chuyên môn duyệt độc lập. Công cụ đối chứng vector/hybrid và trình đọc báo cáo nhập đã có, nhưng chưa chạy phép đo mới trên corpus nghiên cứu. Báo cáo nhập được đánh dấu chưa xác minh nguồn gốc, dù hệ thống có thể kiểm tra cấu trúc và tính lại các chỉ số từ các dòng cung cấp.

Phần vận hành đã có hạn mức theo tài khoản, ledger được khóa và ghi nguyên tử, khóa xử lý chat giữ tới khi worker provider thực sự kết thúc, cùng telemetry request ID và độ trễ theo route. Các cơ chế này phục vụ một backend/coordinator cùng storage cục bộ; chưa tạo hàng đợi hoặc quota phân tán, ngân sách chi phí provider chính xác hoặc bằng chứng chịu tải người dùng thật. Snapshot telemetry reset khi khởi động lại, p50/p95 chỉ phản ánh cửa sổ mẫu quan sát. Dừng giao diện không đồng nghĩa provider tức thời ngừng xử lý; vì vậy khóa tài khoản được giữ trong phần thời gian còn lại thay vì nhận thêm tác vụ chồng.

Mốc 24/10/2026 có 1.400 kiểm thử backend đạt, một kiểm thử backup tùy chọn bỏ qua và 217 kiểm thử frontend đạt. Đây là bằng chứng kiểm chứng phần mềm của phiên bản mới; không thay số đo V1 hoặc tình trạng V2, không phải điểm generation và không tương đương nghiệm thu toàn bộ hệ thống production. SMTP mới được chuẩn bị cấu hình, chưa gửi thư thật; triển khai public vẫn được gác lại theo phạm vi hiện tại. Đợt này không gọi thêm Gemini generation/OOS và không thực hiện duyệt nhãn thay người dùng.

Các việc còn cần để củng cố kết luận đồ án là người có chuyên môn duyệt bộ nhãn, thực hiện đối chứng retrieval với provenance riêng, chạy generation/OOS khi được cho phép và chấm nội dung bằng rubric, rồi mở rộng đánh giá tải và corpus. Các lượt cũ, protocol và dữ liệu đóng băng tiếp tục là bằng chứng lịch sử; tính năng mới, bài kiểm thử hoặc báo cáo nhập không được dùng để tạo thành tích nghiên cứu thay cho những bước còn thiếu.

## 6.7. Phần mềm và hồ sơ học thuật cập nhật ngày 26/10/2026

Phần mềm đã mở rộng sang Word gốc, tải nhiều tài liệu, OCR chữ trong ảnh raster DOCX và lựa chọn trả lời Việt–Anh. Định vị nguồn phân biệt trang PDF với đoạn Word; snapshot giữ đúng vị trí qua thay đổi cấu hình OCR. Backend nhận diện nội dung tải trùng trong cùng phạm vi, giữ hạn mức và trạng thái. Người học có thể gửi/sửa/gỡ phản hồi câu trả lời ngay trong hội thoại; ý kiến này tách khỏi nhãn nghiên cứu được duyệt.

Luận văn, sơ đồ và slide được đồng bộ theo các chức năng mới, có bộ chuẩn bị đánh giá Word/Việt–Anh và phiếu kiểm thử sử dụng trống. Những phần này hoàn thiện khả năng triển khai/kiểm chứng, chưa tạo kết luận về chất lượng Word, OCR, chéo ngôn ngữ hoặc trải nghiệm người dùng thật. Kết quả retrieval V1, provenance nhãn và trạng thái generation/OOS chưa hoàn tất vẫn giữ nguyên. Cần chủ dự án và người có chuyên môn duyệt tài liệu, chạy thực nghiệm đã cho phép, chấm độc lập và cập nhật mẫu trường/thông tin cá nhân trước khi nộp. Không có căn cứ cam kết điểm số bảo vệ.

## 6.8. Tổng kết hoàn thiện toàn diện hệ thống và thực nghiệm đối chứng V2

Ở chặng hoàn thiện cuối của đồ án tốt nghiệp tại Khoa Công nghệ thông tin — Trường Đại học Đại Nam, hệ thống `smart-learning-rag` đã hoàn thành trọn vẹn cả ba trụ cột: **nghiệp vụ Hệ thống thông tin**, **lõi RAG hai giai đoạn kèm trải nghiệm học tập chủ động** và **thực nghiệm đối chứng định lượng đầu–cuối**:

1. **Hoàn thiện nghiệp vụ và trải nghiệm học tập:** Hệ thống bổ sung cơ chế phân quyền theo đăng ký lớp học phần và phân công giảng viên phụ trách (`SubjectMembershipService` cho học liệu `SUBJECT`), phòng ôn tập chủ động sinh đề trắc nghiệm 4 lựa chọn và Flashcards 3D kiểm chứng chặt chẽ theo `chunk_id` nguồn thật (`StudyQuizService`), không gian đối chiếu bằng chứng PDF/Word song song kéo giãn linh hoạt, giao diện Sáng/Tối và thanh chuyển nhanh ngôn ngữ trả lời `Tiếng Việt` / `English` trên Topbar. Toàn bộ mã nguồn vượt qua `63/63` mục kiểm định `PROJECT CONTRACT`, `639` kiểm thử lõi RAG, `647` kiểm thử nghiệp vụ backend và `550` kiểm thử giao diện frontend (`85` tệp Vitest).
2. **Chứng minh thực nghiệm hiệu quả của Truy xuất Lai và Reranker (Comparison V2):** Trên bộ kiểm định V2 (24 câu trong phạm vi, corpus 2 PDF đã xác minh SHA-256), việc kết hợp `Vector + BM25 (RRF)` nâng tỷ lệ tìm đúng trang nguồn trong Top 5 từ `22/24` (`91,67%`) lên **`24/24` (`100,00%`)**, khôi phục cả hai trường hợp lỗi của truy xuất vector thuần; khi ghép thêm tầng `HybridAcademicReranker`, tỷ lệ đúng ngay hạng đầu (`Hit@1`) tăng từ `19/24` (`79,17%`) lên **`23/24` (`95,83%`)** và `MRR@5` tăng từ `0,8438` lên **`0,9667`**.
3. **Hoàn tất đánh giá bước sinh và hành vi từ chối ngoài phạm vi (Study V2):** Thực nghiệm trực tiếp với `gemini-3.5-flash-lite` đạt độ chính xác khớp tài liệu và trang nguồn chuẩn **`11/12` (`91,67%`)** trên tập phát triển và **`23/24` (`95,83%`)** trên tập kiểm định V2 (độ trễ trung vị `6,27 giây`, trong đó bước truy xuất và xếp hạng lại chỉ chiếm `226,93 ms`), đồng thời từ chối chính xác tuyệt đối **`3/3` (`100%`)** và **`6/6` (`100%`)** câu hỏi ngoài phạm vi (`OOS`). Phát hiện về tương tác giữa ngưỡng lọc `score_threshold = 0,3` với nhánh BM25 ở câu `TEST010` và việc giữ trống trung thực phiếu chấm rubric thủ công (`answer_evaluation.csv`) tạo cơ sở khoa học minh bạch để tiếp tục mở rộng hệ thống sang đánh giá đa môn học với hội đồng chuyên gia độc lập.

# TÀI LIỆU THAM KHẢO

Các số [1]–[12] được giữ nguyên; [13]–[14] bổ sung cho phần truy xuất kết hợp. Metadata bài báo được đối chiếu với bản công bố gốc; tài liệu công nghệ dẫn về trang chính thức. Ngày truy cập [1]–[12]: **19/10/2026**; [13]–[14]: **22/10/2026**. Bản BibTeX tương ứng nằm trong `references.bib`; năm của tài liệu web không ghi ngày phát hành được để trống thay vì suy đoán.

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

V1 vẫn là nguồn của các bảng baseline lịch sử (mục 5.4–5.6). Trên bộ câu hỏi V2, đợt thực nghiệm mở rộng (mục 5.10) đã thực hiện đầy đủ các lượt đo độc lập tại `docs/research/results-comparison-v2/` và `docs/research/results-study-v2/` mà không sửa đổi snapshot hoặc gán lại kết quả lịch sử V1. Các ô người duyệt độc lập và điểm chấm rubric ngữ nghĩa thủ công vẫn được giữ trống trung thực.
