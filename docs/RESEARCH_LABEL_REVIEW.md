# Duyệt nhãn và nguồn tham chiếu

Trang **ADMIN → Nghiên cứu RAG** có phần **Duyệt nhãn và nguồn tham chiếu**, nằm sau trình biên soạn câu hỏi. Đây là nơi người dùng ghi nhận việc đối chiếu câu hỏi, đáp án chuẩn và PDF nguồn. Chức năng không gọi LLM, không chạy thực nghiệm và không tự công nhận nhãn do trợ lý soạn.

## Cách sử dụng

1. Chọn bộ câu hỏi, lưu các thay đổi và kiểm tra dữ liệu. Các lỗi về tài liệu, trang nguồn, mã câu hỏi hoặc đáp án phải được sửa trước khi duyệt.
2. Chọn từng câu trong danh sách. Đọc câu hỏi và `reference_answer`, rồi bấm **Mở đúng trang nguồn** để đối chiếu trên PDF. Số trang là vị trí trang trong PDF, bắt đầu từ 1.
3. Nếu phù hợp, chủ động đánh dấu xác nhận đã đối chiếu và bấm **Xác nhận câu hỏi**. Ô xác nhận không được đánh dấu sẵn, kể cả khi mở lại câu đã duyệt.
4. Nếu cần sửa, ghi rõ lý do và bấm **Yêu cầu sửa**. Sau đó sửa trong trình biên soạn và lưu; phiên bản mới cần được duyệt lại.
5. Với `OUT_OF_SCOPE`, đọc các PDF đã chọn bằng các nút mở nguồn, giải thích trong ghi chú vì sao tài liệu không đủ thông tin, rồi xác nhận. Nhãn ngoài phạm vi cần có lý do bằng văn bản.

Trạng thái **Đã được người dùng duyệt** chỉ xuất hiện khi mọi câu trong cùng phiên bản hợp lệ đã được xác nhận. Nó ghi nhận thao tác của tài khoản ADMIN đang đăng nhập; hệ thống không xác minh trình độ chuyên môn hoặc tính độc lập của người duyệt. Đồ án vẫn cần người có chuyên môn kiểm tra bộ nhãn nếu muốn sử dụng như dữ liệu chuẩn đã được thẩm định.

## Ràng buộc và lịch sử

- CSV chính thức giữ nguyên tám cột; các quyết định duyệt không được ghi vào `notes` hoặc thêm cột vào CSV.
- Mỗi bản ghi gắn với ID và revision của bộ dữ liệu, SHA256 của đúng bytes CSV được xuất, ID tài liệu, SHA256 PDF và số trang vật lý của từng tài liệu đã chọn.
- Thay câu hỏi, đáp án, trang nguồn hoặc PDF sẽ không kế thừa phê duyệt của phiên bản cũ. Bản ghi cũ vẫn được giữ lại.
- Tài liệu mất, chưa `READY` hoặc không đọc được làm trạng thái hiện tại bị chặn.
- ID, tên người duyệt và thời điểm UTC do backend lấy từ phiên đăng nhập và đồng hồ server. Client không được tự gửi danh tính hoặc ngày duyệt.
- Mỗi lần lưu cần đúng revision của bản ghi duyệt. Nếu người khác đã lưu hoặc dữ liệu nguồn đã đổi, API trả `409`; hãy tải lại trước khi quyết định tiếp.

Bản ghi riêng được lưu tại `RESEARCH_STORAGE_PATH/datasets/<dataset_id>/reviews/`, ngoài tám bảng nghiệp vụ. File hiện hành chứa quyết định từng câu và lịch sử các lần ghi nhận. Quyền file là `0600`; thư mục mới là `0700`. Mở trang xem trạng thái không tạo file và không thay đổi dữ liệu.

## API

Chỉ ADMIN đang hoạt động được dùng:

- `GET /api/v1/research/datasets/{dataset_id}/review`: trạng thái, tiến độ, ràng buộc nguồn và quyết định hiện hành; `Cache-Control: no-store`.
- `PUT /api/v1/research/datasets/{dataset_id}/review`: ghi nhận quyết định cho đúng một câu; cũng trả trạng thái mới.

Ví dụ cấu trúc PUT, dùng các hash và revision nhận được từ GET:

```json
{
  "expected_dataset_revision": 2,
  "dataset_sha256": "<SHA256 CSV từ GET>",
  "source_fingerprint": "<source_fingerprint từ GET>",
  "expected_review_revision": 0,
  "question_id": "Q001",
  "decision": "ACCEPTED",
  "verified_against_sources": true,
  "notes": "Nhận xét thực tế sau khi đối chiếu tài liệu."
}
```

`decision` nhận `ACCEPTED` hoặc `NEEDS_REVISION`. Trường bổ sung như `reviewer_id`, `reviewed_at` hoặc `status` bị từ chối. `NEEDS_REVISION` luôn cần ghi chú; chấp nhận `OUT_OF_SCOPE` cũng cần lý do. Các hash trong ví dụ là ký hiệu minh họa, không phải dữ liệu thực nghiệm.

## Kiểm thử riêng

Từ `backend/`:

```bash
.venv/bin/python -m pytest tests/business/test_research_reviews.py -q
```

Từ `frontend/`:

```bash
npm test -- src/components/research/ResearchReviewPanel.test.tsx
npx playwright test e2e/research-reviews.spec.ts --workers=1
```

Kiểm thử trình duyệt dùng API giả lập và bộ câu hỏi kiểm thử riêng, không phê duyệt nhãn nghiên cứu thật. Chức năng duyệt không thay thế việc đo chất lượng retrieval, đánh giá câu trả lời, kiểm tra trích dẫn hoặc đánh giá khả năng từ chối câu hỏi ngoài phạm vi.
