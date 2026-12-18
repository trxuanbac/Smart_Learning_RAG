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
