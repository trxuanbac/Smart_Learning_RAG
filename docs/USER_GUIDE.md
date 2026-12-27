# Hướng dẫn sử dụng

Ứng dụng dùng tại địa chỉ frontend do người vận hành cung cấp; môi trường local mặc định là `http://127.0.0.1:5173`. Cách cài đặt và chạy dịch vụ ở [RUNBOOK](RUNBOOK.md); người vận hành xem [sao lưu và khôi phục](BACKUP_RESTORE.md) để bảo vệ dữ liệu. Không đưa API key vào trình duyệt hoặc file CSV.

Các công cụ mới: duyệt nhãn, so sánh retrieval, hạn mức và vận hành. ADMIN có mục **Vận hành**; mọi tài khoản có phần **Hạn mức sử dụng**. Phần duyệt và báo cáo so sánh nằm trong **Nghiên cứu RAG**.

Giao diện không gian học tập nhóm điều hướng theo vai trò và hiển thị vị trí hiện tại ở thanh trên. Từ **Tổng quan**, nút **Hỏi giáo trình** của sinh viên (hoặc **Hỏi mới** ở khung hỏi đáp của giảng viên) mở ngay phần chọn nguồn; thư viện và lịch sử gom tìm kiếm/bộ lọc với danh sách. Trên điện thoại, vuốt thanh điều hướng ngang để xem thêm mục; PDF chuyển thành các hàng dọc dễ đọc và thao tác.

Bấm **Thu gọn thanh bên** cạnh chữ **RAG** ở đầu thanh điều hướng để dành thêm chỗ cho nội dung. Khi thu gọn, các biểu tượng mục vẫn hiện và chuyển trang được; di chuột lên biểu tượng để xem tên. Avatar vẫn mở menu tài khoản, trợ giúp và đăng xuất. Bấm **Mở rộng thanh bên** ngay dưới logo để hiện lại tên các mục. Thao tác giữ nguyên trang và nội dung đang nhập; trạng thái thu gọn được giữ khi chuyển trang trong cùng không gian, và trở về mở rộng khi tải lại ứng dụng.

Trong màn hình hỏi đáp trên điện thoại, khung chat tự tăng chiều cao sau khi thu gọn thanh bên thành cột biểu tượng. Câu hỏi đang soạn và đoạn tham chiếu đang mở vẫn được giữ để tiếp tục đọc hoặc nhập.

## Theo dõi kết quả theo vai trò

- **Sinh viên** — Sau khi làm bài, mở **Vị trí cần đọc lại** để xem tên tài liệu và trang PDF hoặc đoạn Word ứng với các câu sai hoặc bỏ trống. Ký hiệu ×2 nghĩa là có hai câu cùng trỏ đến vị trí đó. Các vị trí có nhiều câu cần ôn nhất nằm đầu danh sách. Chọn **Ôn riêng** để làm lại các câu này.
- **Giảng viên** — Mở kết quả bộ ôn tập và chọn nhóm lớp. Nếu có câu dưới ngưỡng, bật **Chỉ hiện câu có dưới 50% trả lời đúng** để xem những câu cần giảng lại. Câu chưa có tỉ lệ đúng không được tính. Các thống kê chung vẫn áp dụng cho cả nhóm. Đổi nhóm sẽ tắt bộ lọc.
- **Quản trị viên** — Trên trang tổng quan, chọn **Làm mới thống kê** để tải lại số liệu, hoạt động và nhật ký. Nếu dữ liệu sử dụng môn học bị lỗi, mục **Cần chú ý** sẽ hiển thị lỗi và cho phép thử lại.

## Tài khoản và tài liệu

Các chức năng mới được mô tả tại nâng cấp không gian học tập: **Tài khoản** để sửa họ tên/đổi mật khẩu, tìm kiếm và phân trang tài liệu/hội thoại, menu đổi tên/xuất lịch sử, sao chép câu trả lời, khung PDF đối chiếu và chọn khoảng trang để tóm tắt. **Quên mật khẩu** hiện chưa gửi được thư vì chủ dự án chưa có SMTP; [hướng dẫn cấu hình riêng](ACCOUNT_RECOVERY_SETUP.md).

Đăng nhập bằng tài khoản đã được cấp. Đăng ký công khai tạo tài khoản `STUDENT`; `ADMIN` quản lý vai trò và trạng thái tài khoản. Tài khoản development do seed tạo dùng mật khẩu `DEV_SEED_PASSWORD` đã cấu hình, không có mật khẩu mặc định chung.

Bình thường chỉ hiện avatar, tên và vai trò ở vùng hồ sơ. **Bấm vào tên hoặc avatar** mới mở menu nhỏ gồm **Tài khoản**, **Trợ giúp** và **Đăng xuất**. Không có mục Tài khoản riêng trong thanh điều hướng chính. Menu neo phía trên vùng hồ sơ, tự đổi vị trí nếu không đủ chỗ trên điện thoại; nhấn **Esc**, bấm ra ngoài hoặc bấm lại vùng tên để đóng.

Chọn **Tài khoản** để mở hộp **Cài đặt** ngay trên màn hình đang dùng. Ba mục **Hồ sơ**, **Bảo mật**, **Mức sử dụng** tách riêng nội dung; chuyển mục vẫn giữ bản nháp chưa lưu. Trong Hồ sơ, chọn **Chỉnh sửa** cạnh tên để nhập tên mới rồi **Lưu thay đổi**, hoặc **Hủy** để giữ tên cũ. Email và vai trò chỉ đọc. Đóng bằng nút **×** hoặc **Esc** để quay lại công việc. Các URL tài khoản cũ vẫn mở được trực tiếp.

**Bảo mật** hiển thị phương thức đăng nhập thực tế. Người chỉ đăng nhập Google thấy liên kết quản lý tài khoản Google; không có biểu mẫu đặt mật khẩu riêng. Người đã có mật khẩu chọn **Đổi mật khẩu** mới mở các trường nhập; đổi thành công sẽ kết thúc các phiên đăng nhập hiện tại. Khôi phục mật khẩu qua email chỉ xuất hiện theo khả năng máy chủ thực sự cung cấp.

**Mức sử dụng** tách lượt hỏi/tóm tắt trong ngày với số PDF/dung lượng đã lưu, hiển thị số đã dùng và còn lại từ máy chủ. **Làm mới** chỉ đọc lại số liệu, không tăng hoặc đổi giới hạn. Mở **Cách tính lượt và dung lượng** để xem quy tắc tính yêu cầu lỗi/bị dừng và thời điểm đặt lại; thời gian ngắn phía trên dùng múi giờ thiết bị.

**Trợ giúp** vẫn mở hướng dẫn ngay trong menu nhỏ, có nút quay lại và mở thư viện. Chọn **Đăng xuất** sẽ đóng menu và mở hộp **Đăng xuất tài khoản?** giữa màn hình, có nền tối như hộp xác nhận xóa hội thoại. Nút **Hủy** được chọn trước. Bấm **Hủy**, phím **Esc** hoặc nền tối sẽ đóng hộp, giữ phiên và trả focus về avatar; chỉ bấm **Đăng xuất** trong hộp xác nhận mới kết thúc phiên và trở về trang đăng nhập. Áp dụng cho cả ba vai trò và thanh bên thu gọn.

Tại mục **Tài liệu**, chọn **Tải tài liệu lên**, chọn PDF và phạm vi chia sẻ rồi
chọn **Lưu tài liệu**. Mặc định máy chủ lưu PDF trước, sau đó xử lý nền lần lượt.
Thông báo đã lưu PDF xác nhận tệp đã được nhận; cần chờ trạng thái `READY` trước
khi hỏi đáp hoặc chọn tài liệu làm nguồn nghiên cứu.

Có thể chọn nhiều PDF, DOC, DOCX (tối đa 20 tệp mỗi đợt), thêm/bỏ tệp rồi tải tuần tự bằng một lần bấm **Lưu … tài liệu**. Kết quả hiển thị riêng; chỉ thử lại tệp bị từ chối, không gửi lại tệp đã lưu. Word giữ nguyên tệp gốc, đọc trực tiếp văn bản/bảng và trích dẫn theo Đoạn; tải xuống trả DOC/DOCX ban đầu. Word đã được bản trước chuyển thành PDF cần tải lại tệp Word gốc. Nếu hàng ghi **Chưa xác nhận**, kiểm tra/làm mới thư viện trước khi chọn lại để tránh trùng. Xem hướng dẫn và cấu hình.

Nếu cùng tên tệp và nội dung đã có trong chính tài khoản/phạm vi đang chọn, hệ thống hiển thị **Đã có trong thư viện**, giữ ID, tên gốc, trạng thái và hạn mức. Tài liệu đang lỗi vẫn cần bấm Thử lại riêng. Khi bật OCR, chữ trong ảnh raster DOCX có thể được đọc; ảnh trong DOC chưa được hỗ trợ. Word mới lưu snapshot đoạn khi lập chỉ mục để trích dẫn mở đúng vị trí sau nâng cấp; Word cũ giữ cách đọc native-only ban đầu.

Dưới câu trả lời đã lưu, dùng 👍/👎 để gửi phản hồi. Với 👎, có thể chọn lý do, thêm ghi chú tối đa1.000 ký tự rồi gửi; mở lại để sửa hoặc gỡ. Trạng thái lỗi không có nghĩa đã lưu. Đây là ý kiến của bạn, không tự xác nhận câu trả lời đúng/sai theo chuyên môn và không sửa đáp án chuẩn trong bộ nghiên cứu. Xem hướng dẫn hoàn thiện.

| Trạng thái | Ý nghĩa và thao tác |
| --- | --- |
| `UPLOADED` | Đã lưu PDF, đang chờ xử lý (`QUEUED`). |
| `PROCESSING` | Máy chủ đang xử lý; danh sách hiển thị công đoạn và số lần xử lý. |
| `READY` | Xử lý hoàn tất, có thể dùng trong phạm vi quyền truy cập. |
| `FAILED` | Chưa dùng được; đọc thông báo và sửa nguyên nhân trước khi thử lại. |

Công đoạn có thể gồm dọn dữ liệu xử lý dở, đọc PDF, nhận dạng OCR khi được bật,
chuẩn hóa văn bản, chia đoạn, tạo vector và lưu dữ liệu tìm kiếm. Đây là công đoạn
thực tế, không phải phần trăm hoàn thành hoặc thời gian còn lại. Số **Lần xử lý**
tăng khi máy chủ bắt đầu mỗi lần xử lý, kể cả lần phục hồi sau gián đoạn.

Danh sách tự cập nhật khoảng hai giây một lần khi còn tài liệu chờ/đang xử lý và
tab đang hiển thị. Khi tab bị ẩn, trình duyệt tạm ngừng cập nhật; máy chủ vẫn tiếp
tục xử lý. Đóng tab không hủy việc xử lý. Có thể mở lại trang hoặc dùng nút
**Làm mới tài liệu**; giữ nguyên bộ lọc trạng thái có thể khiến tài liệu biến mất
khỏi danh sách khi chuyển sang trạng thái khác. Nếu cập nhật tiến độ lỗi tạm
thời, danh sách giữ dữ liệu đã nhận và tự thử cập nhật lại.

Chỉ người tải hoặc ADMIN thấy nút **Thử xử lý lại** cho tài liệu `FAILED`. Thao
tác này xếp lại chính PDF đã lưu, giữ nguyên tài liệu và quyền chia sẻ; không cần
upload bản trùng. Nút không dùng để xử lý lại tài liệu `READY`. Sau khi backend
khởi động lại, tài liệu chờ/đang xử lý được tiếp tục từ PDF gốc sau khi dọn dữ liệu
dở; `FAILED` vẫn cần yêu cầu thử lại. Khi thiếu PDF gốc, cần upload lại tệp. Nếu
thử lại hoặc xóa báo tài liệu đang được xử lý, chờ rồi cập nhật trạng thái.

PDF scan hoặc phần chữ trong ảnh có thể được nhận dạng khi người vận hành đã cài
tài nguyên Việt/Anh và bật OCR cục bộ theo [OCR_SETUP](OCR_SETUP.md). OCR mặc định
tắt; khi tắt, PDF cần có lớp text. Cấu hình OCR được dùng khi bắt đầu xử lý upload
hoặc thử lại tài liệu `FAILED`; bật OCR không tự xử lý lại tài liệu cũ. Kiểm tra
lại dấu, số và bố cục ở PDF vì OCR có thể nhận sai và không hiểu quan hệ trong sơ
đồ.

| Vai trò | Phạm vi tải tài liệu | Nghiên cứu RAG |
| --- | --- | --- |
| STUDENT | PRIVATE | Không được truy cập |
| LECTURER | PRIVATE hoặc SUBJECT có môn học | Không được truy cập |
| ADMIN | PRIVATE, SUBJECT hoặc PUBLIC | Được truy cập |

PRIVATE chỉ người tải và ADMIN đọc được. SUBJECT/PUBLIC vẫn yêu cầu đăng nhập. ADMIN quản lý ngành, môn học và người dùng; hội thoại chỉ chủ sở hữu được đọc.

Khi hỏi đáp, chọn tài liệu hoặc môn phù hợp rồi gửi câu hỏi. Mở nguồn trả về để đối chiếu tên PDF, trang và đoạn trích. Nếu không đủ ngữ cảnh, hệ thống có thể từ chối. Với câu tiếp nối như “Nó có ưu điểm gì?”, hệ thống có thể dùng tối đa ba câu hỏi gần nhất của bạn trong cùng hội thoại để bổ sung chủ đề, trong giới hạn 2.000 ký tự mặc định. Cơ chế dùng quy tắc xác định, không giải quyết mọi tham chiếu mơ hồ; hãy nêu lại tên chủ đề khi cần. Câu hỏi gốc vẫn được lưu; câu trả lời cũ của trợ lý không được dùng làm bằng chứng tài liệu. Chat thật cần LLM/API key hợp lệ trên backend.

Trong **Hội thoại mới**, dùng **Tìm nguồn hỏi đáp** để lọc tên hoặc mã môn học, tên PDF; có thể gõ không dấu. Các PDF cùng tên được phân biệt bằng thông tin môn học/phạm vi có sẵn. Tìm kiếm giữ nguyên nguồn và tên hội thoại đã chọn; nếu nguồn đã chọn nằm ngoài bộ lọc, giao diện giải thích rõ và vẫn dùng đúng nguồn đó khi tạo. Nhấn Enter trong ô tìm kiếm chỉ phục vụ tìm nguồn, không tạo hội thoại.

PDF tiếng Anh có thể dùng trực tiếp. Chọn **Ngôn ngữ trả lời → Tiếng Việt / English** trước khi gửi để yêu cầu diễn đạt bằng ngôn ngữ mong muốn; câu hỏi có thể bằng Việt hoặc Anh. Lựa chọn cũng áp dụng cho nút tóm tắt và tóm tắt theo trang, không sửa tên PDF, đoạn trích hay trang nguồn. Đổi lựa chọn không tự dịch câu trả lời cũ; chọn tiếng Việt rồi gửi lại câu hỏi nếu muốn nhận bản trả lời tiếng Việt. Mỗi lần gửi dùng hạn mức thông thường. Mặc định tiếng Việt, đặt lại khi mở hội thoại khác hoặc tải lại trang. Xem hướng dẫn chi tiết.

Các nút gợi ý trong hội thoại trống chỉ điền câu hỏi vào ô soạn và đưa con trỏ tới đó. Bạn có thể thêm chủ đề hoặc chỉnh lại trước khi bấm **Gửi câu hỏi**. Nếu đã có bản nháp, gợi ý được thêm ở dòng mới thay vì thay thế nội dung đang nhập.

Câu hỏi chưa gửi được giữ riêng theo tài khoản và hội thoại trong tab hiện tại, kể cả khi đổi hội thoại hoặc tải lại trang. Bản nháp có thời hạn khôi phục 24 giờ, tối đa 20 hội thoại gần nhất và 10.000 ký tự mỗi câu; không đồng bộ sang thiết bị khác. Gửi thành công hoặc xóa hết ô nhập sẽ bỏ bản nháp đó. Đăng xuất, hết phiên hoặc thay phiên đăng nhập xóa các bản nháp trong tab. Khi trình duyệt không cho lưu, ô nhập vẫn dùng được nhưng bản nháp không được khôi phục sau khi rời trang. Nút **Tóm tắt tài liệu** vẫn thực hiện yêu cầu tóm tắt khi bấm và giữ câu hỏi khác đang soạn.

Trong lúc nhận câu trả lời, khung chat chỉ tự theo nội dung khi bạn đang ở gần cuối. Cuộn lên hoặc mở nguồn để đọc sẽ giữ vị trí đang xem. Bấm **Xuống tin mới** để về cuối và tiếp tục theo câu trả lời; thao tác chỉ cuộn vùng hội thoại.

Với Gemini và streaming được bật, câu trả lời xuất hiện dần cùng trạng thái tìm
kiếm, nhận trả lời và lưu. Phần **Bản tạm** chỉ là văn bản đang nhận,
chưa có Markdown hoặc liên kết nguồn để mở; kết quả hoàn tất mới hiển thị định
dạng và nguồn đã kiểm tra. Provider không hỗ trợ streaming trả kết quả một lần.
Nút **Dừng trả lời** dừng nhận và kiểm tra lại lịch sử trên server. Khi mất kết
nối, server có thể đã lưu xong; hãy đợi đối chiếu lịch sử trước khi gửi lại.
Câu hỏi được giữ để thử lại, và bản tạm bị loại bỏ khi lượt không hoàn tất.

Chọn **Tóm tắt tài liệu** bên trên ô nhập để tổng hợp nội dung trong phạm vi hội
thoại hiện tại. Hội thoại theo môn dùng các PDF READY được phép chia sẻ trong
môn; hội thoại theo tài liệu dùng đúng PDF đã chọn. Bản tóm tắt ghi rõ phạm vi văn
bản đã lập chỉ mục và trình bày từng tài liệu; chữ OCR chỉ có trong phạm vi khi
upload đã được xử lý thành công. Nội dung ảnh hoặc phần chưa nhận dạng có thể
còn thiếu. Nếu phạm vi vượt giới hạn xử lý, chọn ít tài liệu hơn.

Câu trả lời của trợ lý hiển thị tiêu đề, danh sách, bảng và mã. Bấm trích dẫn ngay
trong câu trả lời để mở PDF đúng trang bằng quyền truy cập hiện tại. Nguồn gắn với
chunk ID nên vẫn mở đúng sau khi tải lại lịch sử; nguồn bị xóa không được thay bằng
nguồn khác. Ba thẻ nguồn đầu được hiển thị trước; chọn **Xem tất cả … nguồn** để mở
rộng. Điểm tương đồng không phải xác suất câu trả lời đúng. Các câu trả lời cũ
không được tự sinh lại sau nâng cấp.

**Nguồn được trích dẫn** nghĩa là mọi nguồn trả về đều được câu trả lời dẫn rõ
bằng liên kết hợp lệ (`CITED`). **Tài liệu được truy xuất** là ngữ cảnh được trả
về nhưng chưa đáp ứng điều kiện đó (`RETRIEVED_ONLY`); không có nguồn là
`NO_SOURCES`. Các trạng thái kiểm tra cấu trúc, không xác nhận nguồn hỗ trợ từng
khẳng định. Nếu người vận hành bật `RAG_REQUIRE_CITATIONS`, câu trả lời QA có nội
dung mà thiếu citation rõ sẽ bị từ chối; mặc định tùy chọn này tắt để tương thích
luồng cũ. Thẻ nguồn sắp theo cosine để đối chiếu, kể cả khi retrieval đã bật
kết hợp vector/BM25; thứ tự thẻ không phải thứ tự retrieval gốc.

Chi tiết kỹ thuật xem tại [RAG_PIPELINE](RAG_PIPELINE.md) và [OCR_SETUP](OCR_SETUP.md).
Kết quả retrieval V1 đã công bố thuộc phiên bản trước nâng cấp trên corpus chưa
OCR. V2 chưa đo và chưa được con người duyệt độc lập; các tính năng mới chưa có
số liệu chứng minh cải thiện nghiên cứu. Đợt nâng cấp không chạy thêm Gemini
generation/OOS.

## Chuẩn bị nghiên cứu trên web

Đăng nhập ADMIN và mở **Nghiên cứu RAG** tại `/admin/research`. Trang này dùng các PDF `READY` đã upload trong ứng dụng; không cần copy file vào `data/research/documents`, đổi tên vật lý hoặc gõ UUID thủ công.

1. Trong **Bộ dữ liệu & tài liệu nguồn**, mở **Tạo bộ dữ liệu mới**.
2. Đặt tên và chọn từ 1 đến 20 PDF. Đối chiếu tên, môn học, số trang và người tải khi tên file trùng nhau.
3. Chọn **Tạo bộ dữ liệu**. Tập tài liệu gắn với bộ dữ liệu đó; tạo bộ mới nếu cần đổi corpus.
4. Thêm câu hỏi trong editor hoặc dùng **Nhập CSV tám cột** → **Nhập câu hỏi**. Import thay thế các câu đã lưu, nên tải CSV hiện tại trước nếu cần giữ bản cũ.

CSV phải là UTF-8 có hoặc không BOM, phân cách bằng dấu phẩy, tối đa 5 MB và 1000 câu. Đúng tám cột sau; không dùng cột `expected_answer`:

```csv
question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes
```

Nhập nhãn dựa trên PDF thật. `question_id` duy nhất; `question` và `reference_answer` không được trống. Loại câu gồm `FACTUAL`, `DEFINITION`, `COMPARISON`, `SYNTHESIS`, `OUT_OF_SCOPE`.

Với câu trong phạm vi, chọn **Nguồn câu hỏi** trong danh sách; editor điền UUID và tên gốc. Điền số trang PDF gốc bắt đầu từ 1, kể cả trang trống mà pipeline không trích xuất. Khi CSV thiếu UUID, hệ thống chỉ tự nối nguồn nếu tên gốc khớp chính xác và duy nhất trong các PDF đã chọn. Tên trùng phải chọn nguồn rõ ràng; UUID đã điền nhưng sai không được thay âm thầm.

Với `OUT_OF_SCOPE`, có thể để trống ID/tên/trang; vẫn cần đáp án tham chiếu mô tả cách từ chối. Giữ các câu này ngoài phạm vi corpus đang chọn, không dựa vào kiến thức chung của LLM.

Lưu thay đổi rồi kiểm tra phần validation. CSV sai cấu trúc bị từ chối; các dòng đọc được nhưng sai nhãn được giữ để sửa theo lỗi dòng/trường. Chỉ chạy khi bộ dữ liệu hợp lệ. Kiểm tra này xác minh cấu trúc, nguồn và giới hạn trang; việc người dùng/giảng viên duyệt nội dung đáp án vẫn cần thực hiện riêng.

Lưu thay đổi hoặc import làm tăng phiên bản bộ dữ liệu. Kiểm tra lại dữ liệu không đổi giữ nguyên phiên bản; thay đổi tình trạng nguồn/validation có thể tạo phiên bản mới. Nếu phiên bản thay đổi sau retrieval, cần chạy retrieval mới để làm lượt nguồn cho generation/OOS.

## Chạy và đọc kết quả

Trong **Chạy đánh giá**, chọn **Truy xuất**, đánh dấu cấu hình cần so sánh rồi chọn **Bắt đầu đánh giá**. Retrieval dùng embedding và Chroma, không cần Gemini/OpenAI key. Lần đầu có thể cần tải model embedding theo cấu hình backend.

Lượt chạy đi qua **Đang chờ**, **Đang chạy**, rồi **Hoàn thành** hoặc **Thất bại**. Có thể tải lại trang và chọn lại trong **Lịch sử đánh giá**. Một bộ dữ liệu chỉ có một lượt đang chờ/chạy; backend xử lý các job nghiên cứu nối tiếp.

Kết quả **So sánh cấu hình truy xuất** hiển thị Hit@1/3/5, MRR và latency. Match đòi hỏi đúng UUID tài liệu **và** trang. `OUT_OF_SCOPE` không vào mẫu số Hit/MRR nhưng vẫn được tính latency. Với Top K = 3, Hit@5 hiển thị **Chưa đo**, để trống trong CSV/null trong JSON, và cấu hình đó không tham gia xếp hạng chính theo Hit@5. MRR có cutoff là Top K của từng cấu hình. Giá trị 0 là đã đo và không đạt; **Chưa đo** không có nghĩa là 0.

Xếp hạng dùng Hit@5, MRR, Hit@1 giảm dần rồi latency tăng dần. Kết quả đứng đầu chỉ là quan sát trên bộ dữ liệu hiện có; hệ thống không tự chọn cấu hình generation hoặc đổi cấu hình RAG đang phục vụ chat.

## Generation, nguồn trích dẫn và câu ngoài phạm vi

Để dùng Gemini, người vận hành đặt `LLM_PROVIDER=gemini`, `GEMINI_API_KEY` hợp lệ và `LLM_MODEL_NAME` phù hợp trong `backend/.env`, rồi khởi động lại backend theo [GEMINI_SETUP](GEMINI_SETUP.md). Provider mặc định `openai` dùng `OPENAI_API_KEY` riêng. Khi thiếu key của provider đã chọn, generation/OOS không thể chạy thật; retrieval vẫn dùng được. Phải chọn cấu hình rõ ràng trước khi chạy, và không có kết quả hay câu trả lời giả thay cho bước còn thiếu.

1. Chọn **Sinh câu trả lời** hoặc **Ngoài phạm vi**.
2. Chọn **Lượt truy xuất nguồn** đã hoàn thành và cùng phiên bản bộ dữ liệu hiện tại.
3. Chọn **Cấu hình đã đo** trong lượt đó. Ngưỡng tương đồng có thể để trống để dùng mặc định server hoặc nhập rõ từ −1 đến 1.
4. Chọn **Bắt đầu đánh giá**. Bước này có thể gọi dịch vụ LLM và phát sinh chi phí; dùng nguồn snapshot của lượt retrieval đã chọn.

Generation đánh giá các câu trong phạm vi, giữ câu trả lời thực tế, đáp án tham chiếu và evidence. Phần **Bằng chứng nguồn từ bản chụp của lượt chạy** cho xem trang nguồn, tải PDF và đọc đoạn tham chiếu thực tế. PDF được mở là bản chụp của run, giữ nguyên UUID, tên gốc và nội dung dùng khi đo.

Tỷ lệ đúng tài liệu kiểm tra có source nào đúng UUID; tỷ lệ đúng trang kiểm tra đúng UUID + trang. Không có source được tính là sai. Hai tỷ lệ tự động này không chứng minh toàn bộ câu trả lời bám sát nội dung; cần chấm thủ công.

OOS chỉ đo câu `OUT_OF_SCOPE`. Từ chối đúng theo rule hiện tại là câu trả lời sau trim bằng chính xác: **Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.** Cách từ chối diễn đạt khác không được tự suy đoán là đúng. Khi không có chunk sau ngưỡng, điểm tương đồng lớn nhất là null; khi không gọi LLM, thời gian LLM là null.

## Chấm điểm, biểu đồ và tải file

Chỉ lượt **Sinh câu trả lời** đã hoàn thành có **Chấm điểm thủ công**. Đọc câu hỏi, đáp án tham chiếu, câu trả lời thực tế và PDF/trang nguồn trước khi chấm.

| Tiêu chí | 0 | 1 | 2 |
| --- | --- | --- | --- |
| Độ đúng | Sai | Đúng một phần | Đúng đầy đủ |
| Bám sát nguồn | Có khẳng định không được nguồn hỗ trợ | Phần lớn bám nguồn | Hoàn toàn bám nguồn |
| Trích dẫn | Nguồn sai | Một phần đúng | Nguồn đúng |

Chọn **Chưa chấm** nếu chưa kết luận; giá trị này là null/ô CSV trống và không tính vào trung bình. Mỗi tiêu chí có mẫu số riêng. Thêm ghi chú rồi lưu; không sửa đáp án tham chiếu hoặc câu trả lời đã sinh trong phần chấm. Nếu điểm bị người khác thay đổi, tải lại trước khi lưu tiếp.

**Biểu đồ từ kết quả đã lưu** chỉ xuất hiện khi đã có dữ liệu tương ứng. Biểu đồ correctness cần ít nhất một điểm correctness thật. Chưa có generation, OOS hoặc điểm thủ công thì phần đó để chưa đo, không dựng chart bằng 0.

Trong **Tải dữ liệu và biểu đồ**, chọn file được liệt kê: CSV kết quả/điểm, JSON summary hoặc PNG. Tải bộ câu hỏi bằng nút xuất CSV ở editor. Download cần quyền ADMIN và kiểm tra allowlist; không có public static URL cho storage nghiên cứu hoặc đường dẫn tùy ý. Không chia sẻ PDF/đáp án/đoạn trích riêng tư ra ngoài phạm vi được phép.

## Khi có lỗi

| Tình huống | Cách xử lý |
| --- | --- |
| Không thấy PDF | Kiểm tra phạm vi/môn học/bộ lọc trạng thái; dùng **Làm mới tài liệu**. Nguồn hỏi đáp/nghiên cứu cần `READY` và PDF còn tồn tại |
| PDF chờ hoặc đang xử lý | Theo dõi công đoạn; thời gian phụ thuộc PDF, OCR và tài liệu đang xếp trước. Đóng tab không hủy xử lý |
| PDF `FAILED` | Đọc thông báo; người tải/ADMIN dùng **Thử xử lý lại** sau khi sửa nguyên nhân. Thiếu PDF gốc cần upload lại; lỗi dọn dữ liệu cần người vận hành kiểm tra storage |
| Thử lại hoặc xóa báo đang xử lý | Chờ worker xử lý xong rồi làm mới trạng thái; không gửi lại liên tiếp |
| Import báo lỗi | Kiểm tra UTF-8, tám tên cột, quote và giới hạn; sửa dòng/trường được hiển thị |
| Không có lượt nguồn để generation | Lưu xong dữ liệu, chạy retrieval với phiên bản hiện tại |
| Thiếu API key | Người vận hành cấu hình key/model backend và khởi động lại; chưa có kết quả generation/OOS thật |
| Lượt FAILED | Đọc thông báo, người vận hành kiểm tra log/file/model/dịch vụ LLM; tạo lượt mới sau khi sửa |
| Chat bị dừng hoặc mất kết nối | Chờ tải lại lịch sử; nếu tải lại lỗi, dùng thao tác thử tải lại trước khi gửi câu hỏi |
| Backend bị dừng giữa xử lý PDF | Worker tiếp tục tài liệu `UPLOADED`/`PROCESSING` từ PDF gốc khi khởi động lại; không tự xử lý lại `READY` hoặc `FAILED` |
| Backend bị dừng giữa job nghiên cứu | Lượt nghiên cứu dang dở được đánh dấu FAILED khi coordinator mở lại; tạo lượt mới, không tự phát lại lời gọi trả phí |

Đóng tab không hủy job server. Job/kết quả lưu dưới `RESEARCH_STORAGE_PATH` (mặc định `backend/data/research/runtime`), cần giữ thư mục này khi triển khai hoặc sao lưu. Xem [RESEARCH_GUIDE](RESEARCH_GUIDE.md) để biết ranh giới đo lường và khác biệt với CLI.

## Bản gốc và bản trích xuất Word

Nguồn Word mở phần **Tệp Word gốc** với nút **Tải Word gốc**. Tên/đuôi/nội dung tệp tải xuống giữ nguyên; mở bằng ứng dụng soạn thảo để đối chiếu bố cục. Web chưa xác minh trang vật lý Word và không đánh số đoạn thành trang. Văn bản trích xuất chỉ tải khi mở mục riêng; lỗi trích xuất không khóa tải bản gốc. Cùng nội dung nhưng khác tên được lưu thành tài liệu riêng để giữ tên mới, có tính quota. Tệp không khớp checksum/kích thước bị chặn409 thay vì tự sửa. Xem quy tắc chi tiết.

## Quản lý tài liệu theo người tải — ADMIN

Trong Tài liệu, chọn **Dùng chung** để xem SUBJECT/PUBLIC; chọn **Riêng tư** rồi tìm người bằng tên/email để xem PRIVATE của họ. Người bị khóa vẫn hiện trong quản trị; bỏ người sở hữu quay về danh sách người. **Của tôi** dùng đúng ID admin hiện tại. Trang Người dùng có hai thao tác mở tài liệu Dùng chung và Riêng tư, không gộp sai phạm vi.

Tên/email người tải hiển thị trong danh sách; bấm tên tệp để mở chi tiết bên phải. Menu `⋯` có tải gốc, thử xử lý lại khi lỗi và xóa theo quyền. Xóa là vĩnh viễn; hộp xác nhận ghi người sở hữu và tên tệp. Tệp lỗi hoặc tải xuống không được sẽ báo lỗi, không giả vờ thành công.

Bộ lọc và trang nằm trong URL; có thể reload hoặc Back để quay lại. Ngày tải lọc theo ngày lịch Việt Nam UTC+7, gồm cả ngày đầu/cuối. Số PRIVATE/dung lượng ở header là tổng của người đó; số tài liệu phù hợp bên dưới là kết quả sau bộ lọc. Tài liệu được retry sẽ rời bộ lọc lỗi và tiếp tục được theo dõi ở ngăn chi tiết.

Xem hướng dẫn chi tiết và giới hạn. Giao diện Student/Lecturer, quyền PRIVATE, tệp gốc và quy tắc trang PDF/đoạn Word tiếp tục giữ nguyên.

## Không gian riêng theo vai trò

**Giảng viên.** Thanh bên chia hai nhóm: **Giảng dạy** (Tổng quan, Lớp của tôi, Soạn bộ ôn tập, Môn học, Tài liệu) và **Tra cứu** (hỏi đáp trên tài liệu của môn, lịch sử, sổ tay trích dẫn). **Tổng quan** mở đầu bằng bốn số liệu (môn phụ trách, câu hỏi của học viên 7 ngày, bộ ôn tập đang mở, học viên đã làm bài) và khung **Cần chú ý** xếp theo mức gấp: tài liệu xử lý lỗi, bộ sắp đến hạn trong 3 ngày, bản nháp chưa phát hành, bộ vừa hết hạn cần xem kết quả, môn chưa có bộ ôn tập hoặc chưa có tài liệu sẵn sàng; mỗi việc có nút dẫn thẳng tới chỗ xử lý. Tiếp theo là **Hoạt động của học viên**: số câu hỏi 14 ngày qua của mọi môn phụ trách theo ngày, kèm tỉ lệ câu trả lời có nguồn và tỉ lệ được đánh giá hữu ích (chỉ tính sinh viên, ẩn danh). Bên dưới là danh sách **Bộ ôn tập** (trạng thái, hạn, số học viên đã làm, nút Kết quả và Sửa). Cột bên có **7 ngày tới** (dải ngày đánh dấu hạn nộp và danh sách bộ đến hạn), **Môn phụ trách**, **Học viên đang hỏi về** (từ khóa và trang được trích nhiều) và **Hỏi đáp gần đây**. Nút **Soạn bộ ôn tập** và **Tải tài liệu lên** ở đầu trang. Mục **Lớp của tôi** mở thống kê từng môn: số câu hỏi theo ngày, trang được trích nhiều, từ khóa, câu hỏi gần đây và câu bị đánh giá chưa hữu ích. Thống kê chỉ tính tài khoản sinh viên, không hiện tên người hỏi; nội dung câu hỏi chỉ hiện khi từ ba sinh viên đã hỏi trong khoảng thời gian chọn. Ở cùng trang, giảng viên ghim tối đa 8 câu hỏi gợi ý cho môn và quản lý bộ ôn tập.

Để tạo câu hỏi cho sinh viên, bấm **Soạn bộ ôn tập** ở thanh bên hoặc trong khung bộ ôn tập của môn. Ở khung **Sinh câu hỏi từ tài liệu**, chọn tài liệu (bỏ trống để dùng mọi tài liệu của môn), chủ đề nếu cần, khoảng trang khi chọn đúng một tài liệu, số câu (5–30 mỗi lần), **Mức độ câu hỏi** (trộn các mức, ghi nhớ, hiểu hoặc vận dụng) và ngôn ngữ, rồi bấm **Sinh câu hỏi**. Trang bìa, mục lục, mục tiêu học tập và thông tin giảng viên không được dùng để ra câu hỏi. Mỗi lần sinh đọc các đoạn tài liệu chưa được hỏi và tránh các câu đã có trong danh sách, nên có thể bấm nhiều lần để có thêm câu mới; mỗi bộ tối đa 100 câu. Khi phạm vi đã được hỏi hết, hãy chọn thêm tài liệu hoặc đổi chủ đề. Mỗi câu có nút **Sửa** để chỉnh câu hỏi, bốn phương án, đáp án đúng, mức độ, giải thích và trang nguồn; mũi tên đổi thứ tự, thùng rác để xóa. **Tự viết câu hỏi** thêm câu mới, cần chọn tài liệu và trang nguồn. Trong **Thông tin bộ ôn tập**, chọn **Giao cho** cả môn hoặc một nhóm lớp, **Thời gian làm bài (phút)** nếu muốn làm như bài kiểm tra (1–180 phút) và **Hạn hoàn thành**. Đặt tên rồi bấm **Lưu bản nháp** (chỉ giảng viên của môn thấy) hoặc **Lưu và phát hành**. Nút **Sửa** trên từng bộ mở lại trình soạn; bộ đang phát hành được cập nhật cho học viên ngay khi lưu. AI có thể sai, hãy đọc lại từng câu trước khi phát hành. Câu hỏi chỉ được trích tài liệu chia sẻ của đúng môn, không dùng tài liệu riêng tư. Trong hỏi đáp, sau khi tạo câu hỏi ôn tập từ nguồn, vẫn có thể bấm **Lưu thành bộ ôn tập**. Ở **Lớp của tôi**, khung **Nhóm lớp của môn** cho tạo, đổi tên, xóa nhóm và chọn học viên của nhóm (chỉ tài khoản sinh viên được học môn). Mỗi bộ ôn tập có nút **Kết quả**: xem số học viên đã làm, điểm trung bình, số bài nộp muộn, thời gian trung bình và từng câu với tỉ lệ đúng, số học viên chọn từng phương án; sắp **Câu khó trước** và lọc theo nhóm. Kết quả tính trên lượt làm đầu tiên của mỗi học viên, không hiện tên. Nút **Xuất** tải tệp Word (đề cho học viên hoặc có đáp án) hoặc mở bản in để lưu PDF. Khi tải tài liệu, phạm vi mặc định là **Môn học** và có bộ lọc **Môn tôi phụ trách**.

**Sinh viên.** **Tổng quan** trình bày như một trang vở: tên mục nằm ở lề trái, nội dung là các dòng kẻ thay cho thẻ. Đầu trang là ngày và câu “hôm nay có N việc cần làm” (số việc được tô bút dạ), nút **Hỏi giáo trình** và liên kết **Góc ôn tập**. Mục **Hôm nay** là danh sách đánh dấu: bộ quá hạn chưa làm, bộ đến hạn trong 3 ngày, các câu đến lịch ôn lại (**Ôn ngay** mở thẳng lượt ôn), bộ mới được giao, và các bộ đã làm trong ngày được tích xanh kèm nhãn điểm (xanh từ 80%, đỏ dưới 50%); mỗi việc cần làm có nút riêng ở cuối dòng. **Tiến độ** có một hàng ô tô kín theo số bộ đã làm trên số bộ được giao, bốn con số (lượt luyện, điểm trung bình, câu đã nhớ chắc, câu hẹn ôn sau) và ba lượt gần nhất; tiếp theo là **Bộ ôn tập được giao** (chưa làm hoặc điểm cao nhất của mình, liên kết **Làm bài**/**Làm lại**), **Học tiếp** và **Môn học**. Trên màn rộng, **7 ngày tới** (khoanh hôm nay, tô ngày có hạn nộp) và **Sổ tay trích dẫn** (hai đoạn mới lưu, hoặc lời nhắc cách lưu khi chưa có) được ghim thành hai tờ giấy ở cột phải và đi theo khi cuộn; màn hẹp đưa hai tờ này xuống cuối trang. Mục **Ôn tập** có bốn số liệu tiến độ, dải ôn lại câu đến hạn, bộ lọc **Tất cả / Chưa làm / Đã làm**, điểm cao nhất của mình trên từng bộ và biểu đồ điểm các lượt gần đây; mục này liệt kê các bộ đã phát hành cho môn mình học (hoặc cho nhóm lớp của mình), kèm nhãn nhóm, thời gian làm bài và hạn. Bộ có thời gian hiện nút **Làm bài**: đồng hồ đếm ngược luôn hiện ở đầu, có thể đổi đáp án trước khi **Nộp bài**, đáp án và giải thích chỉ hiện sau khi nộp; hết giờ thì bài tự nộp, câu chưa làm tính là sai. Bài nộp sau hạn được đánh dấu **Nộp muộn**. Câu trả lời sai được hẹn ôn lại ngay, rồi sau 1, 3 và 7 ngày; khung tiến độ báo số câu đến hạn hôm nay, nút **Ôn lại ngay** mở đúng các câu đó, và câu đúng bốn lần liên tiếp được tính là đã nhớ chắc. Mục **Sổ tay trích dẫn** lưu các đoạn trích dẫn: bấm biểu tượng lưu trên thẻ nguồn trong hỏi đáp, thêm ghi chú, mở lại đúng trang hoặc xóa. Câu hỏi giảng viên ghim hiện ở đầu khung chat của môn để bấm hỏi nhanh.

**Quản trị viên.** **Tổng quan** dùng cùng bố cục với giảng viên và sinh viên: báo tài liệu xử lý lỗi và cho thử xử lý lại hàng loạt; bốn số liệu (người dùng, ngành, môn, tài liệu) bấm được để mở trang quản lý; khung **Cần chú ý** (tài khoản bị khóa, môn có tỉ lệ đánh giá hữu ích dưới 50%, môn chưa có tài liệu, tài liệu đang chờ xử lý); biểu đồ **Hoạt động hỏi đáp** 14 ngày của mọi môn; bảng mức sử dụng theo môn (câu hỏi, có nguồn, hữu ích, tài liệu, bộ ôn tập); cột bên có tình trạng xử lý tài liệu, **Thao tác gần đây** từ nhật ký và lối vào nghiên cứu, vận hành. Trang **Người dùng** lọc theo vai trò và trạng thái, cột **Tài liệu đã tải lên** mở thư viện lọc đúng tài liệu dùng chung hoặc riêng tư của người đó. Mục **Nhật ký thao tác** ghi ai đã tải, thử lại hoặc xóa tài liệu dùng chung, đổi vai trò hoặc trạng thái tài khoản, sửa ngành, môn và chính sách môn, bộ ôn tập và nhóm lớp. Tài liệu riêng tư của người dùng không được ghi vào nhật ký.

## Giảng viên quản lý bộ ôn tập

Vào **Bộ ôn tập** trên thanh bên. Chọn môn, nhóm, trạng thái hoặc tìm theo tên bộ, môn và người soạn. **Quá hạn** là một phần của **Đã giao**. Hạn nộp dùng để xác định nộp muộn. Muốn ngừng cấp quyền truy cập, chọn **Thu hồi**.

Chọn **Xem câu hỏi** để đọc đáp án, lời giải và mở tài liệu nguồn. Chọn một số câu để tạo bộ mới hoặc chọn **Nhân bản bộ ôn tập** để dùng lại toàn bộ. Bản sao để chỉnh sửa được lưu làm nháp và cần chọn lại nhóm và hạn nộp.

**Phát hành** áp dụng cho phạm vi ghi trên bộ gốc. **Giao nhóm khác** tạo các bản đã phát hành độc lập cho những nhóm được chọn. Nếu bộ gốc đang phát hành cho cả môn, thành viên nhóm vẫn thấy cả bộ gốc. Mỗi bản có thể thu hồi, chỉnh thời hạn và xem kết quả riêng.

Bản soạn tạm nằm trong thẻ trình duyệt hiện tại, tách theo tài khoản. Khi quay lại, chọn **Khôi phục**. Dùng **Lưu bản nháp** để giữ bộ trên máy chủ trước khi đóng thẻ.

### Ngân hàng câu hỏi và phát hành theo lịch

1. Mở **Bộ ôn tập → Ngân hàng câu hỏi**. Chọn môn, tự viết câu hoặc lưu câu từ trình soạn đề. Mỗi giảng viên có ngân hàng riêng. Lọc và chọn câu để tạo bản nháp. Sửa câu trong ngân hàng không thay đổi các bộ đã giao.
2. Để nhập Excel, tải mẫu, điền từ 1 đến 100 câu trên một trang tính và giữ nguyên hàng tiêu đề. Chọn một tài liệu đã xử lý của môn cho cả tệp. Mỗi dòng gồm câu hỏi, bốn lựa chọn A–D, chữ cái đáp án đúng, giải thích và số trang nguồn. Tệp .xlsx tối đa 5 MiB. Xem lại trước khi lưu.
3. Trong trình soạn bộ, chọn viết lại bằng AI cho từng câu. Kiểm tra đề xuất, đáp án và nguồn trước khi chấp nhận. Tác vụ sử dụng hạn mức AI của tài khoản.
4. Chọn giờ mở theo giờ địa phương và giới hạn từ 1 đến 100 lượt nộp bài trắc nghiệm. Bỏ trống để không giới hạn. Nếu có hạn nộp, giờ mở phải sớm hơn hạn nộp. Bấm **Phát hành** để kích hoạt lịch. Bản nháp sẽ không tự phát hành. Bài nộp sau hạn được đánh dấu trễ.
5. Trong **Lịch sử**, mở phiên bản cần xem rồi chọn **Khôi phục thành bản nháp**. Bản mới không có lịch mở hoặc hạn nộp. Bộ hiện tại và kết quả cũ được giữ nguyên.
6. Thu hồi bộ đang phát hành trước khi xóa. **Thùng rác** cho phép khôi phục câu hỏi và bộ đã xóa. Bộ khôi phục chưa phát hành. Hệ thống không tự dọn thùng rác.

Sinh viên mở biểu tượng chuông để xem bài đã mở chưa làm và đi tới bài. Khi trang đang hiển thị, danh sách cập nhật mỗi phút và khi mở chuông. Trạng thái đã đọc lưu theo tài khoản trên trình duyệt hiện tại.
