# Nâng cấp nghiên cứu và vận hành — 24/10/2026

Đây là bản nâng cấp công cụ và quy trình phần mềm. Không có lượt Gemini/OpenAI, thư SMTP thật, duyệt thay con người, kết quả học thuật mới hoặc triển khai public được thực hiện trong đợt này.

## Sử dụng trên web

**ADMIN → Nghiên cứu RAG → chọn bộ câu hỏi → Duyệt nhãn**: xem câu hỏi, đáp án, PDF/trang; ghi chấp nhận hoặc nội dung cần sửa. Chỉ xác nhận sau khi tự đối chiếu. Server ghi tài khoản và thời điểm, kiểm tra revision và hash CSV/PDF; không sửa tám cột CSV gốc. Trạng thái được người dùng chấp nhận không chứng nhận chuyên môn hoặc tính độc lập của người duyệt. Nguồn thay đổi làm mất hiệu lực trạng thái cũ đối với phiên bản hiện tại. [Hướng dẫn duyệt](RESEARCH_LABEL_REVIEW.md).

**ADMIN → Nghiên cứu RAG → So sánh retrieval**: nhập `retrieval_comparison_bundle.json` được công cụ so sánh xuất. Backend kiểm tra cấu trúc, hash và tính lại bảng số từ các quan sát; bản nhập luôn ghi chưa xác minh độc lập. Không thể tạo một file JSON rồi coi đó là bằng chứng đã chạy thật. Công cụ CLI dùng cùng chỉ mục và dữ liệu để so sánh vector/hybrid, xuất quan sát theo câu, độ trễ và provenance. OUT_OF_SCOPE được tách khỏi Hit/MRR. [Hướng dẫn so sánh](RETRIEVAL_COMPARISON.md).

**Tài khoản → Hạn mức sử dụng**: xem lượt hỏi, lượt tóm tắt, số PDF và dung lượng PDF gốc của chính mình. ADMIN cũng chịu hạn mức khi dùng chat thông thường. Yêu cầu không có quyền không tiêu hao lượt; yêu cầu đã được chấp nhận xử lý vẫn tính khi lỗi, mất kết nối hoặc dừng. Đây là số thao tác, không phải số token hoặc số tiền nhà cung cấp tính phí.

**ADMIN → Vận hành**: xem lượt HTTP hoàn tất/gián đoạn, mã trả về, P50/P95 theo route mẫu và số mẫu. Không lưu câu hỏi, câu trả lời, API key, token, query hoặc ID từ đường dẫn người dùng. Thống kê đặt lại khi tiến trình restart. P50/P95 chỉ dùng tối đa 512 lượt hoàn tất gần nhất mỗi route, không phải benchmark chất lượng hoặc sức chịu tải cực đại.

## Hạn mức cấu hình

Các giá trị mặc định mới bảo vệ backend development/production; test tự tắt nếu không bật rõ. `.env` thật được giữ nguyên. Có thể thêm cấu hình riêng rồi restart:

```dotenv
USAGE_LIMITS_ENABLED=true
USAGE_DAILY_CHAT_LIMIT=100
USAGE_DAILY_SUMMARY_LIMIT=10
USAGE_MAX_DOCUMENTS=50
USAGE_MAX_STORAGE_MB=200
```

Bộ đếm bắt đầu khi tính năng được bật và không hồi tố các hội thoại cũ. Mốc đặt lại lượt hỏi/tóm tắt là 00:00 UTC, tương đương 07:00 giờ Việt Nam. Tóm tắt đồng thời tiêu hao một lượt hỏi và một lượt tóm tắt. Đặt từng giới hạn bằng `0` để không giới hạn riêng mục đó; khi bật bảo vệ, mỗi tài khoản vẫn chỉ có một luồng chat đang hoạt động và một upload đang xử lý. Tóm tắt dài có thể gọi provider nhiều lần; hạn mức thao tác không thay cho ngân sách tiền/token phía nhà cung cấp. Lượt nghiên cứu ADMIN dùng coordinator riêng, không đi qua bộ đếm chat này; chỉ cấp quyền ADMIN cho người vận hành được tin cậy.

PDF `UPLOADED`, `PROCESSING`, `FAILED` và `READY` của người tải đều tính dung lượng/số tài liệu, tránh vượt hạn mức bằng cách tạo nhiều file lỗi. Xóa tài liệu giảm dung lượng sau khi metadata được xóa thành công. Hạn mức không đo dung lượng vector, model hoặc backup. Upload vượt dung lượng bị từ chối và file dở được xóa.

Counter nằm tại `UPLOAD_DIRECTORY/.usage`, riêng theo UUID, khóa file giữa các tiến trình, ghi atomic và quyền 0600. Backup hiện hữu đã bao gồm thư mục này. Trạng thái lỗi hoặc không đọc được khiến dịch vụ từ chối an toàn, không tự đặt về 0. Không chỉnh tay để chữa lỗi; khôi phục từ backup tin cậy và kiểm tra nguyên nhân. Không thêm bảng, cột hoặc migration database. Mô hình được hỗ trợ vẫn là một backend/coordinator với storage dùng chung; không tuyên bố đây là hệ quota phân tán nhiều máy.

Khi dừng streaming, transaction được rollback sớm; nếu luồng provider chưa kết thúc thì slot vẫn giữ cho đến khi luồng đó đóng. API trả 429 kèm `Retry-After` khi hết lượt hoặc đang bận. Việc dừng không bảo đảm nhà cung cấp không tính phí cho phần đã xử lý.

## Khả năng dựng lại và kiểm thử tải

[Quy trình tái lập](REPRODUCIBILITY.md) mô tả lockfile Linux Python3.12 có hash, CPU Torch, CI và công cụ tải GET cục bộ. Pin package không tự pin trọng số/revision model embedding. Không dùng môi trường đã cập nhật để diễn giải lại các lần đo cũ mà thiếu provenance tương ứng.

CI đã được chuẩn bị trong `.github/workflows/ci.yml`; chưa có GitHub remote nên chưa có một lượt CI trên GitHub được thực thi. Các kiểm thử được chạy cục bộ và ghi bằng chứng riêng. Công cụ tải giới hạn localhost, route chỉ đọc, số lượt/tốc độ/concurrency/thời gian; không được dùng để suy ra khả năng phục vụ chat nếu chỉ đo `/health`.

## Phần cần người thật và tài khoản dịch vụ

1. Người có chuyên môn đọc PDF, ghi quyết định nhãn; giao diện không thể chứng minh thay cho việc này.
2. Khi được cho phép một đợt generation/OOS riêng, chạy và chấm đầu ra thực. Bộ V2 đã sửa sau thực nghiệm không trở thành tập kiểm định độc lập mới.
3. SMTP chưa có: giữ trạng thái chưa cấu hình, làm theo [hướng dẫn khôi phục mật khẩu](ACCOUNT_RECOVERY_SETUP.md) khi có dịch vụ; kiểm tra email thật và Google thật bằng tài khoản của chủ dự án.
4. Điền thông tin sinh viên/giảng viên và áp dụng mẫu trường, đọc lại luận văn/slide sau khi dựng. Không có bảo đảm điểm số từ số kiểm thử phần mềm.

Nguồn tham khảo vận hành: [OWASP về giới hạn tài nguyên LLM](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/), [pip về cài đặt có thể tái lập](https://pip.pypa.io/en/stable/topics/repeatable-installs/). Bằng chứng phần mềm hiện tại nằm ở [nghiệm thu](verification/research-operations-2026-10-24/verification.json).
