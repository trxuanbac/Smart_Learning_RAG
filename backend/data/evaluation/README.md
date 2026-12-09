# Evaluation dataset — quy ước gán nhãn

`questions.csv` là file chính thức. Hiện file **chỉ có header, chưa có mẫu nghiên
cứu**. Không có kết quả thí nghiệm hoặc câu trả lời do hệ thống tự sinh trong file.
Các dòng trong unit tests là fixture kỹ thuật, không được đưa vào dataset luận văn.

## Format CSV

UTF-8 hoặc UTF-8 BOM, dấu phân cách là dấu phẩy. Tám cột bắt buộc:

```text
question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes
```

Header chính thức theo thứ tự trên; loader cũng chấp nhận cùng tám tên theo thứ
tự khác. Không có alias hoặc cột dư. Ô có dấu phẩy, dấu nháy hoặc xuống dòng
phải được quote theo chuẩn CSV; nên dùng công cụ xuất CSV để tránh lỗi quoting.

| Cột | Nội dung và validation |
| --- | --- |
| question_id | ID không rỗng, duy nhất toàn file sau khi trim; phân biệt hoa/thường |
| question | Câu hỏi không rỗng/whitespace; giữ nguyên chữ hoa/thường và dấu tiếng Việt |
| reference_answer | Nhãn trả lời chuẩn do người gán nhãn soạn/duyệt; text không rỗng, có thể nhiều dòng |
| expected_document_id | ID đúng với tài liệu đã index; bắt buộc cho câu trong phạm vi |
| expected_document_name | Tên file nguồn có phần mở rộng; bắt buộc cho câu trong phạm vi |
| expected_page_number | Số trang gốc trong PDF, bắt đầu từ 1; được để trống với OUT_OF_SCOPE |
| question_type | Một trong đúng năm giá trị ở bảng dưới |
| notes | Ghi chú gán nhãn; được để trống nhưng cột luôn phải có |

Ô nguồn/số trang trống được đọc thành None. Với OUT_OF_SCOPE, có thể để trống cả
ba trường nguồn; nếu ghi số trang thì phải >= 1. Với các loại còn lại, cả ba
trường nguồn đều phải được điền. Dùng ô trống cho null, không dùng chuỗi `null`,
`None` hoặc `NaN` cho số trang. question_id/source được trim; nội dung question,
reference_answer và notes được giữ nguyên. Không tự lowercase hoặc bỏ dấu.

## Phân loại câu hỏi

| question_type | Mục đích gán nhãn |
| --- | --- |
| FACTUAL | Hỏi một thông tin cụ thể có thể đối chiếu trong nguồn |
| DEFINITION | Hỏi định nghĩa hoặc ý nghĩa khái niệm trong nguồn |
| COMPARISON | So sánh đối tượng/khái niệm theo tiêu chí nêu trong tài liệu |
| SYNTHESIS | Tổng hợp thông tin từ nhiều đoạn hoặc phần của tài liệu |
| OUT_OF_SCOPE | Câu hỏi không có đủ căn cứ trả lời trong bộ tài liệu đánh giá |

Các giá trị phải đúng chính tả và chữ hoa như trên. Bộ dữ liệu hiện biểu diễn một
nguồn/trang kỳ vọng chính cho mỗi câu. Nếu cần nhiều nguồn cho COMPARISON hoặc
SYNTHESIS, chọn nguồn chính ở các cột expected và ghi nguồn bổ sung trong notes;
không tự thêm cột hoặc thay page number bằng danh sách.

## Quy trình biên soạn

1. Chốt bộ tài liệu và document_id dùng để index. Ghi phiên bản tài liệu trong notes
   hoặc hồ sơ biên soạn để giữ nguồn đối chiếu ổn định.
2. Viết câu hỏi dựa trên tài liệu thật, tự soạn reference_answer và kiểm tra nguồn.
   Số trang là số gốc PDF, không phải thứ tự của những trang có text sau khi lọc.
3. Với OUT_OF_SCOPE, kiểm tra phạm vi toàn bộ corpus, viết reference_answer chuẩn
   về việc không đủ thông tin và ghi lý do/phạm vi đã kiểm tra trong notes.
4. Người biên soạn/người duyệt xác nhận đáp án và nguồn trước khi dùng thí nghiệm.
   Không dùng đáp án của hệ thống đang đánh giá làm nhãn chuẩn chưa được duyệt.
5. Chạy validation trước khi sử dụng; lưu phiên bản dataset dùng cho mỗi thí nghiệm.

Validator chỉ kiểm tra cấu trúc/kiểu dữ liệu/ID unique, không xác minh đáp án đúng
hay nguồn thực sự chứa chứng cứ. Validator không chạy retrieval, generation hoặc metrics.
Không diễn giải số lượng câu hỏi trong output validation thành kết quả nghiên cứu.

Chạy từ backend:

```bash
python scripts/validate_evaluation_dataset.py
python scripts/validate_evaluation_dataset.py --require-non-empty
```

File chỉ có header hợp lệ về cấu trúc và load thành []; CLI ghi rõ empty template.
`--require-non-empty` trả exit code 1 cho template để chặn bước chuẩn bị thí nghiệm
khi chưa có câu gán nhãn. CSV sai, ID trùng hoặc dữ liệu sai cũng trả exit code 1;
lỗi ghi rõ record và dòng vật lý kết thúc record, kể cả ô có text nhiều dòng.

## Chạy retrieval evaluation

Sau khi biên soạn/duyệt câu hỏi và index đúng corpus, chạy từ backend:

```bash
python scripts/evaluate_retrieval.py \
  --dataset data/evaluation/questions.csv \
  --top-k 5
```

File được tạo từ measurement thực tại results/retrieval_results.csv và
results/retrieval_summary.json. Hiện dataset chưa có câu hỏi, nên command báo
dataset empty và không xuất số liệu. Không điền fixture test vào file chính thức
để tạo báo cáo nghiên cứu.

Nguồn đúng được so bằng expected_document_id + expected_page_number, không dùng
tên file. Hit@1/3/5 và MRR chỉ chấm câu trong phạm vi; OUT_OF_SCOPE có ô metrics
trống, được đếm riêng. Latency đo mọi lời gọi retrieval, gồm lazy-load model nếu
xảy ra trong lời gọi đó, không có warmup tự động. MRR giới hạn theo top_k; yêu
cầu top_k >= 5 để đo Hit@5. Nguồn trả về được ghi đầy đủ vào retrieved_sources
để audit. Lỗi retrieval dừng run, không tạo miss giả hoặc báo cáo từng phần.
Chi tiết công thức và điều kiện đo trong backend/README.md.
