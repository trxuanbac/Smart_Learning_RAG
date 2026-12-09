# Giao diện không gian học tập — 24/10/2026

Giao diện dùng cùng màu xanh ngọc, nền sáng, chữ và nút nhất quán. Đợt này điều chỉnh trình bày và điều hướng trên các màn hình đang có; không tạo kết quả nghiên cứu hoặc gọi LLM để minh họa.

## Điều hướng và tổng quan

Thanh bên nhóm các mục theo vai trò: **Học tập / Tra cứu** cho sinh viên, giảng viên; **Quản lý / Nghiên cứu** cho ADMIN. Đường dẫn ở thanh trên phản ánh màn hình thực tế và có liên kết về Tổng quan. Tên/vai trò vẫn ở vùng hồ sơ; bấm mới mở menu Tài khoản, Trợ giúp, Đăng xuất. Hộp Cài đặt giữ nguyên ba mục Hồ sơ, Bảo mật, Mức sử dụng.

Nút **Thu gọn thanh bên / Mở rộng thanh bên** nằm ngay cạnh tên **Smart Learning RAG** ở đầu thanh điều hướng. Khi thu gọn, thanh bên trở thành cột biểu tượng: các mục vẫn chuyển trang được, mục hiện tại giữ đánh dấu, tên mục hiện khi di chuột, avatar vẫn mở Tài khoản/Trợ giúp/Đăng xuất. Cột rộng 72px trên máy tính, 56px trên điện thoại; nút mở rộng nằm dưới logo. Thao tác hỗ trợ bàn phím, giữ nguyên trang và bản nháp, không thay đổi phiên đăng nhập. Trạng thái được giữ trong lúc chuyển trang cùng không gian và đặt lại khi tải lại ứng dụng.

Tổng quan hiển thị các tổng số từ API, tài liệu gần đây và lối tắt đến thư viện, lịch sử, môn học. **Bắt đầu hỏi đáp** mở ngay luồng chọn nguồn ở `/student/ask` hoặc `/lecturer/ask`. ADMIN xem trạng thái xử lý PDF, quản lý danh mục và truy cập Nghiên cứu RAG/Vận hành. Không có xu hướng tăng trưởng, điểm chất lượng hoặc trạng thái model được dựng sẵn.

## Thư viện và hỏi đáp

Tìm kiếm, phạm vi và bộ lọc được đặt trong cùng vùng thư viện. Số kết quả lấy từ tổng phân trang trên server, không lấy độ dài trang hiện tại. Các hàng đang theo dõi ngoài trang vẫn được giải thích riêng. Màn hình trống phân biệt chưa có dữ liệu với không khớp bộ lọc, có thao tác tải PDF hoặc xóa bộ lọc tương ứng.

Trên điện thoại, PDF được trình bày thành các hàng dọc có tên, dung lượng, phạm vi, tiến trình và thao tác. Hỏi đáp, tải xuống, xử lý lại, xóa vẫn theo trạng thái và quyền hiện có. Lịch sử hội thoại giữ tìm kiếm, lọc phạm vi, đổi tên và xuất nội dung.

Khung hội thoại giới hạn cột đọc, phân biệt câu hỏi/câu trả lời, làm rõ nguồn và đoạn tham chiếu, đồng bộ ô nhập với các thao tác tóm tắt. Streaming, dừng, lưu lịch sử, trích dẫn và khung PDF không thay đổi cách xử lý. Điều hướng điện thoại cuộn ngang khi cần; vùng nội dung dài và mã/bảng giữ cơ chế cuộn riêng.

Ngày25/10 bổ sung [cuộn theo vị trí đọc, bản nháp hội thoại, gợi ý có thể sửa và tìm nguồn không dấu](CHAT_USABILITY_UPGRADE.md). Các kiểm thử và gói mã nguồn được cập nhật theo bản mới; kết quả học thuật không thay đổi.

Cùng ngày bổ sung lựa chọn **Ngôn ngữ trả lời → Tiếng Việt / English** cho lượt hỏi/tóm tắt tiếp theo. [Hướng dẫn ngôn ngữ](ANSWER_LANGUAGE.md) mô tả cả thay đổi backend và kiểm thử mới; hồ sơ giao diện ngày24/10 bên dưới là mốc lịch sử riêng.

## Kiểm chứng

Bằng chứng phần mềm và ảnh nằm trong [hồ sơ kiểm tra giao diện](verification/workspace-interface-2026-10-24/verification.json). Ảnh trình duyệt dùng tài khoản, PDF và số liệu fixture tổng hợp để kiểm tra bố cục; không phải người dùng hay kết quả luận văn mới. Các kiểm thử nguồn, quyền, upload, streaming, Cài đặt và đăng xuất được chạy lại trong suite giao diện. Backend, PDF riêng, database, CSV chính thức, luận văn/slide và các điểm nghiên cứu cũ giữ nguyên.
