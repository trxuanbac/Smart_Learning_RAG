# CHƯƠNG 1. TỔNG QUAN VÀ CƠ SỞ LÝ THUYẾT

Chương này trình bày bối cảnh và bài toán của đề tài, sau đó hệ thống hóa cơ sở lý thuyết về mô hình ngôn ngữ lớn, biểu diễn nhúng, kiến trúc RAG, truy xuất lai và phương pháp đánh giá. Phần cuối chương nêu các công nghệ được lựa chọn và yêu cầu tổng quát đối với hệ thống Smart Learning RAG.

## 1.1. Bối cảnh, tính cấp thiết và bài toán hỏi đáp tài liệu học tập

### 1.1.1. Bối cảnh và lý do chọn đề tài

Tài liệu học tập thường được phân phối dưới dạng giáo trình điện tử, slide bài giảng và các bản PDF theo từng chương. Khi cần ôn lại một khái niệm, người học phải xác định tài liệu phù hợp, tìm trang liên quan rồi đọc trong ngữ cảnh của bài giảng. Chức năng tìm kiếm từ khóa hỗ trợ thao tác này nhưng phụ thuộc cách diễn đạt: một câu hỏi dùng từ “chức năng” có thể cần tìm đoạn mang tiêu đề “vai trò”, còn một câu so sánh có thể cần nhiều đoạn nằm ở các trang khác nhau. Bài toán đặt ra là hỗ trợ người học đặt câu hỏi bằng ngôn ngữ tự nhiên và tìm được thông tin gắn với chính nguồn học liệu đã chọn.

Mô hình ngôn ngữ lớn có thể tạo câu trả lời dễ đọc, giải thích và sắp xếp thông tin theo yêu cầu. Tuy nhiên, đối với một học phần cụ thể, câu trả lời hợp lý về mặt ngôn ngữ chưa đủ. Người học cần biết câu trả lời dựa vào tài liệu nào, trang nào và có phù hợp với phạm vi được hỏi hay không. Nếu hệ thống chỉ gửi câu hỏi cho mô hình mà không cung cấp tài liệu, không có cơ sở để xác nhận câu trả lời phản ánh đúng giáo trình của môn học. Một trợ lý học tập vì thế cần cả khả năng diễn đạt lẫn cơ chế tìm và kiểm tra nguồn.

Đề tài **“Xây dựng hệ thống hỏi đáp tài liệu học tập”** lựa chọn hướng kết hợp tìm kiếm ngữ nghĩa với sinh câu trả lời có ngữ cảnh. Tài liệu được trích xuất thành văn bản, chia thành các đoạn và lập chỉ mục vector. Khi nhận câu hỏi, hệ thống tìm các đoạn liên quan trong phạm vi tài liệu người dùng được phép đọc, đưa chúng vào lời nhắc cho LLM và trả lại câu trả lời kèm nguồn. Người dùng có thể mở PDF tại trang được dẫn để tiếp tục đọc và tự đối chiếu.

Giá trị mong muốn của hệ thống là tạo một đường đi liền mạch từ câu hỏi đến bằng chứng. Đề tài không xem chatbot là người đánh giá cuối cùng về kiến thức và không đặt mục tiêu thay thế giảng viên. Khi bằng chứng không đủ, hệ thống cần thể hiện giới hạn thay vì tạo ra một đáp án nghe có vẻ chắc chắn. Mục tiêu này dẫn tới các yêu cầu về phạm vi truy xuất, kiểm tra định danh nguồn và đánh giá chất lượng, bên cạnh yêu cầu thông thường của một ứng dụng web.

### 1.1.2. Phát biểu bài toán

Cho một tập học liệu PDF, DOC hoặc DOCX và câu hỏi bằng tiếng Việt hoặc tiếng Anh, hệ thống cần tạo câu trả lời theo ngôn ngữ được chọn, dựa trên tài liệu thuộc phạm vi hội thoại. Đầu vào bao gồm câu hỏi, danh sách tài liệu hợp lệ và cấu hình xử lý. Đầu ra gồm nội dung trả lời cùng metadata nguồn, hoặc thông báo không đủ thông tin. Tính đúng của kết quả phụ thuộc toàn chuỗi đọc tài liệu, cắt đoạn, tìm kiếm, chọn ngữ cảnh, sinh nội dung và trình bày trích dẫn. Phần thực nghiệm đã hoàn tất trong luận văn vẫn chỉ thuộc hai PDF tiếng Việt của giao thức gốc.

Bài toán có hai trường hợp chính. Với câu hỏi cụ thể, hệ thống cần chọn một số đoạn liên quan, chẳng hạn tìm chức năng của từng loại bộ nhớ trên router. Với yêu cầu tổng quan toàn tài liệu, chỉ lấy vài đoạn giống câu hỏi “tóm tắt” có thể bỏ qua các phần quan trọng. Trường hợp thứ hai được xử lý bằng luồng đọc phần văn bản đã lập chỉ mục trong phạm vi, có giới hạn kích thước và có công bố độ bao phủ. Hai trường hợp dùng chung nguồn gốc tài liệu nhưng không đồng nhất cách tạo ngữ cảnh.

Bên cạnh thuật toán, ứng dụng phải giải quyết bài toán nghiệp vụ. Một sinh viên không được truy xuất tài liệu riêng của người khác; hội thoại phải thuộc đúng chủ sở hữu; nguồn lưu trong lịch sử phải liên hệ được với tài liệu ban đầu. Một kết quả tìm kiếm tốt nhưng lấy nhầm phạm vi vẫn là kết quả không hợp lệ. Vì vậy, quyền truy cập được xác định trước khi gọi RAG và được kiểm tra lại khi lưu, trả nguồn hoặc mở PDF.

### 1.1.3. Mục tiêu nghiên cứu và xây dựng

Mục tiêu tổng quát là xây dựng, kiểm thử và đánh giá một ứng dụng hỏi đáp trên học liệu PDF, trong đó lõi RAG có cấu trúc rõ ràng và kết quả có thể truy nguyên. Các mục tiêu cụ thể gồm:

1. Xây dựng quy trình đọc PDF, làm sạch khoảng trắng, chia đoạn giữ số trang, tạo embedding và lưu chỉ mục tìm kiếm.
2. Cài đặt truy xuất theo câu hỏi, kiểm soát phạm vi tài liệu, chọn ngữ cảnh và tích hợp LLM thông qua interface độc lập nhà cung cấp.
3. Trả lời và tóm tắt bằng tiếng Việt, kèm nguồn thật có thể mở tại trang PDF tương ứng; xử lý trường hợp thiếu thông tin và liên kết nguồn không hợp lệ.
4. Hoàn thiện ứng dụng web với xác thực, ba vai trò, quản lý học liệu và lịch sử hội thoại.
5. Tổ chức thực nghiệm có lưu cấu hình, nguồn dữ liệu, kết quả truy xuất và điều kiện sinh để người đọc phân biệt bằng chứng đã đo với nhận định thiết kế.

Các mục tiêu trên được đánh giá ở hai lớp. Kiểm thử phần mềm xác nhận hành vi, quyền truy cập, ràng buộc dữ liệu và các tình huống lỗi. Thực nghiệm nghiên cứu đánh giá khả năng tìm đúng nguồn, hành vi ngoài phạm vi và chất lượng câu trả lời theo nhãn đã có. Số lượng kiểm thử đạt không được dùng thay cho độ chính xác hỏi đáp trên dữ liệu mới.

### 1.1.4. Đối tượng, phạm vi và giới hạn

Đối tượng nghiên cứu là chuỗi xử lý từ học liệu PDF đến câu trả lời có nguồn. Ngôn ngữ sử dụng chính là tiếng Việt; học liệu có thể chứa thuật ngữ tiếng Anh. Lõi chương trình dùng Python, FastAPI, PyMuPDF, sentence-transformers và Chroma; dữ liệu nghiệp vụ lưu trong PostgreSQL; giao diện dùng React và TypeScript. Đề tài tích hợp mô hình đã có thông qua API và mô hình embedding đã được huấn luyện trước, không xây dựng hoặc huấn luyện LLM mới.

Phạm vi chức năng bao gồm tài khoản, ngành, môn học, đăng ký lớp học phần và phân công giảng viên phụ trách, tài liệu, hội thoại, hỏi đáp, tóm tắt, phòng ôn tập chủ động (trắc nghiệm khách quan và thẻ ghi nhớ Flashcards gắn nguồn), bộ ôn tập do giảng viên phát hành cho lớp hoặc từng nhóm lớp (có thể đặt thời gian làm bài, hạn nộp và xem kết quả từng câu), lịch ôn lại ngắt quãng, sổ tay trích dẫn và tiến độ ôn tập của người học, thống kê lớp ẩn danh cho giảng viên, nhật ký thao tác và thống kê sử dụng cho quản trị viên, cùng không gian chạy nghiên cứu dành cho quản trị viên. Ba vai trò là `ADMIN`, `LECTURER`, `STUDENT`. Tài liệu có mức hiển thị `PRIVATE`, `SUBJECT`, `PUBLIC`; mọi lượt đọc vẫn yêu cầu đăng nhập. Ở chế độ mặc định, môn học hoạt động như học phần mở để thuận tiện tra cứu; khi quản trị viên bật kiểm soát lớp học phần (`SUBJECT RBAC`), chỉ giảng viên được phân công mới được tải học liệu `SUBJECT` và chỉ sinh viên đã đăng ký lớp mới được đọc, hỏi đáp hoặc tạo bài ôn tập trên học liệu cấp môn, trong khi vẫn bảo toàn tám bảng dữ liệu nghiệp vụ lõi theo hợp đồng dự án; các tính năng học tập theo vai trò được thêm bằng bảy bảng riêng chỉ tham chiếu tới bảng lõi.

Phiên bản hoàn thiện của ứng dụng nhận PDF, DOC và DOCX; lưu tệp gốc, lập chỉ mục nền có gắn ngữ cảnh đề mục chương/mục (`Heading-aware Chunking`), truy xuất kết hợp hai giai đoạn (`Vector + BM25 RRF + Reranker`) và trích dẫn theo trang PDF hoặc đoạn Word trong không gian đối chiếu song song có thể kéo giãn tỷ lệ. OCR cục bộ tùy chọn nhận chữ trong PDF và ảnh raster nhúng DOCX; DOC nhị phân chỉ đọc văn bản qua LibreOffice, chưa OCR ảnh nhúng. OCR không diễn giải ngữ nghĩa sơ đồ hoặc bảo đảm chính xác công thức. Hỏi đáp, tóm tắt và tạo trắc nghiệm/flashcards hỗ trợ lựa chọn Tiếng Việt hoặc English; follow-up dùng giới hạn câu hỏi USER theo quy tắc, còn tóm tắt dài chia nhóm và tổng hợp trong ngân sách cấu hình. Các tính năng mở rộng cho Word và ôn tập chủ động được kiểm chứng bằng kiểm thử phần mềm tự động, tách bạch rõ với phạm vi corpus hai PDF của thực nghiệm Chương 4.

Corpus thực nghiệm gồm hai PDF thuộc cùng chủ đề cài đặt, cấu hình máy chủ và mạng. Bộ 15 câu đã có được dùng làm dữ liệu phát triển; bộ 30 câu mới gồm 24 câu trong phạm vi và 6 câu ngoài phạm vi dùng để đánh giá sau khi cố định cấu hình cơ sở. Đây là phân tách câu hỏi trên cùng corpus, không phải kiểm định khả năng chuyển sang một lĩnh vực học thuật mới. Các giới hạn về quy mô, nguồn nhãn và đánh giá thủ công được giữ rõ trong phần thực nghiệm.

### 1.1.5. Câu hỏi nghiên cứu và phương pháp

Đề tài tập trung vào ba câu hỏi. Thứ nhất, cấu hình chia đoạn và chiến lược truy xuất (vector, BM25, hợp nhất RRF, xếp hạng lại) ảnh hưởng thế nào đến việc tìm đúng tài liệu, trang được gán nhãn? Thứ hai, với cấu hình được cố định trước khi xem kết quả của bộ mới, hệ thống xử lý câu hỏi trong và ngoài phạm vi ra sao? Thứ ba, cơ chế nguồn và giao diện có cho phép người dùng kiểm tra câu trả lời trên PDF hay không, và còn giới hạn nào về sự hỗ trợ ngữ nghĩa của trích dẫn?

Phương pháp thực hiện kết hợp khảo cứu tài liệu gốc, phân tích yêu cầu, thiết kế theo thành phần, cài đặt ứng dụng và thực nghiệm có kiểm soát. Các công trình nền tảng được dùng để xác định khái niệm; quyết định cài đặt được đối chiếu với mã nguồn và hợp đồng dự án. Thực nghiệm thay đổi tham số theo cấu hình có tên, lưu đầu ra thật và tránh dùng nhãn đáp án để hướng dẫn bước truy xuất. Khi không có phép đo hoặc người duyệt độc lập, luận văn nêu đúng trạng thái bằng chứng thay vì suy ra kết luận tích cực.

Đóng góp của đề tài là hệ thống ứng dụng và quy trình đánh giá gắn với triển khai. Việc giữ trang PDF, kiểm tra chunk ID và lưu snapshot giúp xác định câu trả lời sử dụng nguồn nào, dưới điều kiện nào.

### 1.1.6. Bố cục của báo cáo

Ngoài phần mở đầu, báo cáo gồm bốn chương theo đề cương đã được duyệt. Chương 1 trình bày tổng quan, bài toán và cơ sở lý thuyết về LLM, nhúng đa ngôn ngữ, RAG, truy xuất lai và phương pháp đánh giá. Chương 2 phân tích yêu cầu nghiệp vụ, phân quyền theo học phần và thiết kế kiến trúc, dữ liệu, API cùng các luồng xử lý chính. Chương 3 mô tả môi trường phát triển, cách hiện thực các thành phần và kết quả kiểm thử phần mềm. Chương 4 trình bày thiết kế thực nghiệm, kết quả đối chứng truy xuất, đánh giá câu trả lời, thảo luận hạn chế và hướng phát triển.

## 1.2. Cơ sở lý thuyết về mô hình ngôn ngữ lớn, nhúng đa ngôn ngữ và kiến trúc RAG

### 1.2.1. Mô hình ngôn ngữ và yêu cầu có căn cứ

Mô hình ngôn ngữ mô tả khả năng xuất hiện của chuỗi token. Trong bài toán sinh tự hồi quy, mỗi token tiếp theo phụ thuộc vào phần đầu vào và các token đã sinh. Có thể viết khái quát xác suất chuỗi trả lời $y$, với câu hỏi $q$ và ngữ cảnh $C$, như sau:

$$
P(y\mid q,C)=\prod_{t=1}^{|y|}P(y_t\mid q,C,y_{<t}).
$$

Công thức diễn tả quá trình sinh văn bản có điều kiện, không phải xác suất nội dung đúng theo giáo trình. Một câu trôi chảy có thể được tạo ra khi ngữ cảnh thiếu, sai hoặc không được mô hình sử dụng đúng. Trong hệ thống hỏi đáp học tập, cần đánh giá cả nguồn đầu vào lẫn nội dung đầu ra thay vì xem khả năng tạo văn bản là tiêu chí duy nhất.

Transformer là một kiến trúc sử dụng cơ chế attention để xử lý các quan hệ trong chuỗi. Công trình của Vaswani và cộng sự trình bày mô hình dựa trên attention thay cho cấu trúc hồi quy hoặc tích chập trong thiết kế được khảo sát [1]. Đối với đề tài, ý nghĩa của nền tảng này là mô hình có thể biểu diễn quan hệ giữa các phần của đầu vào; luận văn không triển khai lại attention hoặc đánh giá lại kết quả dịch máy của công trình gốc.

Brown và cộng sự nghiên cứu khả năng thực hiện tác vụ từ mô tả hoặc một số ví dụ đặt trong ngữ cảnh, không cập nhật tham số cho mỗi tác vụ được thử theo cách few-shot của công trình [2]. Điều này giúp phân biệt hai thao tác thường bị nhầm: cung cấp tài liệu trong prompt là thay đầu vào suy luận; fine-tuning là thay tham số mô hình. Hệ thống trong đề tài thực hiện thao tác thứ nhất, không dùng câu hỏi nghiên cứu để huấn luyện lại LLM.

Một prompt hỏi đáp của ứng dụng gồm chỉ dẫn hệ thống, câu hỏi và bằng chứng. Chỉ dẫn yêu cầu trả lời trong phạm vi bằng chứng, nêu thiếu thông tin và gắn định danh nguồn. Các yêu cầu này là ràng buộc hành vi được diễn đạt cho mô hình, không phải bằng chứng rằng mô hình luôn tuân thủ. Vì vậy, những điều có thể kiểm tra bằng chương trình, như nguồn có thuộc context hay không, được xác minh bên ngoài LLM.

### 1.2.2. Biểu diễn văn bản bằng embedding

Embedding là ánh xạ văn bản thành vector số có số chiều cố định. Trong tìm kiếm ngữ nghĩa, câu hỏi và đoạn tài liệu được đưa vào cùng không gian biểu diễn; hệ thống so sánh vector để chọn ứng viên liên quan. Khác với việc chỉ khớp chuỗi ký tự, biểu diễn này cho phép các cách diễn đạt khác nhau có thể ở gần nhau. Khả năng đó còn phụ thuộc mô hình và dữ liệu, nên không thể xem mọi cặp đồng nghĩa đều được tìm đúng.

Sentence-BERT của Reimers và Gurevych tạo biểu diễn câu để có thể so sánh trực tiếp, sử dụng cấu trúc siamese và triplet trong phương pháp huấn luyện được trình bày [5]. Hướng tiếp cận này phù hợp về mặt kiến trúc với việc tính embedding tài liệu trước rồi chỉ mã hóa câu hỏi khi tìm kiếm. Đề tài sử dụng thư viện và mô hình có sẵn; không tái tạo tập huấn luyện hoặc kết quả đánh giá của Sentence-BERT.

Với học liệu tiếng Việt có thuật ngữ tiếng Anh, biểu diễn đa ngôn ngữ là lựa chọn phù hợp để khảo sát. Reimers và Gurevych nghiên cứu cách mở rộng embedding đơn ngữ bằng knowledge distillation, hướng các câu dịch tương ứng tới biểu diễn tương thích [6]. Công trình cung cấp cơ sở cho việc sử dụng không gian đa ngôn ngữ, nhưng chất lượng trên hai PDF của đề tài vẫn cần được đo riêng. Tên mô hình và phiên bản môi trường phải được lưu cùng thực nghiệm.

Ứng dụng mặc định dùng `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, chuẩn hóa L2 cho vector và dùng cùng provider cho câu hỏi, tài liệu. Vector đã được kiểm tra tại môi trường dự án có 384 chiều. Số chiều bằng nhau chỉ là điều kiện cần về cấu trúc: hai mô hình khác nhau có thể cùng số chiều nhưng tạo ra các không gian không tương thích. Vì vậy, đổi mô hình embedding đòi hỏi lập lại chỉ mục, không thể tiếp tục tìm trên vector cũ một cách hợp lệ.

### 1.2.3. Độ tương đồng cosine và truy xuất đoạn

Cho hai vector khác vector không $u,v\in\mathbb{R}^d$, độ tương đồng cosine được xác định bởi:

$$
\operatorname{cos}(u,v)=\frac{u\cdot v}{\lVert u\rVert_2\lVert v\rVert_2}.
$$

Cosine nằm trong đoạn $[-1,1]$; giá trị lớn hơn thể hiện hướng vector gần nhau hơn theo phép đo này. Với vector đã chuẩn hóa L2, mẫu số bằng 1 về mặt lý thuyết. Khoảng cách cosine là $d_{\cos}=1-\operatorname{cos}(u,v)$, nên chiều “tốt hơn” của distance và similarity ngược nhau. Tài liệu Chroma mô tả lựa chọn cosine theo quan hệ này [10]. Adapter của đề tài chuyển distance thành `score = clamp(1 − distance, −1, 1)` để public interface thống nhất: score càng cao càng liên quan.

Điểm 0,7 không có nghĩa câu trả lời đúng với xác suất 70%. Nó cũng không chứng minh đoạn nguồn chứa đủ đáp án: hai đoạn cùng chủ đề có thể gần nhau nhưng thiếu chi tiết đang hỏi. Ngưỡng score giúp loại ứng viên yếu theo cấu hình, song không thay thế kiểm tra đáp án. Ngưỡng 0,3 của ứng dụng là điểm xuất phát vận hành, không phải một hằng số đúng cho mọi corpus.

Truy xuất Top K lấy tối đa K đoạn có thứ tự theo kết quả tìm kiếm. K nhỏ có thể bỏ lỡ bằng chứng ở các trang sau; K lớn có thể đưa thêm nội dung không liên quan, trùng lặp và làm prompt dài hơn. DPR của Karpukhin và cộng sự nghiên cứu truy xuất đoạn bằng biểu diễn dày với cấu trúc dual encoder [4]. Đề tài tiếp nhận ý tưởng tổ chức câu hỏi và đoạn thành vector để tìm kiếm; không triển khai lại bộ DPR được huấn luyện trong bài báo và không dùng kết quả benchmark của DPR làm số liệu cho ứng dụng.

Chia đoạn cũng ảnh hưởng trực tiếp đến truy xuất. Đoạn quá ngắn dễ tách định nghĩa khỏi phần giải thích; đoạn quá dài chứa nhiều chủ đề và tiêu tốn ngữ cảnh. Overlap giữ một phần nội dung giữa hai cửa sổ kế tiếp nhằm giảm việc cắt mất quan hệ ở ranh giới. Trong đề tài, kích thước và overlap đo bằng số ký tự Python, không phải token. Do đó, cấu hình 500/100 được hiểu là tối đa 500 ký tự và chồng lấn 100 ký tự trong cùng trang, không thể so trực tiếp với công trình dùng 500 token. Để khắc phục hiện tượng đoạn văn ở trang sau bị mất tiêu đề chương hoặc mục đã mở đầu ở trang trước, hệ thống bổ sung cơ chế chia đoạn nhận biết đề mục (*Heading-aware Chunking*), gắn nhãn đường dẫn `[Đề mục: Chương > Mục]` vào đầu trang/đoạn kế thừa mà không làm thay đổi số trang vật lý hay snapshot nguồn gốc.

### 1.2.4. Kiến trúc RAG và lựa chọn triển khai của đề tài

Lewis và cộng sự giới thiệu mô hình kết hợp bộ nhớ tham số với kho tri thức truy xuất được, nghiên cứu các biến thể điều kiện hóa theo đoạn và tinh chỉnh cho tác vụ tri thức [3]. Hệ thống trong luận văn dùng nghĩa ứng dụng của RAG: tìm đoạn liên quan, ghép vào prompt rồi gọi LLM có sẵn. Nó không huấn luyện chung retriever và generator, không biên duyên hóa xác suất trên tài liệu ẩn như mô hình gốc, và không được xem là bản tái lập thí nghiệm của Lewis.

Quy trình khái quát của đề tài có hai thời điểm. Khi tiếp nhận tài liệu, hệ thống chuẩn bị chỉ mục để tái sử dụng. Khi có câu hỏi, nó chỉ truy xuất trong tập được phép, tạo ngữ cảnh hữu hạn và sinh câu trả lời. Thay tài liệu vì thế không bắt buộc thay tham số LLM; tuy nhiên, tài liệu mới chỉ có tác dụng sau khi lập chỉ mục thành công. Tính cập nhật của ứng dụng phụ thuộc trạng thái dữ liệu thực tế, không đến từ tên gọi RAG.

```mermaid
flowchart LR
    P[PDF có văn bản] --> X[Trích xuất theo trang]
    X --> C[Làm sạch và chia đoạn]
    C --> E[Embedding tài liệu]
    E --> V[Chỉ mục vector]
    Q[Câu hỏi trong phạm vi cho phép] --> QE[Embedding câu hỏi]
    QE --> R[Truy xuất đoạn]
    V --> R
    R --> S[Chọn ngữ cảnh và tạo prompt]
    S --> L[LLM đã có]
    L --> A[Câu trả lời và kiểm tra nguồn]
```

*Hình 1.1. Luồng RAG ở mức khái niệm; bước xác thực nghiệp vụ được mô tả tại Chương 2.*

RAG tạo cơ hội đối chiếu nội dung với nguồn nhưng không loại bỏ mọi sai sót. Nguồn có thể thiếu đáp án; nguồn đúng có thể bị cắt mất phần cần thiết; mô hình có thể suy diễn quá phần đã cung cấp. Liu và cộng sự cho thấy vị trí của thông tin trong ngữ cảnh dài có thể làm thay đổi kết quả trên các tác vụ được khảo sát, kể cả khi mô hình chấp nhận ngữ cảnh dài [7]. Đây là động cơ để kiểm soát cách chọn và sắp bằng chứng, không phải kết luận rằng mọi LLM hiện tại đều mắc lỗi với cùng mức độ.

Đối với yêu cầu tóm tắt toàn tài liệu, ngữ cảnh cần có độ bao phủ khác câu hỏi cụ thể. Ứng dụng chọn đọc toàn bộ phần văn bản đã lập chỉ mục trong giới hạn cho phép, sắp theo tài liệu và trang. Nếu vượt giới hạn, nó yêu cầu thu hẹp phạm vi trước khi gọi LLM. Thiết kế này tránh gọi một tập vài trang là toàn bộ nội dung, nhưng vẫn chưa xử lý được nội dung chỉ có trong hình ảnh hoặc các PDF quá lớn.

## 1.3. Cơ sở lý thuyết về truy xuất lai và phương pháp đánh giá RAG

### 1.3.1. Truy xuất từ vựng BM25, hợp nhất RRF và xếp hạng lại

Bên cạnh truy xuất vector dày (*dense vector*), học liệu kỹ thuật chứa nhiều mã lệnh, ký hiệu giao thức và từ viết tắt chính xác (như `BCNF`, `OSPF`, `copy running-config startup-config`) rất phù hợp với mô hình xếp hạng từ vựng xác suất BM25 của Robertson và Zaragoza [14]. Khi bật chế độ truy xuất lai (*Hybrid Search*), hệ thống kết hợp danh sách ứng viên từ nhánh vector cosine và nhánh BM25 bằng thuật toán hợp nhất thứ hạng nghịch đảo (*Reciprocal Rank Fusion — RRF*) của Cormack và cộng sự [13] với hằng số làm trơn $k=60$:

Với câu hỏi $q$ gồm các từ $t$, BM25 chấm đoạn $d$ theo tần suất từ $f(t,d)$, độ dài đoạn $|d|$ so với độ dài trung bình $\overline{|d|}$ và mức hiếm của từ trong corpus:

$$
\operatorname{BM25}(q,d)=\sum_{t\in q}\operatorname{IDF}(t)\cdot\frac{f(t,d)\,(k_1+1)}{f(t,d)+k_1\left(1-b+b\,\frac{|d|}{\overline{|d|}}\right)}.
$$

Cài đặt của đề tài dùng $k_1=1{,}5$ và $b=0{,}75$. Điểm BM25 và cosine có thang đo khác nhau nên không được cộng trực tiếp; RRF chỉ dùng thứ hạng của từng nhánh:

$$
\operatorname{RRF}(d)=\sum_{r\in\{\text{vector},\text{bm25}\}}\frac{1}{60+\operatorname{rank}_r(d)}.
$$

Sau bước hợp nhất, tầng xếp hạng lại giai đoạn hai chấm lại từng cặp câu hỏi – đoạn ứng viên. Đề tài cài đặt `HybridAcademicReranker` là một hàm chấm điểm tuyến tính trên sáu đặc trưng: cosine ban đầu, thứ hạng hợp nhất, độ phủ IDF của từ trong câu hỏi, độ phủ cặp từ liền kề, khớp ký hiệu kỹ thuật và khớp đề mục chương/mục. Các trọng số được chọn thủ công, không được học từ dữ liệu; tùy chọn `CrossEncoderReranker` dùng mô hình thần kinh khi được cấu hình. Reranker chỉ thay đổi trường `rank`, còn `RetrievedChunk.score` vẫn giữ cosine thật để nguồn hiển thị có cùng thang đo.

### 1.3.2. Nguồn trích dẫn và chất lượng câu trả lời

Một trích dẫn có ít nhất ba lớp kiểm tra. Lớp thứ nhất là cú pháp: liên kết có được đọc như một liên kết thực sự hay chỉ xuất hiện trong đoạn mã? Lớp thứ hai là định danh: chunk ID có thuộc bằng chứng đã gửi cho mô hình và tài liệu được phép hay không? Lớp thứ ba là ngữ nghĩa: đoạn nguồn có hỗ trợ khẳng định đang được dẫn không? Hai lớp đầu có thể kiểm tra bằng chương trình; lớp cuối cần rubric và đối chiếu nội dung.

CommonMark phân biệt liên kết, ảnh, code và các dạng tham chiếu liên kết [12]. Ứng dụng dùng parser để nhận liên kết `source:chunk_id`, thay vì chỉ tìm chuỗi bằng biểu thức chính quy. Nguồn hợp lệ về định danh chưa đồng nghĩa đúng về ngữ nghĩa. Chẳng hạn, một chunk có thật tại đúng trang nhưng chỉ chứa tiêu đề không đủ chứng minh lời giải chi tiết gắn với nó.

Ba tiêu chí nội dung được tách riêng: correctness là mức đáp ứng đúng câu hỏi theo đáp án tham chiếu; faithfulness là mức bám bằng chứng đã dùng; citation là mức nguồn hỗ trợ và được gắn thích hợp. Thang 0–2 cho từng tiêu chí giúp ghi nhận sai, một phần và đầy đủ, nhưng cần người chấm theo hướng dẫn nhất quán. Ô chưa chấm là thiếu dữ liệu, không tự quy thành 0. Đáp án tham chiếu do trợ lý hỗ trợ soạn hoặc nhãn chưa được duyệt độc lập phải được nhận diện đúng nguồn gốc khi thảo luận độ tin cậy.

### 1.3.3. Chỉ số đánh giá truy xuất

Gọi $Q_{in}$ là tập câu trong phạm vi được chấm truy xuất, $n=|Q_{in}|$. Với câu $q_i$, một kết quả được coi là đúng nguồn khi đồng thời khớp `expected_document_id` và `expected_page_number`. Thứ hạng $r_i$ là vị trí đầu tiên khớp trong danh sách trả về. Tên file không được dùng thay UUID để xác định đúng nguồn. Nếu không có nguồn khớp trong K kết quả đã quan sát, quy ước $r_i=\infty$ tại cutoff đó.

$$
\operatorname{Hit@K}=\frac{1}{n}\sum_{i=1}^{n}\mathbf{1}[r_i\leq K],
\qquad
\operatorname{MRR@K}=\frac{1}{n}\sum_{i=1}^{n}
\begin{cases}
1/r_i,&r_i\leq K,\\
0,&r_i>K.
\end{cases}
$$

Hit@K đo tỷ lệ câu tìm thấy ít nhất một đoạn tại nguồn chuẩn trong K vị trí. MRR@K thưởng nhiều hơn khi nguồn đó xuất hiện sớm. Ví dụ minh họa không phải số đo nghiên cứu: ba câu có nguồn đúng ở hạng 1, hạng 3 và không xuất hiện trong Top 5 sẽ có Hit@5 bằng $2/3$, MRR@5 bằng $(1+1/3+0)/3$. Khi chỉ lấy Top 3, không thể khẳng định Hit@5; trường chưa đo phải để trống hoặc `null`.

Các chỉ số trên dùng một trang tham chiếu làm đích. Câu tổng hợp có thể cần thêm trang khác, nên tìm được trang chuẩn chưa xác nhận đủ toàn bộ bằng chứng. Ngược lại, một đoạn ở trang khác có thể chứa đáp án tương đương nhưng không được đếm đúng theo quy tắc hiện tại. Phân tích lỗi phải đọc lại trường hợp cụ thể, không suy ra nguyên nhân chỉ từ loại câu hỏi.

Câu ngoài phạm vi không có trang chuẩn nên bị loại khỏi mẫu số Hit/MRR; thời gian truy xuất vẫn có thể đo cho chúng. Tỷ lệ từ chối ngoài phạm vi là số câu trả đúng thông báo từ chối theo quy tắc chia cho số câu ngoài phạm vi được chạy. Cần xem thêm các câu trong phạm vi bị từ chối nhầm. Độ trễ phải ghi rõ đo retrieval hay toàn bộ generation, khởi động nguội hay đã tải model, vì đây là các phép đo khác nhau.

## 1.4. Các công nghệ lựa chọn và yêu cầu hệ thống Smart Learning RAG

### 1.4.1. Công nghệ và vai trò trong hệ thống

FastAPI hỗ trợ khai báo API dựa trên kiểu dữ liệu, tài liệu OpenAPI và cơ chế dependency injection [8]. Trong đề tài, các đặc điểm này được dùng để tách xác thực, service và provider khỏi router. PyMuPDF cung cấp khả năng trích xuất văn bản PDF [9]; ứng dụng chọn đọc từng trang để giữ quan hệ với vị trí gốc, không coi văn bản trích được là bản sao hoàn hảo của bố cục hiển thị.

Chroma giữ vector, text và metadata tìm kiếm; PostgreSQL giữ tài khoản, học liệu, hội thoại và nguồn lịch sử dựa trên mô hình dữ liệu quan hệ và ràng buộc khóa ngoại [15]. Việc tách hai kho tương ứng hai kiểu truy vấn: tìm theo độ gần vector và truy vấn nghiệp vụ có khóa ngoại. Gemini API cung cấp giao diện sinh văn bản có cấu hình [11]; adapter của ứng dụng che giấu khác biệt giao tiếp phía sau `LLMProvider`. Nhà cung cấp, tên model và ngân sách đầu ra là điều kiện thực nghiệm, không phải các giá trị bất biến của kiến trúc.

React và TypeScript tổ chức giao diện theo trang, thành phần và kiểu dữ liệu trả về. Trong bối cảnh luận văn, vai trò của giao diện là giúp chọn đúng phạm vi, hiểu trạng thái xử lý, đọc câu trả lời và mở bằng chứng. Việc hoàn thiện màn hình không tự chứng minh chất lượng học thuật của nội dung; nó tạo điều kiện để con người kiểm tra và ghi nhận vấn đề một cách rõ ràng hơn.

### 1.4.2. Định vị đề tài so với các hướng nghiên cứu liên quan

Bảng dưới đối chiếu ý tưởng phương pháp với phạm vi hiện thực, không so sánh điểm benchmark. Đề tài sử dụng mô hình có sẵn và một corpus riêng, nên không lấy kết quả được công bố trong bài báo làm số liệu của ứng dụng.

| Công trình / hướng tiếp cận | Ý tưởng liên quan | Cách tiếp nhận trong đề tài | Ranh giới kết luận |
| --- | --- | --- | --- |
| Sentence-BERT và embedding đa ngôn ngữ [5], [6] | Biểu diễn câu để so sánh trong không gian vector | Mã hóa trước các đoạn, mã hóa câu hỏi khi tìm kiếm bằng model đa ngôn ngữ có sẵn | Không huấn luyện lại, không tái tạo benchmark trong bài báo |
| Dense Passage Retrieval [4] | Truy xuất đoạn bằng biểu diễn dày của câu hỏi và nguồn | Tổ chức chỉ mục vector và truy vấn ngữ nghĩa | Không cài đặt lại hoặc huấn luyện bộ DPR của tác giả |
| Retrieval-Augmented Generation [3] | Kết hợp bằng chứng truy xuất với mô hình sinh | Điều phối Retriever → context → LLM qua interface độc lập | Pipeline ứng dụng giản lược; không tái hiện toàn bộ cách huấn luyện RAG trong bài gốc |
| Lost in the Middle [7] | Khảo sát ảnh hưởng vị trí bằng chứng trong ngữ cảnh dài | Giới hạn và chọn ngữ cảnh; tách QA cụ thể với tóm tắt toàn tài liệu | Không tự suy ra mức suy giảm của Gemini trên corpus hiện tại |
| BM25 và hợp nhất thứ hạng RRF [13], [14] | Kết hợp khớp từ khóa chính xác với tương đồng ngữ nghĩa và xếp hạng lại ứng viên | Cài đặt BM25 cục bộ theo phạm vi quyền, hợp nhất RRF ($k=60$) và tầng `Reranker` giai đoạn hai; đối chứng định lượng bằng `RetrievalComparisonV2Runner` | Đánh giá trong phạm vi corpus học liệu đã xác minh hash; không ngoại suy thành benchmark đa miền |
| Nghiên cứu RAG tiếng Việt và bảo mật dữ liệu chatbot [16], [17] | Áp dụng kiến trúc RAG cho tài liệu kỹ thuật tiếng Việt và kiểm soát an toàn dữ liệu truy xuất | Tích hợp hỏi đáp học liệu tiếng Việt có thuật ngữ kỹ thuật, kiểm tra quyền đọc theo vai trò và lớp học phần trước khi truy xuất lẫn khi mở nguồn | Không sao chép bộ dữ liệu hay cấu hình bảo mật ngoài phạm vi ứng dụng học tập |

Giá trị riêng của ứng dụng là giữ định danh và trang PDF/đoạn Word xuyên pipeline, kiểm tra nguồn trước khi lưu, áp dụng phạm vi quyền đến cấp lớp học phần, hỗ trợ tự ôn tập chủ động gắn nguồn và gắn kết quả thực nghiệm với snapshot có thể đối chiếu độc lập.

### 1.4.3. Yêu cầu tổng quát đối với hệ thống

Từ bài toán và cơ sở lý thuyết trên, hệ thống Smart Learning RAG cần đáp ứng bốn nhóm yêu cầu. Về nghiệp vụ, hệ thống quản lý tài khoản ba vai trò, ngành, môn học, lớp học phần và học liệu theo mức hiển thị. Về xử lý tri thức, hệ thống tiếp nhận PDF/DOC/DOCX, lập chỉ mục nền, truy xuất lai trong đúng phạm vi quyền và sinh câu trả lời có trích dẫn kiểm chứng được. Về trải nghiệm học tập, người học đọc câu trả lời, mở nguồn tại đúng trang hoặc đoạn, tóm tắt tài liệu dài và tự ôn tập. Về nghiên cứu, hệ thống lưu bộ câu hỏi có phiên bản, chạy thực nghiệm trên chỉ mục tách biệt và xuất kết quả có hash để tái lập. Đặc tả chi tiết các yêu cầu này được trình bày ở mục 2.1.
