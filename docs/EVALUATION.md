# Đánh giá hệ thống cho luận văn

Phương pháp hiện tại dùng [RESEARCH_GUIDE](RESEARCH_GUIDE.md), kết quả thực tại
[RESEARCH_RESULTS](RESEARCH_RESULTS.md) và [giao thức đã khóa](research/study_protocol.json).
Kiểm thử kỹ thuật và các câu smoke không phải số liệu chất lượng nghiên cứu.

## Dataset và phân tách

CSV giữ đúng tám cột:

```csv
question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes
```

EvaluationQuestion/load_evaluation_dataset kiểm tra UTF-8/BOM, ID duy nhất,
question/reference_answer không trống, loại FACTUAL/DEFINITION/COMPARISON/
SYNTHESIS/OUT_OF_SCOPE. Câu trong phạm vi cần UUID và trang PDF gốc từ 1;
OUT_OF_SCOPE có thể bỏ nguồn/trang. Validator xác minh ID/tên/trang, không tự
chứng nhận đáp án đúng ngữ nghĩa.

Development là pilot 15 câu/2 PDF. Held-out mới có 30 câu: 24 trong phạm vi trên
24 trang gold khác pilot, 6 ngoài phạm vi; sáu câu mỗi loại. Cùng corpus nghĩa là
đánh giá câu hỏi mới trên tài liệu cũ, không phải môn/tài liệu mới. Đóng băng hash
CSV và cấu hình trước truy xuất test; không đổi nhãn/tune sau khi thấy điểm test.
Nhãn được trợ lý đối chiếu nguồn, chưa được người dùng/giảng viên duyệt độc lập.

Bản V2 sau rà soát ở [đây](review/final-assistant-review/README.md) hiệu chỉnh TEST010/TEST027, giữ nguyên file và số liệu V1. Đây là hiệu chỉnh sau thực nghiệm, chưa đo, không phải tập test độc lập mới. Khi chạy V2 cần snapshot/revision/lượt đánh giá riêng, không gán kết quả V1 sang CSV V2.

## Retrieval

Nguồn đúng phải khớp document_id và expected_page_number, không so tên file.
Gọi r là rank đúng đầu tiên: Hit@k=1 khi r<=k, còn lại 0; reciprocal rank=1/r
hoặc 0 khi không thấy. Hit/MRR trung bình trên câu trong phạm vi; OOS không vào
mẫu số. Nhiều chunk cùng trang chỉ dùng rank đúng đầu tiên. MRR có cutoff K;
K=3 thì Hit@5 null/trống vì chưa đo, không đổi thành 0. Latency retrieval tính
embed_query + tìm/filter trên mọi câu, kể cả OOS. Không truyền gold ID vào filter
khi nghiên cứu. Lỗi storage/model làm run thất bại, không biến thành miss.

Bốn cấu hình: exp_001 300/50/K3, exp_002 500/100/K5, exp_003 800/100/K5,
exp_004 1000/100/K5. Đây là so sánh cấu hình phối hợp, không tách tác động riêng
chunk size vì K/overlap cũng thay đổi. Giữ baseline exp_002, cũng đứng đầu trong
pilot đủ Hit@5; việc giữ baseline không phải cải thiện so với baseline. Holdout
không dùng chọn lại cấu hình. Có một gold source/câu, cần nêu giới hạn cho tổng hợp.

## Generation và source-match citation

Generation dùng snapshot retrieval đã chọn, UUID/PDF/CSV bất biến, exp_002 và
threshold 0.3. reference_answer chỉ dùng chấm, không vào prompt. QA lấy thêm ứng
viên rồi chọn context; tóm tắt toàn tài liệu dùng toàn text trong giới hạn. Mỗi câu
có một lời gọi Retriever và tối đa một LLMProvider.generate ở tầng nghiệp vụ;
retry HTTP được ghi trong cấu hình. Citation tự động kiểm tra có đúng document
và document+page, không nguồn tính không đạt. Phép đo này không chứng minh từng
phát biểu được đoạn nguồn hỗ trợ. CommonMark kiểm tra link source:chunk_id;
ảnh/code không được tính citation, nguồn ngoài context bị từ chối.

QA cho phép trả danh sách context làm nguồn dự phòng khi câu trả lời không có link citation rõ ràng. Vì thế các trường document/page_citation_accuracy hiện đo **khớp nguồn trả về**, gồm nguồn dự phòng; không đo riêng việc LLM đã dùng citation hoặc dẫn đủ từng khẳng định. Giữ cách diễn giải này khi công bố số liệu tương lai.

## Chấm nội dung

Template hiện tại answer_evaluation.csv có đúng tám cột:

```csv
question_id,question_type,reference_answer,system_answer,correctness_score,faithfulness_score,citation_score,notes
```

| Tiêu chí | 0 | 1 | 2 |
| --- | --- | --- | --- |
| correctness_score | Sai/không trả lời câu có đáp án | Đúng một phần | Đủ ý theo nguồn chuẩn |
| faithfulness_score | Khẳng định quan trọng không được context hỗ trợ | Phần lớn bám context | Mọi khẳng định cần thiết bám context |
| citation_score | Nguồn sai/thiếu | Hỗ trợ một phần | Đúng nguồn/trang và hỗ trợ đầy đủ |

Người đọc chấm sau khi mở PDF/context/câu trả lời. Null/ô trống là chưa chấm,
không đổi thành 0; trung bình có mẫu số riêng cho từng tiêu chí. Nếu có hai người
chấm, lưu riêng và đối chiếu bất đồng. Nhận xét AI_ASSISTANT_REVIEW phải nằm
trong bảng riêng, không nhập thành điểm con người hoặc sự phê duyệt của trường.

## OOS và thời gian

OOS tự động dùng rule: trim câu trả lời bằng chính xác **Không tìm thấy đủ thông
tin trong tài liệu để trả lời câu hỏi này.** Rejection rate bằng số đạt rule chia
số OOS đã chạy; cách diễn đạt khác không tự được chấm đúng. Đây là rule-based,
không phải chấm ngữ nghĩa độc lập. Timing gồm retrieval, LLM và tổng RAG; không
gọi LLM thì llm_latency_ms=null. P50/P95 nội suy trên quan sát thực. Một lượt local
không chứng minh tải đồng thời/SLA; cache, mạng, retry và thứ tự ảnh hưởng kết quả.

## Bảo toàn bằng chứng

Lưu hash PDF/CSV/config/RAG code, package inventory, provider/model/thinking level,
output budget/threshold và run ID/thời điểm. Môi trường được ghi nhận, không bảo
đảm LLM/embedding tái lập từng bit. Run FAILED không công bố như COMPLETED.
Không trộn policy/provider/model khác nhau, không clear index app hoặc thêm đáp án
chuẩn vào corpus. Chỉ tạo biểu đồ khi có quan sát thật tương ứng. Đọc nhận xét và
giới hạn trong luận văn trước khi dùng số liệu để kết luận.

## Bộ bổ sung Word/Việt–Anh

Phần mềm ngày26/10 có [quy trình chuẩn bị và chạy retrieval riêng](SUPPLEMENTAL_EVALUATION.md). CSV tám cột và `EvaluationQuestion` giữ nguyên; sidecar bắt buộc ràng buộc PAGE/SEGMENT, ngôn ngữ, hash và cấu hình đọc. DRAFT không được chạy, kết quả mới không ghi đè/gộp benchmark PDF cũ. Hiện chỉ có mẫu trống và tooling, không có nhãn Word thật hoặc kết quả mới. Phản hồi 👍/👎 của người dùng không được coi là điểm correctness hay nhãn chuyên gia.
