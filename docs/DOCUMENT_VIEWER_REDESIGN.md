# Giao diện xem tài liệu PDF và Word

Cập nhật ngày 01/11/2026. Áp dụng cho cửa sổ tài liệu của ADMIN và header đối chiếu nguồn trong hội thoại/nghiên cứu.

## Giao diện

- Header duy nhất cao 60 px trên desktop, 56 px trên điện thoại. Biểu tượng định dạng và tên tệp nằm bên trái; tên dài rút gọn bằng ellipsis, giữ tên đầy đủ trong tooltip.
- PDF và Word dùng chung `DocumentViewerHeader` và `DocumentViewerToolbar`. Toolbar được đưa vào host trong header qua React portal; bộ điều khiển và vùng đọc vẫn giữ nguyên phiên.
- Desktop hiển thị các nhóm phân trang, zoom, fit và mở rộng cùng hàng. Tablet giữ phân trang/zoom, đưa lệnh phụ vào menu **Công cụ xem tài liệu**. Điện thoại đưa toàn bộ công cụ vào menu này, giữ tải gốc và đóng ở header.
- Việc thu gọn công cụ dựa trên chiều rộng thực của cửa sổ, kể cả khung đối chiếu nguồn hẹp trên màn hình lớn.
- Vùng đọc bắt đầu ngay dưới header, căn giữa trang trên nền xám sáng. Không còn tiêu đề phụ, tên tệp lặp lại, footer thao tác hoặc hàng toolbar riêng trong chế độ đọc của ADMIN.
- Các nút **Thông tin / Nội dung gốc** của ADMIN dùng biểu tượng có tooltip và nhãn truy cập. Chọn Thông tin để xem người sở hữu, trạng thái, thử xử lý lại hoặc xóa tài liệu. Tải tệp gốc luôn ở header.

## Chức năng giữ lại

PDF giữ chuyển trang/nhập trang, tỷ lệ zoom thực tế, phóng to/thu nhỏ, vừa trang/vừa ngang, cuộn liên tục và mở rộng. Word native giữ phân trang của bản dựng, zoom, 100%, vừa ngang và cuộn; bản DOCX gần đúng không giả lập số trang vật lý, văn bản DOC trích xuất không có lệnh phân trang hoặc vừa ngang.

Khi mở hoặc mở rộng tài liệu, tỷ lệ vẫn bắt đầu ở 100% theo quy ước hiện có. Zoom, chuyển trang và thay đổi vị trí toolbar không tải lại nguyên bản hoặc remount bộ đọc. Menu và thông tin Word hỗ trợ Escape, khôi phục focus; đóng menu không được giành lại focus từ thao tác đọc vừa chọn.

Loading, lỗi quyền/tệp thiếu, thử lại, hủy yêu cầu cũ và giải phóng Blob URL vẫn do các hook hiện có xử lý. Không đổi endpoint, database, nghiệp vụ, dữ liệu nghiên cứu hoặc định dạng tệp lưu.

## Giới hạn Word giữ nguyên

Đây là thay đổi giao diện, không thay engine dàn trang. Word native vẫn dùng LibreOffice xuất PNG trực tiếp, không tạo PDF. Không chứng nhận số trang/bố cục giống Microsoft Word; ghi chú chi tiết nằm trong **Thông tin bản xem Word**. Vị trí đoạn RAG không được chuyển thành số trang vật lý. Xem [bản xem Word native](NATIVE_WORD_PREVIEW.md).

## Kiểm chứng

**Kết quả:** 468/468 unit tests, 103/103 browser tests, TypeScript/build, Prettier và 63 kiểm tra PROJECT CONTRACT đạt. Xem [báo cáo kiểm chứng và ảnh tổng hợp](verification/document-viewer-redesign-2026-11-01/verification.json). Ảnh chỉ dùng tài liệu tổng hợp phục vụ kiểm thử giao diện, không phải kết quả nghiên cứu.

Các nhóm kiểm tra gồm unit frontend, build/TypeScript, Prettier, PROJECT CONTRACT và browser: PDF.js thật, DOCX thật, ảnh trang Word native, DOC trích xuất, desktop/tablet/mobile, menu lồng nhau, bàn phím, zoom/fit/cuộn, tải gốc nguyên byte, đổi tài liệu và lỗi phục hồi.

Đã kiểm tra thêm chính tệp Word được upload trong database cục bộ qua API và trình duyệt: 5 trang native, phân trang/zoom/mở rộng 100%, tải gốc khớp checksum và metadata lập chỉ mục không đổi. Không gọi Gemini hoặc dịch vụ xem tài liệu bên ngoài. Ảnh của tài liệu thực được giữ riêng trong thư mục tạm, không đưa vào tài liệu kiểm chứng công khai.

Bản build vẫn có cảnh báo kích thước chunk chính trên ngưỡng mặc định 500 kB của Vite; build thành công. Việc chia bundle ngoài phạm vi chỉnh giao diện này.
