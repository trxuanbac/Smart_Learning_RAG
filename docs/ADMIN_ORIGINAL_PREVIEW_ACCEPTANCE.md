# Kiểm chứng xem tệp gốc của ADMIN — 28/10/2026

ADMIN mở chi tiết tài liệu và chọn **Nội dung gốc** để đọc PDF trong ngăn bên phải. Trình đọc sử dụng đúng tệp gốc qua API có xác thực; có chuyển trang, nhập số trang và phóng to/thu nhỏ. DOC/DOCX có hướng dẫn và nút tải tệp Word gốc để giữ bố cục, không chuyển PDF hoặc tự gán số trang.

## Kết quả

- 404 kiểm thử frontend trong 55 file đạt, gồm 17 kiểm thử mới về tải chủ động, trạng thái xử lý, bàn phím, lỗi, tải độc lập, đóng/mở lại, đổi ID và dọn Blob URL.
- 139 kiểm thử trình duyệt đạt; 2 ca backend harness tùy chọn bỏ qua. Trong đó 11 ca mới dùng PDF hai trang thực sự được render lên canvas, kiểm tra chuyển trang/phóng to, byte tải xuống và tên tệp, lỗi 403/404/409, Word, các kích thước 1440/900/390 px và xác nhận xóa phủ trên ngăn xem.
- 25 kiểm thử backend hiện có về tài liệu, quyền và nguyên vẹn tệp đạt, với 55 cảnh báo thư viện. Không đổi backend; 354 file nguồn/kiểm thử backend khớp bản trước thay đổi. Bộ backend đầy đủ gần nhất đạt 1.662 ca, 1 ca bỏ qua trong [đợt trước](verification/admin-documents-2026-10-27/verification.json); không chạy lại bộ đầy đủ trong đợt giao diện này.
- Build/typecheck, Prettier và 63/63 mục PROJECT CONTRACT đạt. Build có cảnh báo chunk JavaScript chính 542,53 kB vượt ngưỡng cảnh báo 500 kB; build vẫn thành công.
- Rà soát mã độc lập không còn vấn đề nghiêm trọng hoặc quan trọng. Đã xem trực tiếp ảnh desktop/mobile của PDF, Word và hộp xác nhận xóa.

## Bảo toàn

40 file nghiên cứu, 10 manifest/lock dependency và 14 mục nguồn/tài sản/sản phẩm trong manifest luận văn giữ nguyên hash. Không migration, sửa file người dùng, reindex, gọi LLM, gửi email hoặc triển khai public. Kiểm thử dùng fixture tổng hợp tách biệt; không phải điểm nghiên cứu hoặc nghiệm thu tài khoản người dùng thật.

API tải bản gốc giữ kiểm tra quyền và nguyên vẹn hiện có. Không tạo URL công khai hoặc gửi tài liệu sang dịch vụ đọc bên thứ ba. Khi mở Thông tin không tải tệp/văn bản trích xuất; khi đóng, chuyển tài liệu hoặc trở về Thông tin, phản hồi cũ không được hiển thị và Blob URL được dọn dẹp. Word chưa được xác minh số trang vật lý trong trình duyệt.

[Hướng dẫn sử dụng](ADMIN_ORIGINAL_PREVIEW.md) · [Bằng chứng máy đọc](verification/admin-original-preview-2026-10-28/verification.json) · [Ảnh PDF desktop](verification/admin-original-preview-2026-10-28/original-preview-1440.png) · [Ảnh PDF điện thoại](verification/admin-original-preview-2026-10-28/original-preview-390.png)
