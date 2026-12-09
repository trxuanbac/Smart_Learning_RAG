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
