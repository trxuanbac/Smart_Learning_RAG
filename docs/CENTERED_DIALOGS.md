# Cửa sổ bật lên căn giữa

Các cửa sổ thông báo, xác nhận và chi tiết dùng cùng quy tắc vị trí: căn giữa cả hai chiều, nền phía sau tối, góc bo nhất quán và giữ tối thiểu 16px với mép màn hình. Nội dung dài tự cuộn trong giới hạn chiều cao màn hình, không đẩy nút thao tác ra ngoài vùng có thể truy cập.

| Cửa sổ | Chiều rộng tối đa | Cách hiển thị |
| --- | --- | --- |
| Xác nhận, đổi tên hội thoại, liên kết Google | 460px | Căn giữa; cuộn khi nội dung dài |
| Cài đặt tài khoản | 880px | Căn giữa; các mục cài đặt cuộn trong phần nội dung |
| Chi tiết tài liệu ADMIN | 620px | Căn giữa; header và thao tác tách khỏi phần thông tin cuộn |
| Xem nội dung gốc / tài liệu nguồn | 1100px | Căn giữa; trình đọc PDF có vùng cuộn riêng |
| Đọc tài liệu mở rộng | Chiều rộng khả dụng | Giữ mép 16px; Esc thu gọn, Esc tiếp theo đóng chi tiết |

Trên màn hình nhỏ, chiều rộng và chiều cao tự giới hạn theo vùng khả dụng. Với màn hình thấp, phần đọc tài liệu thu gọn thông tin phụ để vẫn truy cập thanh công cụ. Các nút Hủy/Đóng, phím Esc, điều hướng bàn phím và luồng xác nhận thao tác giữ hành vi hiện có. Hộp xác nhận xóa mở trên tài liệu vẫn nằm trên lớp chi tiết phía dưới.

Quy tắc này áp dụng cho sáu thành phần modal thực tế: xác nhận dùng chung, đổi tên, liên kết Google, cài đặt tài khoản, xem nguồn và chi tiết tài liệu. Menu thao tác cạnh nút và lỗi trong biểu mẫu tiếp tục hiển thị theo ngữ cảnh, không phát sinh thêm hộp chặn công việc.

## Kiểm chứng

Kiểm thử dùng fixture tổng hợp trên 1440/900/390px và màn hình thấp 844×390, 390×390. Kiểm tra tọa độ tâm, khoảng cách mép, nội dung dài, cuộn thực tế, bàn phím/focus, xác nhận lồng nhau và PDF render thật. Không dùng dữ liệu tài khoản/tài liệu thật để chụp bằng chứng.

Xem [bằng chứng kiểm chứng](verification/centered-dialogs-2026-10-28/verification.json) và [hướng dẫn xem tệp gốc](ADMIN_ORIGINAL_PREVIEW.md). Mã backend, API, domain schema, tên thành phần công khai và dependency được giữ nguyên; không cần migration hoặc lập chỉ mục lại.

Kết quả cuối ngày 28/10/2026: 415 kiểm thử frontend/56 file và 155 kiểm thử trình duyệt đạt; 2 ca backend harness tùy chọn bỏ qua. Build/typecheck, Prettier và 63/63 mục PROJECT CONTRACT đạt. Build còn cảnh báo chunk JavaScript chính 543,71kB vượt ngưỡng cảnh báo 500kB; build thành công. Đây là kiểm chứng phần mềm local bằng fixture, không phải số liệu nghiên cứu hoặc phép đo tải production.
