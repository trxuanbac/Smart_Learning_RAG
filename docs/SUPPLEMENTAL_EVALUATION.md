# Đánh giá bổ sung Word và Việt–Anh

Đây là một nghiên cứu **mới, tách khỏi kết quả hai PDF đã công bố**. Công cụ không tạo câu hỏi, đáp án, phê duyệt hoặc điểm số thay người đánh giá. Mẫu trống tại [questions-template.csv](review/word-bilingual/questions-template.csv).

Giữ đúng tám cột CSV và model `EvaluationQuestion`. Trong bộ bổ sung, trường `expected_page_number` là số thứ tự vị trí được khai báo trong sidecar: `PAGE` cho trang vật lý PDF, `SEGMENT` cho đoạn Word. Không dùng bộ Word này trực tiếp với công cụ PDF-only cũ hoặc gộp điểm với benchmark V1.

## Chuẩn bị

Chạy trong `backend`:

```bash
python scripts/supplemental_evaluation.py init \
  --directory data/evaluation/supplemental
```

Điền câu hỏi thật, `reference_answer` đã đối chiếu và document ID đúng với chỉ mục. Xem Word bằng **Xem nguồn** để xác định Đoạn, không lấy số trang từ Word. Chọn trước các nhóm EN→EN, EN→VI, VI→EN và VI→VI; dùng các câu tương đương về nội dung để kiểm tra chéo ngôn ngữ. Thêm câu ngoài phạm vi nhưng để trống nguồn. Chốt nhóm phát triển/kiểm định trước khi tối ưu cấu hình; không gọi một bản dịch của câu đã dùng để tinh chỉnh là kiểm định độc lập mới.

Tạo sidecar từ tài liệu gốc đã có. Các giá trị trong dấu `<...>` dưới đây là thông tin thật cần lấy từ thư viện, không phải ID mẫu để đưa vào nghiên cứu:

```bash
python scripts/supplemental_evaluation.py prepare \
  --dataset data/evaluation/supplemental/questions.csv \
  --protocol data/evaluation/supplemental/protocol.json \
  --corpus-directory data/uploads \
  --source '<document-id>=<ten-tep-luu-tren-disk.docx>' \
  --study-id word-bilingual-v1 \
  --question-language en --answer-language vi
```

Lặp `--source` cho **toàn bộ corpus của lượt đánh giá**, gồm cả tài liệu gây nhiễu; không chỉ khai báo riêng tài liệu đúng của từng câu. `--corpus-directory` phải là thư mục lưu thật trong cấu hình. Tên lưu nội bộ có thể là UUID; `document_name` vẫn lấy tên gốc trong CSV. Công cụ không đổi ID hoặc chép dữ liệu vào chỉ mục.

Sidecar ghi SHA256 của CSV/tệp gốc, loại vị trí, OCR bật/tắt/ngôn ngữ và ngôn ngữ từng câu. Hai tham số ngôn ngữ trên áp dụng ban đầu cho mọi câu; sửa từng mục `questions` trong JSON nếu bộ có nhiều nhóm. Trạng thái ban đầu luôn là `DRAFT`. Sau khi người đánh giá đã đối chiếu thực tế, ghi hồ sơ duyệt riêng rồi đổi `label_status` thành `REVIEWED`. Cờ này chỉ thể hiện lời xác nhận của người chỉnh; không chứng nhận chuyên môn hay tính độc lập.

## Kiểm tra và đo

```bash
python scripts/supplemental_evaluation.py validate \
  --dataset data/evaluation/supplemental/questions.csv \
  --protocol data/evaluation/supplemental/protocol.json \
  --corpus-directory data/uploads

python scripts/supplemental_evaluation.py run \
  --dataset data/evaluation/supplemental/questions.csv \
  --protocol data/evaluation/supplemental/protocol.json \
  --corpus-directory data/uploads \
  --output-directory data/evaluation/supplemental/runs/run-001 \
  --top-k 5
```

Validation kiểm tra hash, ID, tên/định dạng, ngôn ngữ và vị trí thật. Word được đọc bằng cùng loader/cấu hình OCR. Đổi tài liệu, CSV hoặc cấu hình OCR cần một phiên bản protocol mới; không kế thừa nhãn duyệt cũ. Hash tệp không tự chứng minh chỉ mục đang dùng là bản mới nhất: trước khi đo, người chạy phải đối chiếu ID, trạng thái `READY`, cấu hình lập chỉ mục và nguồn gốc chỉ mục. Không dùng `reference_answer` làm context.

`run` chỉ chạy retrieval, không gọi LLM và không dịch câu hỏi. Truy xuất giới hạn theo cùng danh sách toàn corpus cho mọi câu; không lọc riêng bằng nguồn chuẩn. Model embedding phải đã có cục bộ nếu muốn chạy offline. Lượt chạy từ chối `DRAFT`, thư mục kết quả đã tồn tại và lỗi truy xuất; không thay lỗi bằng điểm 0. Kết quả gồm `retrieval_results.csv`, `retrieval_summary.json`, `supplemental_protocol_snapshot.json`. OOS không tính Hit/MRR, vẫn tính latency. `answer_language` chỉ được ghi cho bước sinh sau này; không ảnh hưởng retrieval và chưa đo chất lượng dịch/trả lời.

Đánh giá correctness, faithfulness, ngôn ngữ trả lời và từ chối OOS cần đầu ra LLM thật, rubric và người chấm. Hiện lượt gọi Gemini mới vẫn được hoãn theo lựa chọn của chủ dự án. Bộ Word/Việt–Anh hiện chưa có nhãn thật hoặc số đo mới.
