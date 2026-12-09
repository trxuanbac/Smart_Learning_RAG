# CHƯƠNG 1. TỔNG QUAN ĐỀ TÀI

## 1.1. Bối cảnh và lý do chọn đề tài

Tài liệu học tập thường được phân phối dưới dạng giáo trình điện tử, slide bài giảng và các bản PDF theo từng chương. Khi cần ôn lại một khái niệm, người học phải xác định tài liệu phù hợp, tìm trang liên quan rồi đọc trong ngữ cảnh của bài giảng. Chức năng tìm kiếm từ khóa hỗ trợ thao tác này nhưng phụ thuộc cách diễn đạt: một câu hỏi dùng từ “chức năng” có thể cần tìm đoạn mang tiêu đề “vai trò”, còn một câu so sánh có thể cần nhiều đoạn nằm ở các trang khác nhau. Bài toán đặt ra là hỗ trợ người học đặt câu hỏi bằng ngôn ngữ tự nhiên và tìm được thông tin gắn với chính nguồn học liệu đã chọn.

Mô hình ngôn ngữ lớn có thể tạo câu trả lời dễ đọc, giải thích và sắp xếp thông tin theo yêu cầu. Tuy nhiên, đối với một học phần cụ thể, câu trả lời hợp lý về mặt ngôn ngữ chưa đủ. Người học cần biết câu trả lời dựa vào tài liệu nào, trang nào và có phù hợp với phạm vi được hỏi hay không. Nếu hệ thống chỉ gửi câu hỏi cho mô hình mà không cung cấp tài liệu, không có cơ sở để xác nhận câu trả lời phản ánh đúng giáo trình của môn học. Một trợ lý học tập vì thế cần cả khả năng diễn đạt lẫn cơ chế tìm và kiểm tra nguồn.

Đề tài **“Xây dựng hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG”** lựa chọn hướng kết hợp tìm kiếm ngữ nghĩa với sinh câu trả lời có ngữ cảnh. Tài liệu được trích xuất thành văn bản, chia thành các đoạn và lập chỉ mục vector. Khi nhận câu hỏi, hệ thống tìm các đoạn liên quan trong phạm vi tài liệu người dùng được phép đọc, đưa chúng vào lời nhắc cho LLM và trả lại câu trả lời kèm nguồn. Người dùng có thể mở PDF tại trang được dẫn để tiếp tục đọc và tự đối chiếu.

Giá trị mong muốn của hệ thống là tạo một đường đi liền mạch từ câu hỏi đến bằng chứng. Đề tài không xem chatbot là người đánh giá cuối cùng về kiến thức và không đặt mục tiêu thay thế giảng viên. Khi bằng chứng không đủ, hệ thống cần thể hiện giới hạn thay vì tạo ra một đáp án nghe có vẻ chắc chắn. Mục tiêu này dẫn tới các yêu cầu về phạm vi truy xuất, kiểm tra định danh nguồn và đánh giá chất lượng, bên cạnh yêu cầu thông thường của một ứng dụng web.

## 1.2. Phát biểu bài toán

Cho một tập học liệu PDF, DOC hoặc DOCX và câu hỏi bằng tiếng Việt hoặc tiếng Anh, hệ thống cần tạo câu trả lời theo ngôn ngữ được chọn, dựa trên tài liệu thuộc phạm vi hội thoại. Đầu vào bao gồm câu hỏi, danh sách tài liệu hợp lệ và cấu hình xử lý. Đầu ra gồm nội dung trả lời cùng metadata nguồn, hoặc thông báo không đủ thông tin. Tính đúng của kết quả phụ thuộc toàn chuỗi đọc tài liệu, cắt đoạn, tìm kiếm, chọn ngữ cảnh, sinh nội dung và trình bày trích dẫn. Phần thực nghiệm đã hoàn tất trong luận văn vẫn chỉ thuộc hai PDF tiếng Việt của giao thức gốc.

Bài toán có hai trường hợp chính. Với câu hỏi cụ thể, hệ thống cần chọn một số đoạn liên quan, chẳng hạn tìm chức năng của từng loại bộ nhớ trên router. Với yêu cầu tổng quan toàn tài liệu, chỉ lấy vài đoạn giống câu hỏi “tóm tắt” có thể bỏ qua các phần quan trọng. Trường hợp thứ hai được xử lý bằng luồng đọc phần văn bản đã lập chỉ mục trong phạm vi, có giới hạn kích thước và có công bố độ bao phủ. Hai trường hợp dùng chung nguồn gốc tài liệu nhưng không đồng nhất cách tạo ngữ cảnh.

Bên cạnh thuật toán, ứng dụng phải giải quyết bài toán nghiệp vụ. Một sinh viên không được truy xuất tài liệu riêng của người khác; hội thoại phải thuộc đúng chủ sở hữu; nguồn lưu trong lịch sử phải liên hệ được với tài liệu ban đầu. Một kết quả tìm kiếm tốt nhưng lấy nhầm phạm vi vẫn là kết quả không hợp lệ. Vì vậy, quyền truy cập được xác định trước khi gọi RAG và được kiểm tra lại khi lưu, trả nguồn hoặc mở PDF.

## 1.3. Mục tiêu nghiên cứu và xây dựng

Mục tiêu tổng quát là xây dựng, kiểm thử và đánh giá một ứng dụng hỏi đáp trên học liệu PDF, trong đó lõi RAG có cấu trúc rõ ràng và kết quả có thể truy nguyên. Các mục tiêu cụ thể gồm:

1. Xây dựng quy trình đọc PDF, làm sạch khoảng trắng, chia đoạn giữ số trang, tạo embedding và lưu chỉ mục tìm kiếm.
2. Cài đặt truy xuất theo câu hỏi, kiểm soát phạm vi tài liệu, chọn ngữ cảnh và tích hợp LLM thông qua interface độc lập nhà cung cấp.
3. Trả lời và tóm tắt bằng tiếng Việt, kèm nguồn thật có thể mở tại trang PDF tương ứng; xử lý trường hợp thiếu thông tin và liên kết nguồn không hợp lệ.
4. Hoàn thiện ứng dụng web với xác thực, ba vai trò, quản lý học liệu và lịch sử hội thoại.
5. Tổ chức thực nghiệm có lưu cấu hình, nguồn dữ liệu, kết quả truy xuất và điều kiện sinh để người đọc phân biệt bằng chứng đã đo với nhận định thiết kế.

Các mục tiêu trên được đánh giá ở hai lớp. Kiểm thử phần mềm xác nhận hành vi, quyền truy cập, ràng buộc dữ liệu và các tình huống lỗi. Thực nghiệm nghiên cứu đánh giá khả năng tìm đúng nguồn, hành vi ngoài phạm vi và chất lượng câu trả lời theo nhãn đã có. Số lượng kiểm thử đạt không được dùng thay cho độ chính xác hỏi đáp trên dữ liệu mới.

## 1.4. Đối tượng, phạm vi và giới hạn

Đối tượng nghiên cứu là chuỗi xử lý từ học liệu PDF đến câu trả lời có nguồn. Ngôn ngữ sử dụng chính là tiếng Việt; học liệu có thể chứa thuật ngữ tiếng Anh. Lõi chương trình dùng Python, FastAPI, PyMuPDF, sentence-transformers và Chroma; dữ liệu nghiệp vụ lưu trong PostgreSQL; giao diện dùng React và TypeScript. Đề tài tích hợp mô hình đã có thông qua API và mô hình embedding đã được huấn luyện trước, không xây dựng hoặc huấn luyện LLM mới.

Phạm vi chức năng bao gồm tài khoản, ngành, môn học, đăng ký lớp học phần và phân công giảng viên phụ trách, tài liệu, hội thoại, hỏi đáp, tóm tắt, phòng ôn tập chủ động (trắc nghiệm khách quan và thẻ ghi nhớ Flashcards gắn nguồn) cùng không gian chạy nghiên cứu dành cho quản trị viên. Ba vai trò là `ADMIN`, `LECTURER`, `STUDENT`. Tài liệu có mức hiển thị `PRIVATE`, `SUBJECT`, `PUBLIC`; mọi lượt đọc vẫn yêu cầu đăng nhập. Ở chế độ mặc định, môn học hoạt động như học phần mở để thuận tiện tra cứu; khi quản trị viên bật kiểm soát lớp học phần (`SUBJECT RBAC`), chỉ giảng viên được phân công mới được tải học liệu `SUBJECT` và chỉ sinh viên đã đăng ký lớp mới được đọc, hỏi đáp hoặc tạo bài ôn tập trên học liệu cấp môn, trong khi vẫn bảo toàn đúng tám bảng dữ liệu nghiệp vụ theo hợp đồng dự án.

Phiên bản hoàn thiện của ứng dụng nhận PDF, DOC và DOCX; lưu tệp gốc, lập chỉ mục nền có gắn ngữ cảnh đề mục chương/mục (`Heading-aware Chunking`), truy xuất kết hợp hai giai đoạn (`Vector + BM25 RRF + Reranker`) và trích dẫn theo trang PDF hoặc đoạn Word trong không gian đối chiếu song song có thể kéo giãn tỷ lệ. OCR cục bộ tùy chọn nhận chữ trong PDF và ảnh raster nhúng DOCX; DOC nhị phân chỉ đọc văn bản qua LibreOffice, chưa OCR ảnh nhúng. OCR không diễn giải ngữ nghĩa sơ đồ hoặc bảo đảm chính xác công thức. Hỏi đáp, tóm tắt và tạo trắc nghiệm/flashcards hỗ trợ lựa chọn Tiếng Việt hoặc English; follow-up dùng giới hạn câu hỏi USER theo quy tắc, còn tóm tắt dài chia nhóm và tổng hợp trong ngân sách cấu hình. Các tính năng mở rộng cho Word và ôn tập chủ động được kiểm chứng bằng kiểm thử phần mềm tự động, tách bạch rõ với phạm vi corpus hai PDF của thực nghiệm Chương 5.

Corpus thực nghiệm gồm hai PDF thuộc cùng chủ đề cài đặt, cấu hình máy chủ và mạng. Bộ 15 câu đã có được dùng làm dữ liệu phát triển; bộ 30 câu mới gồm 24 câu trong phạm vi và 6 câu ngoài phạm vi dùng để đánh giá sau khi cố định cấu hình cơ sở. Đây là phân tách câu hỏi trên cùng corpus, không phải kiểm định khả năng chuyển sang một lĩnh vực học thuật mới. Các giới hạn về quy mô, nguồn nhãn và đánh giá thủ công được giữ rõ trong phần thực nghiệm.

## 1.5. Câu hỏi nghiên cứu và phương pháp

Đề tài tập trung vào ba câu hỏi. Thứ nhất, cấu hình chia đoạn và số đoạn truy xuất ảnh hưởng thế nào đến việc tìm đúng tài liệu, trang được gán nhãn? Thứ hai, với cấu hình được cố định trước khi xem kết quả của bộ mới, hệ thống xử lý câu hỏi trong và ngoài phạm vi ra sao? Thứ ba, cơ chế nguồn và giao diện có cho phép người dùng kiểm tra câu trả lời trên PDF hay không, và còn giới hạn nào về sự hỗ trợ ngữ nghĩa của trích dẫn?

Phương pháp thực hiện kết hợp khảo cứu tài liệu gốc, phân tích yêu cầu, thiết kế theo thành phần, cài đặt ứng dụng và thực nghiệm có kiểm soát. Các công trình nền tảng được dùng để xác định khái niệm; quyết định cài đặt được đối chiếu với mã nguồn và hợp đồng dự án. Thực nghiệm thay đổi tham số theo cấu hình có tên, lưu đầu ra thật và tránh dùng nhãn đáp án để hướng dẫn bước truy xuất. Khi không có phép đo hoặc người duyệt độc lập, luận văn nêu đúng trạng thái bằng chứng thay vì suy ra kết luận tích cực.

Đóng góp của đề tài là hệ thống ứng dụng và quy trình đánh giá gắn với triển khai. Việc giữ trang PDF, kiểm tra chunk ID và lưu snapshot giúp xác định câu trả lời sử dụng nguồn nào, dưới điều kiện nào.

## 1.6. Cấu trúc luận văn

Chương 1 trình bày vấn đề, mục tiêu và giới hạn. Chương 2 giải thích các khái niệm LLM, embedding, truy xuất vector, RAG và tiêu chí đánh giá cần thiết cho đề tài. Chương 3 phân tích yêu cầu và thiết kế hệ thống, dữ liệu, pipeline cùng cơ chế kiểm soát nguồn. Chương 4 mô tả cách hiện thực và kiểm chứng ứng dụng. Các chương tiếp theo trình bày thiết kế thực nghiệm, kết quả quan sát, thảo luận và hướng phát triển trên cơ sở các bằng chứng thực tế.
