# Xem tệp gốc trong quản lý tài liệu

Giao diện header chung cập nhật ngày 01/11/2026: xem [thiết kế và kiểm chứng](DOCUMENT_VIEWER_REDESIGN.md).

Ngày 28/10/2026, bổ sung chế độ xem tệp gốc trong cửa sổ chi tiết tài liệu của ADMIN. Cửa sổ [căn giữa màn hình](CENTERED_DIALOGS.md), giữ khoảng cách mép và giới hạn chiều cao. Dùng lại API tệp gốc, kiểm tra quyền và trình đọc PDF hiện có; không có migration. **Cập nhật31/10/2026:** Word mặc định dùng [bộ dựng trang LibreOffice cục bộ](NATIVE_WORD_PREVIEW.md), xuất trực tiếp PNG, không tạo PDF. Bản HTML/text cũ chỉ được mở sau lựa chọn chủ động khi bộ dựng lỗi.

## Cách sử dụng

1. Đăng nhập ADMIN, mở **Tài liệu**, chọn đúng phạm vi và người sở hữu.
2. Bấm tên tài liệu để mở cửa sổ xem. Header chung hiển thị biểu tượng định dạng, tên tệp, công cụ đọc, chuyển chế độ, tải gốc và đóng. Mặc định là **Thông tin**, hiển thị metadata và người tải lên. Hai nút biểu tượng **Thông tin / Nội dung gốc** có tooltip và tên truy cập bàn phím, cùng nằm trong header.
3. Chọn **Xem nội dung gốc** hoặc tab **Nội dung gốc**.
4. Với PDF, lăn chuột hoặc vuốt trong vùng đọc để đi qua các trang; số trang hiện tại cập nhật theo vị trí đọc. Vẫn có thể chuyển trang bằng thanh công cụ hoặc nhập số trang. Số trang lấy từ chính PDF gốc.
5. Với DOC/DOCX, chờ LibreOffice dựng trang rồi đọc trong khung có số trang, điều hướng, cuộn và mức100% theo khổ giấy gốc. Số trang thuộc phiên dàn trang LibreOffice, chưa được chứng nhận trùng Microsoft Word. Muốn đối chiếu trong ứng dụng Word, chọn **Tải tệp gốc**. Giao diện không chuyển Word sang PDF hoặc gán số đoạn RAG thành số trang.

Nút **Tải tệp gốc** nằm trong header cho cả PDF và Word. Thao tác xóa và thử xử lý lại vẫn nằm trong chế độ Thông tin, không chiếm diện tích khi đọc. Việc xem/tải bản gốc không yêu cầu trạng thái READY; tài liệu đang xử lý hoặc FAILED vẫn có thể mở nếu bản gốc còn hợp lệ.

### Điều chỉnh vùng đọc PDF

- **Mặc định 100%:** khi mở tài liệu, trình đọc dùng kích thước gốc của trang PDF. Thay đổi kích thước cửa sổ không tự đổi mức này; có thể cuộn ngang hoặc dọc nếu trang lớn hơn vùng đọc.
- **Vừa trang:** thu/phóng để toàn bộ trang hiện tại nằm trong chiều rộng và chiều cao của vùng đọc, phù hợp cả trang dọc và slide ngang.
- **Vừa ngang:** tận dụng chiều ngang để chữ dễ đọc hơn; lăn chuột để đọc phần còn lại của trang và các trang tiếp theo.
- **− / +:** giảm/tăng mức zoom; thanh công cụ hiển thị tỷ lệ hiện tại.
- **Mở rộng:** mở vùng đọc gần toàn màn hình, đặt lại zoom về 100% và giữ trang/vị trí đang đọc. Bấm **Thu gọn** hoặc **Esc** để trở lại với mức zoom đang chọn; bấm Esc lần nữa để đóng chi tiết.

Trong chế độ mở rộng, nút đóng và tải gốc vẫn ở phía trên. Muốn dùng các thao tác quản lý, thu gọn vùng đọc rồi chọn Thông tin. Việc cuộn, đổi zoom hoặc kích thước khung không tải lại tệp gốc. Với tài liệu dài, chỉ các trang gần vị trí đọc được vẽ lên canvas; các trang khác giữ vị trí để cuộn liên tục.

### Đọc Word trực tiếp

Luồng mặc định hiện tại được mô tả ở [Bản xem Word phân trang](NATIVE_WORD_PREVIEW.md): API manifest/PNG có xác thực, chỉ tải trang lân cận, bảo toàn nguyên bản. Phần dưới ghi lại khả năng và giới hạn của **renderer gần đúng**, chỉ dùng sau nút **Xem bản văn bản gần đúng** khi lỗi; không còn là bản xem mặc định.

- DOCX được tải qua API tệp gốc có xác thực và dựng bản xem cục bộ bằng `docx-preview`0.4.1. Văn bản tiếng Việt/Anh, bảng, ảnh nhúng, ngắt trang thủ công và ngắt trang đã lưu được hỗ trợ theo khả năng của thư viện. Giữ khổ giấy, lề và hướng giấy của từng section; section continuous không tự thêm trang, section sang trang mới được giữ riêng. Bản xem không thay thế hay chỉnh sửa tệp lưu trên server. Chủ dự án chọn giữ Word, không tạo PDF.
- Thanh công cụ có **− / +**, **100%**, **Vừa ngang** và **Mở rộng / Thu gọn**. Khi mở hoặc mở rộng, mặc định là100%; thu gọn giữ mức zoom đang chọn. Có thể lăn chuột/vuốt trong bản xem; phím Esc trong khung Word vẫn thu gọn/đóng cửa sổ.
- PDF và Word dùng chung header và toolbar ở góc phải cạnh tên tệp, không có hàng công cụ riêng. Khi khung hẹp, lệnh phụ chuyển vào **Công cụ xem tài liệu** (More); trên điện thoại, phân trang và zoom cũng nằm trong menu này. Bấm **Thông tin bản xem Word** (biểu tượng thông tin) để đọc ghi chú về bố cục/số trang; Esc đóng ghi chú trước khi thu gọn hoặc đóng tài liệu.
- Bản xem DOCX hỗ trợ tệp nén tối đa25MB. Tệp lớn hơn vẫn có thể tải nguyên bản. Giới hạn này không bảo đảm thời gian xử lý hay dung lượng RAM cho mọi tài liệu; nội dung nén giải nén, phông chữ và đối tượng phức tạp có thể cần nhiều tài nguyên hơn.
- DOC cũ dùng API `/content`, chỉ khả dụng khi tài liệu đã sẵn sàng. Bảng, ảnh và bố cục không được bảo đảm trong phần văn bản này. Các đoạn không được gắn nhãn là trang Word.
- HTML dựng từ DOCX được lọc bằng DOMPurify, loại nội dung chủ động/liên kết điều hướng và đưa vào iframe không chạy script, có CSP chặn truy cập mạng. Không dùng dịch vụ xem tài liệu bên ngoài. Khi lỗi quyền, nguồn thiếu, nguồn không toàn vẹn hoặc tệp không đọc được, có thông báo và **Thử xem lại Word**; nút tải gốc vẫn độc lập.
- Bố cục HTML có thể khác Microsoft Word, nhất là phông chữ, hình vẽ, hộp văn bản và phân trang tự động. Không dùng các khối hiển thị để thay số trang nguồn hoặc kết quả nghiên cứu. Xem [giới hạn chính thức của thư viện](https://github.com/VolodymyrBaydalka/docxjs#breaks).

Chẩn đoán và phạm vi sửa phân trang trực tiếp: [Bố cục và phân trang Word](WORD_PREVIEW_FIDELITY_DIAGNOSIS.md). Nếu tệp không lưu ranh giới trang hoặc thiếu đúng font, bản xem không thể tự chứng nhận khớp số trang trong Microsoft Word. Không ép chiều cao rồi cắt mất nội dung để tạo cảm giác đúng trang.

Kiểm chứng bản sửa ngắt trang, section và vùng chữ: [kết quả ngày 29/10/2026](verification/word-direct-pagination-2026-10-29/verification.json). Đây là kiểm chứng trên DOCX tổng hợp có ngắt trang rõ ràng, không phải xác nhận từng trang tài liệu Word thực tế.

Phần nguồn Word trong hội thoại vẫn dùng tệp gốc và mã đoạn trích xuất hiện có; nâng cấp này áp dụng cho **Chi tiết tài liệu → Nội dung gốc** của quản trị viên.

Kiểm chứng riêng cho bản xem Word: [báo cáo và ảnh kiểm thử tổng hợp](verification/word-inline-preview-2026-10-28/verification.json).

Vị trí thanh công cụ được kiểm chứng riêng trong [đợt tinh chỉnh giao diện ngày 29/10/2026](verification/word-toolbar-layout-2026-10-29/verification.json).

## Phân quyền và nguyên bản

Trình đọc PDF tải Blob qua `GET /api/v1/documents/{document_id}/file` có xác thực, dùng ID thay vì tên tệp. Backend áp dụng quyền hiện có, kiểm tra kích thước/checksum và trả tệp gốc. Không tạo URL công khai cho tài liệu riêng tư hoặc gửi tệp sang dịch vụ xem tài liệu bên thứ ba.

Tab Thông tin không tự tải tệp hoặc gọi API văn bản trích xuất. Khi trở về Thông tin, đổi tài liệu hoặc đóng ngăn, phần xem được dọn dẹp và phản hồi tải cũ không được gắn vào tài liệu mới. Mở lại ngăn bắt đầu từ Thông tin. Tệp không được chỉnh sửa, chuyển đổi, OCR hoặc lập chỉ mục lại bởi thao tác xem.

Lỗi quyền truy cập, tệp thiếu hoặc không còn nguyên vẹn được hiển thị trong khung xem. Có thể thử tải lại sau khi nguyên nhân được xử lý; thao tác tải tệp gốc vẫn chịu cùng kiểm tra của backend. PDF không đọc được có hướng dẫn tải bản gốc để mở bằng trình đọc phù hợp.

## Phạm vi kiểm chứng

Kiểm thử tự động dùng tài khoản và tài liệu tổng hợp, gồm PDF hai trang để kiểm tra trình đọc thực tế. Bằng chứng của thay đổi này nằm tại [thư mục kiểm chứng](verification/admin-original-preview-2026-10-28/). Không sử dụng việc kiểm thử giao diện làm điểm nghiên cứu hoặc xác nhận bố cục Word.

Hướng dẫn quản lý người sở hữu/bộ lọc: [Quản lý tài liệu admin](ADMIN_DOCUMENT_MANAGEMENT.md). Giới hạn bảo toàn bố cục Word: [Nguyên bản tài liệu](ORIGINAL_DOCUMENT_FIDELITY.md).

Bản xem tệp gốc ban đầu: 404 kiểm thử frontend, 139 kiểm thử trình duyệt và 25 kiểm thử backend liên quan đạt; xem [báo cáo kiểm chứng ban đầu](ADMIN_ORIGINAL_PREVIEW_ACCEPTANCE.md). Các nút vừa trang/vừa ngang, chế độ mở rộng và cuộn liên tục được kiểm chứng riêng trong [đợt nâng cấp vùng đọc PDF](ADMIN_PDF_READING_ACCEPTANCE.md).
