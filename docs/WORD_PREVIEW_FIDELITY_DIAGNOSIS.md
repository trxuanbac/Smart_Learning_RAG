# Chẩn đoán sai bố cục và phân trang Word

Ngày 29/10/2026. Chủ dự án đã chọn **giữ Word, không tạo PDF**. Chẩn đoán và sửa lỗi bản xem cục bộ bên dưới không phải xác nhận đã khớp từng trang với Microsoft Word. Không sửa tệp gốc, tạo PDF, lập chỉ mục lại hoặc thay đổi số đoạn nguồn.

**Cập nhật31/10/2026:** đã thay mặc định bằng [bản xem từng trang từ LibreOffice](NATIVE_WORD_PREVIEW.md), xuất PNG trực tiếp thay vì để HTML tự kéo dài. Tệp thực tế được chỉ định đã dựng thành5 trang Letter; byte gốc giữ nguyên và API đọc đủ5 trang. Các mục ngày29 bên dưới là chẩn đoán/bản sửa renderer HTML gần đúng, hiện chỉ làm fallback chủ động. Chưa xác minh tương đương Microsoft Word.

## Nguyên nhân đã xác định

- Bản xem DOCX dùng `docx-preview`0.4.1 để dựng HTML, không dùng bộ máy dàn trang Microsoft Word. Thư viện chỉ tách theo ngắt trang được lưu, ngắt trang thủ công và một số thay đổi section; không tự tính đầy đủ ngắt trang theo chiều cao nội dung. Nội dung dài có thể làm một khối HTML tăng chiều cao.
- Cấu hình trước sửa `ignoreLastRenderedPageBreak: true` bỏ qua gợi ý ngắt trang do trình soạn thảo lưu. Bản sửa dùng false. Thay đổi chỉ hữu ích khi tệp thực sự chứa các gợi ý đó; không bổ sung những ranh giới trang vốn không có trong tệp.
- `docx-preview`0.4.1 gộp một số section sang trang mới khi bật đọc ngắt trang đã lưu. Adapter `preserveWordSectionBreaks` giữ ranh giới section mặc định/nextPage và thay đổi khổ giấy trong mô hình phân tích tạm; section continuous vẫn ở cùng khối khi không đổi khổ giấy. Không sửa byte DOCX. Section chẵn/lẻ và ngắt theo cột vẫn phụ thuộc khả năng thư viện; chưa xác minh phân trang vật lý cho các trường hợp này.
- Renderer chỉ xử lý ngắt đầu tiên trong một paragraph. Adapter tách mô hình tạm tại từng ngắt đã lưu/thủ công, giữ nội dung và run formatting theo thứ tự; section kết thúc ở phần cuối paragraph. Cờ `pageBreakBefore` từ style được áp dụng một lần trên paragraph nguồn trước khi tách, tránh sinh trang trắng lặp ở phần tiếp diễn. Class và CSS font của paragraph vẫn giữ nguyên.
- CSS trước sửa thêm viền 1px vào trang `border-box`, làm vùng chữ hẹp đi 2px. Bản sửa dùng outline bên ngoài, giữ nguyên vùng chữ theo khổ giấy và lề trong DOCX. Không ép mọi tài liệu thành A4; tệp thực tế đã kiểm tra dùng Letter.
- DOC cũ đang hiển thị văn bản trích xuất, không phải bố cục tài liệu.
- Metadata `Pages` không phải bản chốt phân trang. Trong DOCX tải lên đã kiểm tra, metadata là1 nhưng có ngắt trang thủ công và nội dung ở cả hai phía. Không được lấy số1 này làm số trang chuẩn hoặc ép giao diện khớp nó.
- Tệp kiểm tra không nhúng phông chữ. Có tham chiếu Calibri/Cambria nhưng không tìm thấy các font đó trong thư mục font hệ thống/người dùng đã kiểm tra. Thay font có thể thay ngắt dòng và phân trang.

Nguồn chính thức: [giới hạn phân trang docx-preview](https://github.com/VolodymyrBaydalka/docxjs#breaks); [ý nghĩa LastRenderedPageBreak của Microsoft](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.lastrenderedpagebreak?view=openxml-3.0.1).

## Tiêu chuẩn nghiệm thu đúng bản mẫu

Phải chọn một bản hiển thị cố định do chính môi trường Word chuẩn tạo, hoặc một bản PDF đã được chủ tài liệu đối chiếu. So sánh từng trang: số trang, khổ giấy/hướng giấy, ngắt dòng, bảng/ô gộp, ảnh/hình vẽ, header/footer, dấu tiếng Việt và vị trí nội dung. Không coi số khối HTML, metadata Pages hay số đoạn RAG là số trang vật lý đã xác minh.

PDF gốc hiện được xem trực tiếp từ byte gốc. Khi nói “giống hệt bản gốc” cho Word, không được lấy việc PDF gốc hoạt động đúng làm bằng chứng cho việc Word đã phân trang đúng.

## Quyết định và phạm vi triển khai

Triển khai bản xem DOCX trực tiếp trong trình duyệt với ngắt trang lưu sẵn và khổ giấy/lề gốc. Các kiểm thử dùng DOCX tổng hợp thực, có văn bản Việt/Anh, nhiều ngắt trong cùng run, ngắt giữa paragraph kết thúc section, style tiêu đề có ngắt trang trước, header/footer, section continuous, section nextPage, section mặc định và trang ngang. Bảng/ảnh, bảo mật iframe, tải nguyên byte gốc, lỗi quyền và các nút đọc tiếp tục nằm trong bộ hồi quy hiện có.

Không bật hàm chuyển đổi Word sang PDF dù môi trường có LibreOffice. Không gửi tài liệu sang dịch vụ xem bên ngoài. PDF người dùng tải lên vẫn dùng trình đọc PDF gốc hiện có.

**Giới hạn còn lại:** tệp Word không lưu đủ ngắt trang, font thiếu/không nhúng, đoạn dài, floating objects, trường PAGE, section chẵn/lẻ hoặc bố cục phức tạp vẫn có thể khác Microsoft Word. Giữ `min-height` của thư viện để nội dung dài không bị cắt; không ép chiều cao hay chia theo số ký tự để giả số trang. Không lấy số khối bản xem làm `page_number` hoặc biến locator Word `SEGMENT` thành trang vật lý.

Việc kiểm thử các mẫu có ngắt trang rõ ràng không chứng minh tài liệu Word thực tế đã khớp100%. Chỉ xác nhận đạt từng trang sau khi đối chiếu với bản mẫu có thẩm quyền trong môi trường Word gốc.

## Kết quả kiểm chứng bản sửa

432 kiểm thử frontend, 57 kiểm thử trình duyệt liên quan và 63 kiểm tra PROJECT CONTRACT đạt. Typecheck, production build và định dạng các file frontend đã sửa đạt. Kiểm thử trình duyệt gồm Word/PDF, tải nguyên bản, lỗi quyền, hộp thoại căn giữa, thanh công cụ trên desktop/tablet/mobile và các fixture DOCX ở trên. [Log, ảnh tổng hợp và giới hạn xác nhận](verification/word-direct-pagination-2026-10-29/verification.json).
