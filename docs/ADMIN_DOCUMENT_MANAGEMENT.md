# Quản lý tài liệu admin

Đợt nâng cấp bắt đầu ngày 27/10/2026, hoàn thiện theo phạm vi đã duyệt. Mục Tài liệu được tổ chức theo người sở hữu và phạm vi; màn Student/Lecturer tiếp tục dùng luồng hiện có. Không thêm bảng, đổi enum, thay RAG provider, sửa tệp gốc hoặc yêu cầu migration.

## Ba tab

- **Dùng chung:** chỉ PUBLIC và SUBJECT. Người tải và môn học là bộ lọc bổ sung; không ghép hai trang dữ liệu từ frontend.
- **Riêng tư:** khi chưa chọn người sở hữu, hiển thị danh sách người có tài liệu PRIVATE. Tìm theo tên/email ở backend, phân trang thật; tài khoản bị khóa vẫn có thể tra cứu. Chọn người để xem đúng PRIVATE của người đó. Bỏ người sở hữu quay về danh sách người, không hiển thị danh sách PRIVATE trộn nhiều người.
- **Của tôi:** người tải luôn là ID tài khoản admin đang đăng nhập. Không xác định bằng tên hoặc email.

Trang Người dùng có thao tác mở tài liệu **Dùng chung** hoặc **Riêng tư** của từng người. URL luôn có `tab` và `uploader_id`, tránh hiểu nhầm rằng một tab chứa tất cả phạm vi của người đó. Tên và vai trò hiển thị là thông tin hiện tại của tài khoản, không phải hồ sơ lịch sử lúc upload.

## Bộ lọc và URL

Bộ lọc chính: tên tệp, người tải, trạng thái. Bộ lọc nâng cao: phạm vi trong tab, loại PDF/DOC/DOCX, môn học phù hợp, ngày tải. Tìm kiếm nhập liệu có debounce 350 ms. Nhãn bộ lọc có thể bỏ riêng; Xóa tất cả giữ quy tắc bắt buộc của tab. Đổi điều kiện lọc đặt lại trang phù hợp.

URL dùng `tab`, `q`, `uploader_id`, `processing_status`, `visibility`, `subject_id`, `file_type`, `date_from`, `date_to`, `page`, `page_size`; thư mục người sở hữu có `owners_q`, `owners_page` riêng. Page size hỗ trợ 20/50/100. UUID/enum/ngày/trang không hợp lệ được chuẩn hóa. Reload/Back/Forward đọc lại URL. Không dựa query params để cấp quyền.

Ngày tải là ngày lịch Việt Nam UTC+7, bao gồm cả ngày đầu/cuối. Backend chuyển sang điều kiện UTC `[00:00 ngày đầu, 00:00 ngày sau ngày cuối)`. Ngày đảo ngược, không tồn tại hoặc 0001-01-01 không được chấp nhận. Không đổi cơ chế định dạng thời gian toàn hệ thống.

## Thống kê có nguồn thật

Thư mục riêng tư tính COUNT(document.id) và SUM(document.file_size) cho PRIVATE, gồm mọi trạng thái đang lưu. Dung lượng là byte tệp gốc, không phải kích thước Chroma hoặc tổng các chunk. Người không có PRIVATE không xuất hiện trong thư mục; liên kết trực tiếp đến người còn tồn tại vẫn trả thống kê 0 và thông báo phù hợp.

Header của người sở hữu ghi tổng PRIVATE của người đó, độc lập với bộ lọc tên/trạng thái/ngày bên dưới. Tổng kết quả danh sách lấy từ X-Total-Count sau toàn bộ điều kiện lọc, không lấy độ dài trang hoặc cộng thêm các tác vụ được theo dõi ngoài trang.

## Chi tiết và thao tác

Tên tài liệu mở cửa sổ chi tiết căn giữa màn hình. Cửa sổ giữ khoảng cách với mép màn hình, giới hạn chiều cao và cuộn phần nội dung dài trên cả máy tính lẫn điện thoại; xem [quy tắc cửa sổ bật lên](CENTERED_DIALOGS.md). Hiển thị metadata, người tải, phạm vi, trạng thái/giai đoạn xử lý, lần xử lý và lỗi gần nhất có thật. Menu thao tác dùng ID tài liệu để xem chi tiết, tải bản gốc, thử lại FAILED và xóa.

Sau retry, tài liệu có thể rời bộ lọc FAILED vì đã UPLOADED; ngăn chi tiết theo dõi tác vụ và thông báo xếp hàng. Không giữ một dòng không khớp trong số kết quả FAILED. Kết quả detail GET cũ không được ghi đè trạng thái mới sau retry.

Xóa vẫn vĩnh viễn. Hộp xác nhận ghi tên tệp/người sở hữu và dữ liệu liên quan. Chỉ bỏ dòng khi backend xác nhận thành công; lỗi giữ dòng và có thể thử lại. Không có thùng rác/hoàn tác hoặc hành động hàng loạt.

Tải bản gốc qua backend có xác thực và kiểm tra nguyên vẹn. Từ ngày 28/10/2026, tab **Nội dung gốc** cho phép đọc PDF trực tiếp trong ngăn chi tiết, chuyển trang và phóng to; xem [hướng dẫn xem tệp gốc](ADMIN_ORIGINAL_PREVIEW.md). DOC/DOCX giữ tùy chọn tải bản gốc, không chuyển PDF, không chỉnh nội dung hoặc tạo trang giả; xem [giới hạn nguyên bản](ORIGINAL_DOCUMENT_FIDELITY.md). Mở chi tiết ở tab Thông tin không tự tải nội dung, OCR, tạo embedding hay gọi LLM.

## API tương thích

`GET /api/v1/documents` giữ JSON array, X-Total-Count, offset/limit và các tham số cũ. Bổ sung:

- `shared_only=true`: PUBLIC hoặc SUBJECT; kết hợp visibility=PRIVATE bị từ chối 422.
- `file_type=PDF|DOC|DOCX`.
- `date_from`, `date_to`: YYYY-MM-DD theo quy tắc UTC+7 ở trên.

Response metadata bổ sung `uploader` gồm `{id,full_name,email,role,is_active}` chỉ khi người gọi là ADMIN; các vai trò khác nhận null. Lookup người tải theo lô, không một truy vấn cho mỗi dòng. Giữ metadata/file/content/retry/delete ACL hiện có.

Hai API mới chỉ ADMIN:

- `GET /api/v1/documents/private-owners?q=&offset=0&limit=20`: array + X-Total-Count người sở hữu. Mỗi phần tử `{uploader_id,full_name,email,role,is_active,document_count,storage_bytes}`.
- `GET /api/v1/documents/private-owners/{uploader_id}`: thống kê PRIVATE của người; người còn tồn tại nhưng không có PRIVATE trả 0, người không tồn tại 404.

`GET /api/v1/users` giữ array/offset/limit, bổ sung tìm tên/email bằng `q` và X-Total-Count. Màn Người dùng và ô chọn người tải dùng tìm kiếm/phân trang backend.

## Phạm vi kiểm chứng

Bằng chứng kỹ thuật của đợt này được ghi riêng tại [thư mục kiểm chứng](verification/admin-documents-2026-10-27/). Kiểm thử sử dụng dữ liệu tổng hợp tách biệt, không phải kết quả nghiên cứu hoặc nghiệm thu tài khoản Google thật. Không gọi Gemini/SMTP, tạo nhãn nghiên cứu, sửa tài liệu đã upload, reindex hoặc triển khai public trong thay đổi này.

## Kiểm chứng cuối — 28/10/2026

1.662 kiểm thử backend đạt (1 ca Docker backup tùy chọn bỏ qua), 387 kiểm thử frontend/54 file đạt và 128 kiểm thử trình duyệt đạt (2 ca backend harness tùy chọn bỏ qua). Build/typecheck, Ruff, Prettier, pip check và63/63mục PROJECT CONTRACT đạt. Kiểm tra1440/900/390px dùng fixture tổng hợp; không phải nghiệm thu đăng nhập Google, đo hiệu năng production hoặc kết quả nghiên cứu. Build còn cảnh báo bundle JavaScript536,37kB vượt ngưỡng cảnh báo500kB; build thành công.

Xem [bằng chứng](verification/admin-documents-2026-10-27/verification.json) và [báo cáo nghiệm thu](ADMIN_DOCUMENT_MANAGEMENT_ACCEPTANCE.md). Các cảnh báo thư viện và giới hạn Word gốc tiếp tục được ghi rõ trong bằng chứng.
