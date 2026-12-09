# Xem Word theo từng trang từ bộ dựng Office

Cập nhật ngày 31/10/2026 theo lựa chọn **giữ Word, không tạo PDF**. Bản xem mặc định trong **ADMIN → Tài liệu → Chi tiết → Nội dung gốc** dùng LibreOffice để dàn trang DOC/DOCX và xuất PNG trực tiếp. Tệp tải lên không bị sửa hoặc thay bằng ảnh; **Tải tệp gốc** tiếp tục trả đúng Word gốc. Không có PDF trung gian, dịch vụ xem bên ngoài, gọi LLM hay lập chỉ mục lại.

## Sử dụng

- Mở **Nội dung gốc** và chờ dựng trang lần đầu. Các lần mở sau dùng cache riêng tư còn hợp lệ.
- Thanh công cụ ở góc phải có **Trang / tổng số trang**, nút trước/sau, **− / +**, **100%**, **Vừa ngang**, **Mở rộng / Thu gọn**. Lăn chuột/vuốt để đọc liên tục. Mở hoặc mở rộng đặt về100%; khổ giấy lấy từ từng trang, không ép A4 hoặc lấy kích thước ảnh raster làm kích thước100%.
- Chỉ tải ảnh quanh trang đang đọc. Đóng/đổi tài liệu hủy request cũ và thu hồi Blob URL. Bấm Esc thu gọn hoặc đóng như các cửa sổ hiện có.
- Khi bộ dựng không hoạt động, giao diện cho thử lại hoặc tải nguyên bản. **Xem bản văn bản gần đúng** là lựa chọn chủ động; không tự thay bản xem phân trang bằng HTML/text mà không thông báo.

## Vì sao khác bản xem trước cũ

`docx-preview` dựng HTML theo ngắt có sẵn, không tính lại đầy đủ phần nội dung tự tràn sang trang. Bộ dựng mới mở bản sao bằng LibreOffice, buộc dàn trang đến cuối, lấy số trang thực của phiên dàn trang đó, chuyển con trỏ tới từng trang và xuất ảnh của đúng trang hiện tại. Không lấy metadata `Pages`, số đoạn RAG hay số khối HTML làm số trang.

Worker là script của ứng dụng trong profile dùng một lần, không phải macro từ tài liệu tải lên. Profile cho phép đúng luồng gọi script kỹ thuật, còn tài liệu được mở `ReadOnly`, `Hidden`, `MacroExecMode.NEVER_EXECUTE` và `UpdateDocMode.NO_UPDATE`. Giữ chặn active content/OLE, link/field/chart updates; xác thực package Word trước khi mở. Giới hạn thời gian, số trang, kích thước ảnh/tổng đầu ra và tiến trình con được kiểm soát. Khi triển khai công khai, vẫn cần giới hạn filesystem/network của bộ dựng ở mức container/hệ điều hành như bộ đọc Word hiện có.

## API và cache

- `GET /api/v1/documents/{document_id}/preview`: metadata trang, `preview_id`, bộ dựng `LIBREOFFICE`, `original_layout_verified: false`.
- `GET /api/v1/documents/{document_id}/preview/pages/{page_number}?preview_id=...`: đúng một PNG đã kiểm tra. Mọi lần đọc, kể cả cache hit, đều kiểm quyền và tính toàn vẹn của Word gốc. Trả `no-store` và `nosniff`.
- Cache riêng tại `backend/data/word_previews`, quyền thư mục700/tệp600, gắn theo document ID, checksum nguồn và revision/cấu hình dựng. Publish nguyên tử, kiểm PNG/checksum, hết hạn và dọn theo ngân sách; nguồn/revision khác không đọc được trang cũ.
- Dựng trang độc lập trạng thái lập chỉ mục. Word `page_number` trong RAG vẫn là locator `SEGMENT`; không đổi thành trang LibreOffice chưa ánh xạ. `/file`, `/content`, enum, bảng và public interface hiện có giữ nguyên.

## Cấu hình và triển khai

Máy chủ cần LibreOffice Writer **và Python script provider**. Dockerfile đã bổ sung `libreoffice-script-provider-python` / `python3-uno`; không dùng Python UNO của virtualenv API, không cần mở cổng UNO hay thêm document server. Với macOS, bộ dựng tìm bản LibreOffice portable/ứng dụng hiện có; có thể cấu hình `LIBREOFFICE_BINARY`.

| Biến môi trường | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `WORD_PREVIEW_ENABLED` | `true` | Bật API bản xem phân trang |
| `WORD_PREVIEW_DIRECTORY` | `backend/data/word_previews` | Kho ảnh riêng, tách khỏi uploads |
| `WORD_PREVIEW_MAX_INPUT_MB` | `25` | Dung lượng Word được xem |
| `WORD_PREVIEW_MAX_PAGES` | `200` | Giới hạn trang |
| `WORD_PREVIEW_MAX_OUTPUT_MB` | `100` | Tổng dung lượng ảnh mỗi bản xem |
| `WORD_PREVIEW_DPI` | `144` | Độ phân giải ảnh; kích thước100% vẫn tính ở96 CSS dpi |
| `WORD_PREVIEW_CACHE_TTL_SECONDS` | `86400` | Thời gian cache tối đa |
| `WORD_PREVIEW_CACHE_MAX_MB` | `500` | Ngân sách cache |
| `WORD_PREVIEW_RENDERER_REVISION` | `1` | Đổi khi nâng Office/font để làm mới cache |

Thời gian dựng dùng `WORD_CONVERSION_TIMEOUT_SECONDS` hiện có. Không lưu ảnh riêng tư trong Git hoặc bằng chứng công khai. Cache có thể bị xóa và dựng lại từ bản gốc; không tính ảnh phụ trợ như tài liệu upload mới.

## Giới hạn và tiêu chí đúng bản mẫu

Đây là phân trang **LibreOffice**, chưa phải chứng nhận trùng Microsoft Word. Font thiếu/không nhúng, phiên bản Office, trường động, đối tượng phức tạp hoặc cách bố trí khác nhau vẫn có thể thay số trang/ngắt dòng. Cần đối chiếu từng trang với môi trường Word gốc trước khi đặt trạng thái đã xác minh; API hiện cố định `original_layout_verified: false`.

Section odd/even có trang trắng tự thêm hiện có thể không điều hướng được bằng con trỏ Writer. Worker báo lỗi khi không tới đúng trang, không nhân bản trang bên cạnh để giả đủ số trang. Không dùng điểm nghiên cứu hoặc số test để chứng nhận bản xem giống100%.

Đã kiểm tra chính Word được chủ dự án chỉ định qua bộ dựng và API cục bộ: **5 trang Letter**, tất cả PNG đọc được, tải nguyên bản có checksum giữ nguyên, truy cập không đăng nhập trả401. Đây là kiểm chứng chức năng trên tài liệu thực; ảnh/nội dung/tokens được giữ riêng, không đưa vào bộ dữ liệu nghiên cứu hoặc thư mục bằng chứng công khai.

Nguồn triển khai: [LibreOffice graphic export](https://help.libreoffice.org/latest/en-US/text/shared/guide/graphic_export_params.html), [bộ dựng trang gốc của LibreOffice](https://raw.githubusercontent.com/LibreOffice/core/master/svtools/source/filter/DocumentToGraphicRenderer.cxx). Writer PNG lấy trang con trỏ hiện tại; không dùng vòng lặp CLI `PageNumber` vì phép thử thực tế cho thấy tùy chọn đó không chọn đúng trang Writer.

## Kiểm chứng

453 kiểm thử frontend, 101 kiểm thử backend liên quan, 13 kiểm thử cấu hình/dependency, 65 kiểm thử trình duyệt và63 kiểm tra PROJECT CONTRACT đạt. Build/typecheck, Ruff và định dạng frontend đạt. Bản xem tệp thực tế đã được mở trên trình duyệt qua API thật: trang1/trang5 giải mã thành công, mở rộng ở100%, không có request ghi dữ liệu hoặc gửi ra ngoài. [Log và ảnh tổng hợp](verification/native-word-preview-2026-10-31/verification.json) không chứa ảnh/nội dung của tài liệu riêng tư. Đây là kiểm thử chức năng, không phải kết quả nghiên cứu hoặc chứng nhận trùng Microsoft Word.
