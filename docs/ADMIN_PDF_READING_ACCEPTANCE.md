# Kiểm chứng vùng đọc PDF — 28/10/2026

Trong chi tiết tài liệu ADMIN, thanh công cụ có **Vừa trang**, **Vừa ngang**, tỷ lệ zoom và **Mở rộng / Thu gọn**. Vừa trang tính cả chiều rộng lẫn chiều cao để hiện trọn trang đang đọc. Chuột/touch cuộn liên tục qua các trang PDF thật; số trang cập nhật theo vị trí đọc. Mở rộng dành gần toàn màn hình cho tài liệu; Esc thu gọn, Esc tiếp theo đóng chi tiết.

## Kiểm chứng

- 415 kiểm thử frontend/56 file đạt, gồm 11 ca mới cho vùng đọc và chế độ mở rộng. Giữ kiểm tra đánh dấu trích dẫn, nguồn đến chậm, giới hạn canvas và dọn tác vụ cũ.
- 147 kiểm thử trình duyệt đạt, 2 ca backend harness tùy chọn bỏ qua. 8 ca mới dùng PDF tổng hợp 73 trang ngang/dọc, render canvas thật, kiểm tra cả bốn biên khi vừa trang, cuộn chuột, nhảy trang 57/58, zoom, thay đổi kích thước, mở rộng/thu gọn và focus/Escape. Có kiểm tra byte tải xuống cùng vòng đời Blob URL.
- Đã xem trực tiếp ảnh 1440/900/390 px. Trang đầu ngang trên điện thoại không tự chuyển số trang; chọn Vừa trang sau khi đọc giữa trang zoom đưa trọn chính trang hiện tại vào vùng đọc.
- Build, typecheck cuối, Prettier và 63/63 mục PROJECT CONTRACT đạt. Build còn cảnh báo chunk JavaScript chính 543,71 kB vượt ngưỡng cảnh báo 500 kB; build thành công.
- Review độc lập đã phát hiện và xác nhận sửa lỗi cuộn tự nhảy vị trí khi số trang hiện tại đổi. Sau sửa không còn phát hiện nghiêm trọng/quan trọng.

Chỉ tối đa ba trang lân cận có canvas; các trang khác giữ vị trí cuộn. Mỗi canvas giữ giới hạn 12 triệu pixel ở màn hình DPI cao. PDF được tải một lần trong phiên đọc; thay đổi zoom, fit hoặc kích thước không tải lại tệp. Nguồn/citation hiện có mặc định tiếp tục đọc từng trang và giữ đánh dấu đúng trang trích dẫn.

## Lịch sử xác minh

Lần hồi quy đầu chạy bốn browser worker đồng thời Vitest/typecheck: 145 đạt, 2 thất bại, 2 bỏ qua. Cả hai thất bại ở bước tải mô-đun PDF, trước khi tài liệu sẵn sàng. Trace cho thấy worker/dependency của Vite còn tải sau mốc chờ 5 giây; không có lỗi trang hoặc thất bại về nội dung/canvas. Chạy riêng ba ca liên quan trên cùng code đạt, không sửa code hoặc tăng timeout. Lần cuối chạy toàn bộ trình duyệt độc lập với hai worker: 147 đạt, 2 bỏ qua.

Đây là bằng chứng kiểm thử local, không phải phép đo hiệu năng production. Toàn bộ câu trả lời/tài khoản/tài liệu trong kiểm thử là fixture; không gọi Gemini hoặc tạo số liệu nghiên cứu.

## Bảo toàn

Không thay backend: 354 file nguồn/kiểm thử khớp checkpoint. Không chạy lại bộ backend đầy đủ cho thay đổi giao diện này; bộ đầy đủ gần nhất đạt 1.662 ca, 1 ca tùy chọn bỏ qua, xem [bằng chứng backend trước](verification/admin-documents-2026-10-27/verification.json). 40 file nghiên cứu, 10 manifest/lock dependency và 14 mục trong manifest luận văn giữ nguyên hash. Không migration, chỉnh tài liệu người dùng, đổi số trang nguồn, reindex, gửi email hoặc triển khai public.

[Hướng dẫn dùng](ADMIN_ORIGINAL_PREVIEW.md) · [Bằng chứng máy đọc](verification/admin-pdf-reading-2026-10-28/verification.json) · [Vùng đọc mở rộng desktop](verification/admin-pdf-reading-2026-10-28/expanded-fit-page-1440.png) · [Vùng đọc điện thoại](verification/admin-pdf-reading-2026-10-28/expanded-fit-page-390.png)
