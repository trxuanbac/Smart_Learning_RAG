# Duyệt bộ câu hỏi và nguồn

[PDF phiếu duyệt](holdout-v2/question_review.pdf) và [bản HTML](holdout-v2/question_review.html) chứa 30 câu hỏi, đáp án tham chiếu, UUID/trang nguồn và trích xuất để đối chiếu. Câu dài có thể tiếp sang trang sau. [CSV ghi nhận](holdout-v2/question_review.csv) mở bằng Excel; đây là bảng duyệt riêng, không thay schema tám cột của bộ câu hỏi chính thức.

Bản hiện hành là V2 sau [rà soát cuối](final-assistant-review/README.md): giữ 28, hiệu chỉnh TEST010/TEST027. Xem [đính chính](final-assistant-review/ERRATA.md). V1 vẫn giữ ở holdout-v1; số liệu cũ thuộc V1.

Phiếu có nguồn gốc từ hồ sơ trợ lý đối chiếu. **Chưa có người duyệt độc lập được ghi nhận.** Các cột review_status, reviewer_name, reviewed_at, review_notes đều trống; không có chữ ký hoặc điểm chatbot tự sinh.

Trước khi điền, lưu bản riêng như `question_review_completed.csv`; giữ phiếu gốc và manifest ban đầu. Bản đã điền cần người duyệt thật, ngày và biên bản/hash riêng; không dùng manifest phiếu trống để chứng nhận bản đã sửa.

Người duyệt thực hiện:

1. Mở đúng PDF, đối chiếu UUID và hash đã ghi, đến trang PDF gốc bắt đầu từ 1.
2. Kiểm tra câu hỏi rõ nghĩa, đáp án đủ ý, bằng chứng trên trang hỗ trợ đáp án, và có đáp án/trang tương đương khác không. Với OOS cần đọc cả hai tài liệu, không chỉ tìm từ khóa.
3. Tự điền quyết định chấp nhận/cần sửa/loại, tên, ngày và lý do; ghi các bất đồng nếu có nhiều người duyệt. Có thể ghi source agreement, answer sufficiency, cách hiểu khác và kết luận OOS trong review_notes.
4. Nếu sửa nhãn, tạo dataset revision mới. Giữ nguyên CSV đã đóng băng và kết quả cũ; không thay nhãn rồi tiếp tục dùng số liệu cũ như chưa sửa.
5. Chấm correctness/faithfulness/citation của câu trả lời là một công việc khác, chỉ làm khi có câu trả lời thực và rubric. Phiếu này không hoàn tất đánh giá generation/OOS.

Công cụ không đọc lại PDF: hash PDF được lấy từ hồ sơ nguồn và so với giao thức khi tạo bằng CLI mặc định. Cần mở đúng tệp thật khi duyệt. [Manifest phiếu](holdout-v2/review_manifest.json) giữ hash CSV/HTML và nguồn; [manifest PDF](holdout-v2/pdf_manifest.json) giữ hash bản in.

Tạo bản mới từ gốc repository, luôn dùng thư mục mới/rỗng để không ghi đè việc người duyệt đã làm:

```bash
backend/.venv/bin/python backend/scripts/build_question_review.py \
  --dataset backend/data/research/evaluation/questions_holdout_v2.csv \
  --source-review backend/data/research/evaluation/holdout_source_review_v2.json \
  --output-directory docs/review/holdout-v2-new
node frontend/scripts/render_graduation_pdf.mjs \
  --project-root . \
  --html docs/review/holdout-v2-new/question_review.html \
  --output docs/review/holdout-v2-new/question_review.pdf
```

Lệnh đầu kiểm tra hash CSV, ID/câu hỏi/đáp án/trang và corpus; lệnh sau in cục bộ với mạng bị chặn. Không có lời gọi LLM. Mỗi lần tạo PDF mới cần lưu hash vào biên bản của lần dựng; không dùng manifest PDF của bản cũ.
