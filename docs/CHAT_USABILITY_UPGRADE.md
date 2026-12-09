# Nâng cấp hỏi đáp — 25/10/2026

Bốn thay đổi tập trung vào đọc câu trả lời, soạn câu hỏi và chọn nguồn. Các domain, enum, API `/api/v1`, tám bảng nghiệp vụ, cơ chế trích dẫn và kiểm tra quyền giữ nguyên. Không thêm dependency hoặc gọi provider trong đợt triển khai/kiểm thử này.

## Luồng sử dụng

- **Cuộn thông minh:** chỉ theo nội dung mới khi người đọc đang gần cuối; giữ vị trí khi cuộn lên, dùng bàn phím hoặc mở nguồn. Nút **Xuống tin mới** trở về cuối trong vùng chat, không cuộn trang ngoài.
- **Bản nháp theo hội thoại:** giữ trong tab cho tài khoản hiện tại, khôi phục khi chuyển hội thoại/tải lại. Gửi câu hỏi thành công mới xóa bản nháp đã gửi; lỗi, dừng hoặc tóm tắt không xóa câu hỏi khác đang soạn.
- **Gợi ý có thể sửa:** ba mẫu câu có sẵn giúp bắt đầu hỏi/so sánh/ôn tập. Chọn chỉ thêm vào ô nhập và đặt focus; không đọc PDF để sinh câu hỏi và không tự gửi tới LLM. Người học bổ sung chủ đề trước khi gửi.
- **Tìm nguồn:** tìm tên PDF, mã/tên môn không dấu; giữ lựa chọn trong lúc lọc và giải thích nếu lựa chọn nằm ngoài kết quả. Chỉ cung cấp PDF sẵn sàng đã được API cho phép; phạm vi riêng tư giữ ràng buộc chủ sở hữu. Giao diện trống dẫn tới thư viện đúng vai trò, không tạo tài liệu giả.

## Giới hạn bản nháp

`conversationDrafts` dùng `sessionStorage`, tách theo ID tài khoản/hội thoại. Chỉ khôi phục bản ghi hợp lệ trong 24 giờ; ghi mới dọn bản cũ và giới hạn 20 hội thoại, 10.000 ký tự mỗi bản. Nội dung nháp không gửi tới server và không chứa token trong khóa hay bản ghi. Đây là dữ liệu trong trình duyệt, không có tuyên bố mã hóa hoặc đồng bộ nhiều thiết bị.

`tokenStore.clear()` và thay token dọn toàn bộ bản nháp của tab; giữ nguyên token không xóa nháp khi tải lại. Hook kiểm tra phiên và trạng thái mounted trước ghi, tránh callback cũ tạo lại nội dung sau đăng xuất. Storage hỏng, hết chỗ hoặc bị chặn không làm ô nhập lỗi; trường hợp đó không bảo đảm khôi phục bản nháp khi rời trang.

## Bố cục và kiểm chứng

Khung hội thoại trống dùng căn giữa an toàn khi có chỗ, cuộn từ đầu khi điện thoại chật; gợi ý và hướng dẫn không bị cắt ở vị trí không thể cuộn tới. Thanh bên biểu tượng, menu tài khoản, hộp xác nhận đăng xuất và khung xem PDF tiếp tục hoạt động cùng các thay đổi mới.

Bằng chứng và ảnh fixture nằm tại [hồ sơ kiểm tra](verification/chat-usability-2026-10-25/verification.json). Fixture dùng tài khoản, nội dung và phản hồi giả lập để kiểm thử phần mềm; không phải người dùng thật, đáp án nghiên cứu hay số liệu về chất lượng LLM. Luận văn, điểm nghiên cứu và PDF/database riêng không được sửa bởi đợt này.
