# Sửa lỗi câu trả lời thiếu trích dẫn — 23/10/2026

Ảnh người dùng cho thấy `Language provider omitted required source citations` khi hỏi trong hội thoại môn học. Cấu hình local bật yêu cầu nguồn, nhưng mô hình tạo câu trả lời không có liên kết CommonMark tới chunk nguồn. Backend từ chối đúng, còn SSE chuyển nguyên thông báo kỹ thuật lên web.

## Hành vi sau sửa

- QA và tóm tắt có thể tạo lại tối đa một lần khi thiếu toàn bộ trích dẫn bắt buộc. Giữ cùng câu hỏi/context/model, tăng nhắc cú pháp bằng ví dụ ID thật. Lượt tạo lại không nhận nội dung câu trả lời sai trước đó.
- Mỗi kết quả vẫn qua bộ kiểm tra nguồn có thật trong context. Không tự thêm trích dẫn, không lấy thứ tự truy xuất làm nguồn, không tắt `RAG_REQUIRE_CITATIONS`.
- Không tạo lại vì nguồn bịa/ngoài context, đích nguồn sai, vượt giới hạn nguồn hoặc lỗi provider. Không thêm vòng lặp vô hạn. Đây là tối đa hai lần sinh; cơ chế retry lỗi mạng của SDK vẫn theo cấu hình hiện có.
- Câu từ chối chuẩn của QA không bị ép có nguồn. Tóm tắt vẫn phải có trích dẫn cho từng tài liệu; bản tóm tắt chỉ trích dẫn một phần tài liệu vẫn bị từ chối.
- Trong streaming, chỉ lần sinh đầu phát bản nháp. Lần sửa được giữ kín đến khi kiểm chứng, rồi thay bằng kết quả cuối; hai lần không bị ghép thành một câu trả lời. Hủy ngăn lần gọi tiếp theo và đóng stream.
- Chỉ commit một cặp USER/ASSISTANT và nguồn sau khi câu trả lời hợp lệ. Thất bại cả hai lần không lưu trao đổi dở dang. Frontend xóa bản nháp AI và giữ câu hỏi để gửi lại thủ công.
- HTTP JSON và SSE dùng thông báo tiếng Việt cố định. Lỗi LLM qua HTTP trả 502, SSE vẫn dùng event error trong kết nối200 đã mở. Nội dung lỗi provider lạ không đưa thẳng lên UI.
- Phép đo latency LLM cộng đủ các lần tạo câu trả lời, kể cả lần sửa thất bại, và reset giữa các câu hỏi. Không sửa số liệu thực nghiệm cũ.

## Cấu hình và tương thích

```dotenv
RAG_REQUIRE_CITATIONS=true
RAG_CITATION_REPAIR_ATTEMPTS=1
```

Giá trị số lần sửa chỉ nhận0 hoặc1. Settings mặc định0 để giữ tương thích mã và thí nghiệm cũ; mẫu `.env`/Compose dùng1 và ứng dụng local đã bật1. `RAG_REQUIRE_CITATIONS` ở local được giữ nguyên true, không tự tắt. Không sửa Gemini key/model, Google Client ID, tài liệu hoặc tài khoản.

Khi bật sửa citation, generation policy ghi `scoped-summary-and-context-v3` và `citation_repair_attempts=1`. Snapshot nghiên cứu cũ thiếu trường này khôi phục0, bất kể local hiện bật1. Đợt nghiên cứu mới phải ghi rõ policy mới và dùng thư mục/lượt mới; không ghi đè CSV, protocol, nhãn hoặc kết quả lịch sử.

Các public interface RAGService, Retriever, LLMProvider, DocumentPage/DocumentChunk/RetrievedChunk và `/api/v1` giữ nguyên; không có migration hay bảng mới.

## Kiểm chứng

Các regression test được chạy thất bại trước sửa cho thiếu citation, hiển thị lỗi SSE/HTTP, đọc số lần sửa từ dotenv và tính tổng latency. Model test chỉ trả chuỗi fixture và JWKS/model bên ngoài không được gọi. Integration dùng database tách biệt, kiểm tra cả JSON và SSE từ upload tới persistence/rollback.

Hồ sơ cuối tại [citation_recovery_verification.json](research/citation_recovery_verification.json) ghi kết quả thực, hash log/mã và giới hạn kiểm tra. Các kiểm chứng Google và xử lý nền trước đó vẫn được giữ ở hồ sơ có ngày tương ứng.

Backend local đã nạp bản sửa, health/frontend200, Google vẫn enabled, đăng nhập mật khẩu cũ vẫn thành công. Dấu vân tay tám bảng đối chiếu trước/sau restart cho thấy không thay đổi dữ liệu; các PDF, CSV V1/V2 và protocol giữ nguyên hash. Thay đổi số tài khoản/hội thoại so với hồ sơ Google cũ là dữ liệu sử dụng thực phát sinh trước đợt sửa này, không phải dữ liệu test được thêm vào database thật.

Không gọi Gemini/OpenAI thật trong đợt sửa. Test thành công không đảm bảo model luôn tuân thủ trích dẫn; nếu cả hai lần đều thiếu nguồn, người dùng vẫn nhận lỗi tiếng Việt và có thể thử lại. Đợt này không tạo điểm correctness, faithfulness, citation accuracy hoặc OOS mới.
