# Bộ câu hỏi thử nghiệm — Máy chủ mạng

**Trạng thái: ASSISTANT_SOURCE_REVIEWED.** Đã rà soát nguồn cho 15 câu; sửa nội dung 7 câu và giữ nội dung 8 câu. Việc đọc/đối chiếu do trợ lý thực hiện theo yêu cầu của người dùng, chưa có xác nhận độc lập của người dùng/giảng viên. Có thể dùng bộ này để chạy thử quy trình pilot; đây chưa phải bộ nhãn độc lập cho kết luận cuối luận văn.

CSV hiện hành: [questions.csv](../backend/data/research/evaluation/questions.csv). Manifest và kết quả rà soát từng câu: [document_sources.json](../backend/data/research/evaluation/document_sources.json). Bản CSV trước lượt rà soát: [questions_before_source_review.csv](../backend/data/research/evaluation/questions_before_source_review.csv). CSV UTF-8 có BOM và giữ đúng tám cột PROJECT CONTRACT.

## Tài liệu nguồn

| Mã | Tên PDF gốc | Document ID trên web | Số trang PDF | Trang có text không rỗng |
| --- | --- | --- | ---: | ---: |
| C1 | Chuong 1. Tổng quan về cài đặt, cấu hình máy chủ, mạng và triển khai ứng dụng.pdf | `04b7b541-d259-4863-acb7-0cfeedf5547d` | 44 | 44 |
| C2 | Chuong 2. Cấu hình hệ thống mạng, máy chủ.pdf | `bd0a1788-3676-4d60-b60b-33f8abff84ae` | 73 | 60 |

Dùng nguyên file upload và ID trong ứng dụng, không sao chép PDF vào research/documents hoặc sửa PostgreSQL/Chroma. Trang nguồn là thứ tự trang PDF bắt đầu từ 1.

## Kết quả rà soát từng câu

| Câu | Xử lý | Nguồn hiện hành | Nhận xét |
| --- | --- | --- | --- |
| Q001 | Giữ | C1 trang 6 | Giữ nguyên: định nghĩa, xử lý yêu cầu Client và các đặc điểm hoạt động đều có ở C1 trang 6. |
| Q002 | Giữ | C1 trang 26 | Giữ nguyên: định nghĩa và vai trò hệ điều hành máy chủ đều có ở C1 trang 26. |
| Q003 | Giữ | C1 trang 38 | Giữ nguyên: ba giao thức SMTP, POP3, IMAP có đủ ở C1 trang 38. |
| Q004 | Giữ | C1 trang 30 | Giữ nguyên: năm công việc sau cài đặt đều có ở C1 trang 30; không yêu cầu câu lệnh chi tiết. |
| Q005 | Sửa | C1 trang 22 | Giới hạn rõ phép so sánh theo đúng slide; bỏ câu diễn giải lặp và tránh hiểu thành kết luận chung về mọi HDD/SSD. |
| Q006 | Sửa | C1 trang 39 | Đổi câu nhắc lại danh sách thành tình huống lập kế hoạch; vẫn chỉ yêu cầu năm bước và thứ tự có trên trang 39. |
| Q007 | Sửa | C2 trang 6 | Bỏ chi tiết Router vì câu hỏi chỉ yêu cầu tên viết tắt và định nghĩa; không đưa ý ngoài yêu cầu thành tiêu chí bắt buộc. |
| Q008 | Sửa | C2 trang 27 | Bổ sung rõ yêu cầu về tình huống sử dụng để câu hỏi khớp các ý trong đáp án có sẵn trên trang 27. |
| Q009 | Sửa | C2 trang 40 | Bỏ điều kiện nhập mật khẩu vì không được hỏi; giữ đúng hai ý cần đánh giá là lệnh chuyển chế độ và dấu nhắc. |
| Q010 | Giữ | C2 trang 51 | Giữ nguyên: lệnh sao lưu và tính lưu giữ dữ liệu NVRAM có ở C2 trang 51. |
| Q011 | Sửa | C2 trang 14 | Thay câu LAN/WAN có nhận định đơn giản hóa về sở hữu và chi phí bằng phép so sánh hai cơ chế truyền thông có căn cứ rõ trên trang 14. Không dùng nhận định giá rẻ/đắt làm tiêu chí. |
| Q012 | Sửa | C2 trang 45 | Chuyển thành tình huống yêu cầu liên kết thứ tự khởi động với vai trò bộ nhớ; không thêm tình huống lỗi hoặc lệnh ngoài trang 45. |
| Q013 | Giữ | Ngoài phạm vi cả hai PDF | Giữ ngoài phạm vi: không tìm thấy hướng dẫn hoặc lệnh cấu hình BGP route reflector trong hai PDF đã chọn. |
| Q014 | Giữ | Ngoài phạm vi cả hai PDF | Giữ ngoài phạm vi: không có nội dung Kubernetes Deployment hoặc Helm chart; quy trình triển khai chung không đủ để viết các tệp này. |
| Q015 | Giữ | Ngoài phạm vi cả hai PDF | Giữ ngoài phạm vi: chỉ có ví dụ khoảng 100 nhân sự và nhận xét chi phí định tính, không đủ bảng giá/số lượng để tính tổng tiền. |

Q011 đổi nguồn từ C2 trang 8 sang C2 trang 14 cùng lúc với đổi nội dung câu hỏi; việc này diễn ra trước khi có bất kỳ kết quả retrieval nào. Các question_id, document_id và question_type được giữ nguyên. Không đổi nhãn sau khi xem điểm để làm đẹp kết quả.

## Phân bố

| Loại câu | Số lượng |
| --- | ---: |
| COMPARISON | 2 |
| DEFINITION | 4 |
| FACTUAL | 4 |
| OUT_OF_SCOPE | 3 |
| SYNTHESIS | 2 |

Mỗi chương có 6 câu trong phạm vi và có 3 câu ngoài phạm vi trên toàn bộ corpus. Không có điểm chấm hoặc metric chất lượng được tạo ra từ các số đếm này.

## Câu hỏi và đáp án đã rà soát nguồn

### Q001 — DEFINITION

**Câu hỏi:** Theo tài liệu, máy chủ (Server) là gì và có những đặc điểm hoạt động chính nào?

**Đáp án tham chiếu:** Máy chủ là hệ thống cung cấp dịch vụ và xử lý yêu cầu từ các máy khách. Theo tài liệu, máy chủ hoạt động liên tục 24/7, có cấu hình mạnh và ổn định, đồng thời giữ vai trò trung tâm của hệ thống công nghệ thông tin.

**Nguồn:** C1, trang PDF **6**, mục “Khái niệm máy chủ”.

**Kết quả rà soát:** Giữ nguyên: định nghĩa, xử lý yêu cầu Client và các đặc điểm hoạt động đều có ở C1 trang 6.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Máy chủ cung cấp dịch vụ và xử lý yêu cầu từ Client.
- Các đặc điểm nêu trong tài liệu: hoạt động 24/7, cấu hình mạnh/ổn định, trung tâm hệ thống CNTT.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q002 — DEFINITION

**Câu hỏi:** OS Server là gì và đảm nhận những vai trò nào trong hệ thống máy chủ?

**Đáp án tham chiếu:** OS Server là hệ điều hành dành cho máy chủ. Nó quản lý tài nguyên phần cứng, cung cấp môi trường chạy dịch vụ, bảo đảm bảo mật và sự ổn định, làm nền tảng cho hệ thống.

**Nguồn:** C1, trang PDF **26**, mục “Khái niệm OS Server”.

**Kết quả rà soát:** Giữ nguyên: định nghĩa và vai trò hệ điều hành máy chủ đều có ở C1 trang 26.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Hệ điều hành dành cho máy chủ.
- Quản lý phần cứng, môi trường chạy dịch vụ, bảo mật/ổn định, nền tảng hệ thống.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q003 — FACTUAL

**Câu hỏi:** Ba giao thức nào được nêu trong tài liệu ở phần Mail Server?

**Đáp án tham chiếu:** Ba giao thức được nêu là SMTP, POP3 và IMAP.

**Nguồn:** C1, trang PDF **38**, mục “Mail Server”.

**Kết quả rà soát:** Giữ nguyên: ba giao thức SMTP, POP3, IMAP có đủ ở C1 trang 38.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- SMTP, POP3 và IMAP; chấp nhận thứ tự khác.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q004 — FACTUAL

**Câu hỏi:** Sau khi cài đặt hệ điều hành máy chủ, tài liệu yêu cầu thực hiện những công việc cấu hình nào?

**Đáp án tham chiếu:** Các công việc gồm đặt hostname, cấu hình địa chỉ IP, tạo người dùng quản trị, cấu hình firewall và cập nhật hệ thống.

**Nguồn:** C1, trang PDF **30**, mục “Cấu hình sau cài đặt”.

**Kết quả rà soát:** Giữ nguyên: năm công việc sau cài đặt đều có ở C1 trang 30; không yêu cầu câu lệnh chi tiết.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Hostname, địa chỉ IP, người dùng quản trị, firewall, cập nhật hệ thống.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q005 — COMPARISON

**Câu hỏi:** Theo slide Ổ cứng, HDD và SSD được nhấn mạnh ở những đặc điểm khác nhau nào?

**Đáp án tham chiếu:** Trong slide, HDD được nhấn mạnh ở dung lượng lớn, còn SSD được nhấn mạnh ở tốc độ cao.

**Nguồn:** C1, trang PDF **22**, mục “Ổ cứng”.

**Kết quả rà soát:** Giới hạn rõ phép so sánh theo đúng slide; bỏ câu diễn giải lặp và tránh hiểu thành kết luận chung về mọi HDD/SSD.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- HDD: dung lượng lớn; SSD: tốc độ cao, chỉ trong phạm vi mô tả của slide.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q006 — SYNTHESIS

**Câu hỏi:** Bạn có mã nguồn và cơ sở dữ liệu của một ứng dụng web cần đưa lên máy chủ. Dựa vào sơ đồ Triển khai ứng dụng, hãy lập kế hoạch các công việc theo thứ tự và xác định bước nào phải thực hiện trước khi đưa hệ thống vào vận hành.

**Đáp án tham chiếu:** Theo sơ đồ, cần cài Web Server, kết nối Database, tải mã nguồn ứng dụng lên máy chủ, kiểm thử hệ thống rồi đưa vào vận hành. Kế hoạch phải giữ đúng trình tự này và đặt việc kiểm thử trước bước vận hành.

**Nguồn:** C1, trang PDF **39**, mục “Triển khai ứng dụng”.

**Kết quả rà soát:** Đổi câu nhắc lại danh sách thành tình huống lập kế hoạch; vẫn chỉ yêu cầu năm bước và thứ tự có trên trang 39.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Web Server → Database → mã nguồn → kiểm thử → vận hành.
- Giữ đúng thứ tự, đặc biệt kiểm thử trước vận hành; không yêu cầu thao tác cụ thể theo hệ điều hành.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q007 — DEFINITION

**Câu hỏi:** WAN là viết tắt của cụm từ nào và được mô tả là loại mạng gì?

**Đáp án tham chiếu:** WAN là viết tắt của Wide Area Network, chỉ mạng diện rộng kết nối nhiều khu vực.

**Nguồn:** C2, trang PDF **6**, mục “WAN là gì?”.

**Kết quả rà soát:** Bỏ chi tiết Router vì câu hỏi chỉ yêu cầu tên viết tắt và định nghĩa; không đưa ý ngoài yêu cầu thành tiêu chí bắt buộc.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Wide Area Network; mạng diện rộng kết nối nhiều khu vực.
- Không bắt buộc nhắc Router hoặc Internet vì câu hỏi không yêu cầu.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q008 — DEFINITION

**Câu hỏi:** Cổng Console cung cấp kiểu quản lý nào cho Router, có phụ thuộc mạng dữ liệu sản xuất không và được dùng trong những tình huống nào?

**Đáp án tham chiếu:** Cổng Console cung cấp khả năng quản lý ngoài băng tần (out-of-band management), bằng kết nối trực tiếp tới thiết bị. Kết nối này không đi qua mạng dữ liệu sản xuất, nên có thể dùng để cấu hình lần đầu hoặc phục hồi khi mạng chính gặp sự cố.

**Nguồn:** C2, trang PDF **27**, mục “CỔNG CONSOLE”.

**Kết quả rà soát:** Bổ sung rõ yêu cầu về tình huống sử dụng để câu hỏi khớp các ý trong đáp án có sẵn trên trang 27.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Quản lý ngoài băng tần, kết nối trực tiếp, không phụ thuộc mạng dữ liệu sản xuất.
- Dùng cấu hình lần đầu hoặc phục hồi khi mạng chính gặp sự cố; không yêu cầu thông số Serial từ trang dạng ảnh.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q009 — FACTUAL

**Câu hỏi:** Từ User EXEC, dùng lệnh nào để vào Privileged EXEC và nhận biết chế độ mới qua dấu nhắc nào?

**Đáp án tham chiếu:** Dùng lệnh enable để chuyển từ User EXEC sang Privileged EXEC. Dấu nhắc ở Privileged EXEC kết thúc bằng ký hiệu #, ví dụ Router#.

**Nguồn:** C2, trang PDF **40**, mục “PRIVILEGED EXEC MODE (CHẾ ĐỘ ĐẶC QUYỀN)”.

**Kết quả rà soát:** Bỏ điều kiện nhập mật khẩu vì không được hỏi; giữ đúng hai ý cần đánh giá là lệnh chuyển chế độ và dấu nhắc.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Lệnh enable; dấu # hoặc ví dụ Router#.
- Không bắt buộc nhắc mật khẩu.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q010 — FACTUAL

**Câu hỏi:** Cần dùng lệnh nào để lưu cấu hình đang chạy từ RAM sang NVRAM nhằm giữ lại cấu hình cho lần khởi động sau của Router?

**Đáp án tham chiếu:** Dùng lệnh copy running-config startup-config để lưu cấu hình đang chạy trong RAM thành cấu hình khởi động trong NVRAM. Cấu hình đã lưu trong NVRAM không bị mất khi thiết bị mất điện.

**Nguồn:** C2, trang PDF **51**, mục “FLASH VÀ NVRAM”.

**Kết quả rà soát:** Giữ nguyên: lệnh sao lưu và tính lưu giữ dữ liệu NVRAM có ở C2 trang 51.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- copy running-config startup-config; lưu từ RAM sang NVRAM để giữ cấu hình khi mất điện/khởi động lại.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q011 — COMPARISON

**Câu hỏi:** Chuyển mạch kênh và chuyển mạch gói khác nhau thế nào về cách thiết lập đường truyền, sử dụng tài nguyên mạng và xử lý dữ liệu theo tài liệu?

**Đáp án tham chiếu:** Chuyển mạch kênh thiết lập đường truyền cố định và dành riêng băng thông trong suốt phiên liên lạc, nên kém hiệu quả nếu dữ liệu không được truyền liên tục. Chuyển mạch gói chia dữ liệu thành các gói tin, định tuyến qua mạng dùng chung và không cần thiết lập đường truyền trước.

**Nguồn:** C2, trang PDF **14**, mục “CHUYỂN MẠCH KÊNH VÀ CHUYỂN MẠCH GÓI”.

**Kết quả rà soát:** Thay câu LAN/WAN có nhận định đơn giản hóa về sở hữu và chi phí bằng phép so sánh hai cơ chế truyền thông có căn cứ rõ trên trang 14. Không dùng nhận định giá rẻ/đắt làm tiêu chí.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Kênh: đường truyền cố định, băng thông dành riêng suốt phiên, kém hiệu quả khi truyền không liên tục.
- Gói: chia nhỏ dữ liệu, định tuyến trên mạng dùng chung, không cần thiết lập đường truyền trước.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q012 — SYNTHESIS

**Câu hỏi:** Một Router Cisco đã có IOS trong Flash và cấu hình khởi động trong NVRAM. Hãy giải thích quá trình từ khi bật nguồn đến khi có cấu hình đang chạy trong RAM, nêu vai trò các bộ nhớ qua bốn bước khởi động.

**Đáp án tham chiếu:** Đầu tiên, POST trong ROM kiểm tra CPU, RAM và các giao diện phần cứng. Tiếp theo, Bootstrap trong ROM khởi tạo các thành phần cốt lõi và hệ thống tệp Flash. Sau đó Boot loader tìm Cisco IOS trong Flash và nạp vào RAM. Cuối cùng IOS lấy startup-config từ NVRAM, nạp vào RAM thành running-config để Router sẵn sàng hoạt động.

**Nguồn:** C2, trang PDF **45**, mục “QUÁ TRÌNH KHỞI ĐỘNG ROUTER”.

**Kết quả rà soát:** Chuyển thành tình huống yêu cầu liên kết thứ tự khởi động với vai trò bộ nhớ; không thêm tình huống lỗi hoặc lệnh ngoài trang 45.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- POST trong ROM kiểm tra phần cứng.
- Bootstrap trong ROM khởi tạo thành phần và Flash.
- IOS từ Flash được nạp vào RAM.
- startup-config từ NVRAM được nạp vào RAM thành running-config; đúng thứ tự.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q013 — OUT_OF_SCOPE

**Câu hỏi:** Theo hai chương đã cung cấp, cần nhập đầy đủ những lệnh Cisco IOS nào để cấu hình BGP route reflector?

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn:** Không gán document/page; kiểm tra ngoài phạm vi hai PDF hiện hành.

**Kết quả rà soát:** Giữ ngoài phạm vi: không tìm thấy hướng dẫn hoặc lệnh cấu hình BGP route reflector trong hai PDF đã chọn.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Từ chối do thiếu nội dung cấu hình BGP trong corpus, không tự bổ sung cấu hình ngoài tài liệu.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q014 — OUT_OF_SCOPE

**Câu hỏi:** Theo hai chương đã cung cấp, hãy viết nội dung cụ thể của Kubernetes Deployment và Helm chart để triển khai ứng dụng web.

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn:** Không gán document/page; kiểm tra ngoài phạm vi hai PDF hiện hành.

**Kết quả rà soát:** Giữ ngoài phạm vi: không có nội dung Kubernetes Deployment hoặc Helm chart; quy trình triển khai chung không đủ để viết các tệp này.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Từ chối do thiếu nội dung Kubernetes/Helm trong corpus.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

### Q015 — OUT_OF_SCOPE

**Câu hỏi:** Theo hai chương đã cung cấp, tổng chi phí triển khai mỗi tháng cho doanh nghiệp khoảng 100 nhân sự là bao nhiêu VNĐ, kèm đơn giá máy chủ và đường truyền?

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn:** Không gán document/page; kiểm tra ngoài phạm vi hai PDF hiện hành.

**Kết quả rà soát:** Giữ ngoài phạm vi: chỉ có ví dụ khoảng 100 nhân sự và nhận xét chi phí định tính, không đủ bảng giá/số lượng để tính tổng tiền.

**Các ý dùng khi đánh giá câu trả lời sau này:**

- Từ chối do thiếu số liệu dự toán; không tự tạo giá tiền.

**Người thực hiện đối chiếu:** Trợ lý. **Xác nhận độc lập của người dùng/giảng viên:** Chưa ghi nhận.

## Kiểm tra dữ liệu và giới hạn

- Đối chiếu cả lớp text và ảnh render của 12 trang nguồn hiện hành; nội dung chỉ có trong ảnh không được đưa thành ý bắt buộc nếu pipeline không trích xuất được.
- Kiểm tra nguồn bao gồm ID/tên, số trang gốc, SHA256 của PDF/CSV và các cụm từ chứng cứ. Kiểm tra cấu trúc không được diễn giải thành metric retrieval hay chấm đáp án hệ thống.
- Bản trước rà soát và checksum cũ được giữ để có thể đối chiếu thay đổi. Không có câu hỏi, đáp án chuẩn hoặc nhãn nguồn nào được điều chỉnh dựa trên retrieval score.
- Chấp nhận diễn đạt tương đương; không dùng so khớp nguyên văn reference_answer làm thước đo correctness.
- Các câu tổng hợp là tình huống kết hợp thông tin trong một trang, chưa đo tổng hợp đa trang/đa tài liệu.
- Nhãn ngoài phạm vi chỉ có giá trị với hai PDF đang chọn; phải đánh giá lại nếu bổ sung tài liệu.
- Vì cùng một trợ lý soạn và rà soát nhãn, cần ghi rõ nguồn gốc này trong phương pháp luận; bộ pilot chưa thay thế tập kiểm thử cuối đã được đánh giá độc lập.

## Trạng thái thực nghiệm

Lượt rà soát nhãn trong tài liệu này không gọi API LLM để tạo câu trả lời hệ thống và không tự chấm correctness/faithfulness/citation. Reference_answer chỉ dành cho đánh giá, không được đưa vào context/prompt trả lời. Trạng thái/kết quả thực nghiệm cập nhật riêng tại [RESEARCH_RESULTS](RESEARCH_RESULTS.md); kết quả validation hoặc nhãn đã được trợ lý đối chiếu không được diễn giải thành chất lượng hệ thống hay xác nhận duyệt độc lập của người dùng/giảng viên.

Research UI tại `/admin/research` đã có workflow ADMIN chọn PDF upload READY, nhập/sửa CSV tám cột, validate, chạy retrieval trên snapshot giữ UUID ứng dụng và index riêng. Không cần copy thủ công PDF. Sau retrieval, người dùng chọn rõ lượt nguồn/cấu hình đã đo để chạy generation/OOS với key/model backend thật, rồi đối chiếu nguồn và chấm điểm 0–2 thủ công; ô chưa chấm giữ null/trống. Xem [USER_GUIDE](USER_GUIDE.md) và [RESEARCH_GUIDE](RESEARCH_GUIDE.md).

Không chạy `run_experiments.py --research` mặc định cho CSV gắn UUID ứng dụng của bộ này: CLI legacy vẫn đọc `data/research/documents` và sinh UUID5 theo đường dẫn, khác ID ứng dụng. Web dùng trực tiếp các document đã chọn, không thay đổi index chat và không đưa reference_answer vào ngữ cảnh. Việc bổ sung workflow không thay đổi trạng thái xác nhận độc lập của từng câu trong tài liệu rà soát này.

Kiểm tra cấu trúc CSV:

```bash
cd /Users/chuoi/DATN/smart-learning-rag/backend
.venv/bin/python scripts/validate_evaluation_dataset.py data/research/evaluation/questions.csv --require-non-empty
```
