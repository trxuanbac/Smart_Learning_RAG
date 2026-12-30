# CHƯƠNG 2. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

Chương này phân tích yêu cầu nghiệp vụ và mô hình phân quyền, sau đó trình bày kiến trúc tổng thể, mô hình dữ liệu, đặc tả API và thiết kế các luồng xử lý học liệu, truy xuất, hỏi đáp, tóm tắt, định vị nguồn và thực nghiệm.

## 2.1. Phân tích yêu cầu nghiệp vụ và phân quyền theo học phần

### 2.1.1. Tác nhân và tình huống sử dụng

Hệ thống được thiết kế cho ba nhóm người dùng đã đăng nhập. Sinh viên tìm học liệu, tải tài liệu riêng, tạo hội thoại và hỏi đáp. Giảng viên dùng các chức năng hỏi đáp, chia sẻ tài liệu theo môn học và có không gian giảng dạy riêng: theo dõi hoạt động ẩn danh của lớp, ghim câu hỏi gợi ý, soạn và phát hành bộ ôn tập cho môn mình phụ trách. Quản trị viên quản lý tài khoản, danh mục, tài liệu và không gian nghiên cứu, đồng thời theo dõi mức sử dụng theo môn và nhật ký thao tác. Mỗi nhóm có workspace riêng trên giao diện; quyền thực tế luôn được kiểm tra lại tại backend để các thao tác gọi API trực tiếp vẫn tuân thủ cùng chính sách.

Một tình huống sử dụng tiêu biểu bắt đầu khi người học chọn PDF đã xử lý xong và tạo hội thoại. Người học đặt câu hỏi, đọc câu trả lời, chọn trích dẫn rồi mở PDF ở trang liên quan. Khi cần khái quát, người học dùng thao tác tóm tắt trong cùng phạm vi. Nếu đang hỏi theo môn học, phạm vi là tập học liệu sẵn sàng và được chia sẻ của môn đó; nếu đang hỏi tài liệu riêng, phạm vi là đúng tài liệu cá nhân đã chọn. Phạm vi được xác định từ hội thoại phía server, không lấy từ chỉ dẫn tùy ý trong câu hỏi.

### 2.1.2. Yêu cầu chức năng

Các yêu cầu chức năng chính được tổng hợp trong Bảng 2.1. Mã yêu cầu giúp liên hệ giữa thiết kế, cài đặt và kiểm chứng, không phải tên endpoint mới.

*Bảng 2.1. Các yêu cầu chức năng chính.*

| Mã | Yêu cầu | Điều kiện quan sát được |
| --- | --- | --- |
| CN01 | Đăng ký, đăng nhập, đọc thông tin tài khoản | Không trả mật khẩu hoặc password hash; tài khoản bị khóa không tiếp tục dùng token |
| CN02 | Quản lý ngành và môn học | Kiểm tra quyền quản trị, mã trùng và ràng buộc khóa ngoại |
| CN03 | Tiếp nhận, xử lý và xóa PDF | Kiểm tra file; hiển thị trạng thái; xóa thông qua service |
| CN04 | Phân tách học liệu theo mức hiển thị | Tài liệu riêng không lọt vào truy xuất trái quyền |
| CN05 | Tạo và quản lý hội thoại theo phạm vi | Chỉ chủ sở hữu đọc, gửi câu hỏi hoặc xóa hội thoại |
| CN06 | Hỏi đáp có nguồn | Truy xuất trong phạm vi; nguồn trả về có định danh backend |
| CN07 | Tóm tắt phần văn bản toàn phạm vi có giới hạn | Có mục cho từng PDF, công bố phạm vi và kiểm tra giới hạn |
| CN08 | Xem bằng chứng | Trích dẫn mở PDF qua API có xác thực tại đúng trang |
| CN09 | Lưu lịch sử hỏi đáp | Nội dung và nguồn được lưu nhất quán; không lưu lượt sinh lỗi |
| CN10 | Chạy và đọc thực nghiệm | Lưu snapshot, cấu hình, revision và kết quả thật của từng lượt |
| CN11 | Phân quyền theo đăng ký lớp học phần và phân công giảng viên | Khi môn bật kiểm soát lớp (`restricted=true`), chỉ GV phụ trách được tải tài liệu `SUBJECT` và chỉ SV đã đăng ký lớp mới được đọc/hỏi đáp/ôn tập |
| CN12 | Tạo trắc nghiệm và Flashcards ôn tập chủ động gắn nguồn | Mọi câu hỏi trắc nghiệm 4 lựa chọn và thẻ lật 3D đều trích dẫn đúng `chunk_id` thuộc tài liệu được phép trong hội thoại |
| CN13 | Bộ ôn tập của lớp và tiến độ học | GV phụ trách soạn bộ ôn tập: sinh câu hỏi có nguồn từ tài liệu chia sẻ của môn (chọn tài liệu, chủ đề, khoảng trang) hoặc tự viết, chọn mức độ câu hỏi, sửa nội dung, phương án và đáp án đúng, giao cho cả môn hoặc một nhóm lớp, đặt thời gian làm bài và hạn, rồi phát hành hoặc thu hồi; xem kết quả từng câu và xuất Word/PDF; SV chỉ thấy bộ đã phát hành của môn được đọc (và của nhóm mình); kết quả luyện tập, đáp án từng câu và lịch ôn lại câu sai được lưu theo từng người |
| CN14 | Sổ tay trích dẫn | Người dùng lưu nguồn của câu trả lời trong hội thoại của chính mình, kèm câu hỏi gốc, đoạn trích và ghi chú; không lưu nguồn của người khác |
| CN15 | Thống kê lớp ẩn danh và câu hỏi ghim | GV xem số câu hỏi, trang được trích nhiều, từ khóa, đánh giá câu trả lời của SV trong môn; nội dung câu hỏi chỉ hiện khi đủ ngưỡng ẩn danh; câu hỏi ghim hiện khi SV mở hội thoại môn |
| CN16 | Giám sát quản trị | ADMIN xem mức sử dụng theo môn, cảnh báo và xử lý lại hàng loạt tài liệu lỗi, tra cứu nhật ký thao tác quản trị |

### 2.1.3. Ma trận phân quyền và đặc tả ca sử dụng

Bảng 2.2 đặc tả ma trận phân quyền của các tác nhân trên những tài nguyên cốt lõi; Bảng 2.3 tóm tắt sáu ca sử dụng trọng tâm của hệ thống.

*Bảng 2.2. Ma trận phân quyền tác nhân theo vai trò và trạng thái lớp học phần.*

| Tác vụ nghiệp vụ / Tài nguyên | `STUDENT` (Chưa ĐK lớp) | `STUDENT` (Đã ĐK lớp) | `LECTURER` (Chưa phân công) | `LECTURER` (GV phụ trách) | `ADMIN` |
| --- | :---: | :---: | :---: | :---: | :---: |
| Tự đăng ký / hủy đăng ký lớp học phần (`allow_self_enroll=true`) | Có | Có | Không | Không | Không (quản lý trực tiếp) |
| Tải lên và hỏi đáp tài liệu cá nhân (`PRIVATE`) | Có (chủ sở hữu) | Có (chủ sở hữu) | Có (chủ sở hữu) | Có (chủ sở hữu) | Có (quản trị metadata) |
| Đọc, hỏi đáp, tóm tắt, tạo Quiz trên học liệu `PUBLIC` | Có | Có | Có | Có | Có |
| Đọc, hỏi đáp, tạo Quiz trên học liệu `SUBJECT` (môn mở) | Có | Có | Có | Có | Có |
| Đọc, hỏi đáp, tạo Quiz trên học liệu `SUBJECT` (môn kiểm soát lớp) | **Từ chối (403)** | **Có** | **Từ chối (403)** | **Có** | **Có** |
| Tải lên học liệu `SUBJECT` vào môn kiểm soát lớp | Từ chối (403) | Từ chối (403) | **Từ chối (403)** | **Có** | **Có** |
| Khóa / mở chế độ tự đăng ký sinh viên của lớp học phần | Từ chối (403) | Từ chối (403) | Từ chối (403) | **Có** | **Có** |
| Phân công giảng viên, bật kiểm soát môn, chạy thực nghiệm RAG | Từ chối (403) | Từ chối (403) | Từ chối (403) | Từ chối (403) | **Có** |
| Tạo, phát hành bộ ôn tập; ghim câu hỏi; xem thống kê lớp (môn kiểm soát lớp) | Từ chối (403) | Từ chối (403) | Từ chối (403) | **Có** | **Có** |
| Luyện bộ ôn tập đã phát hành, đọc câu hỏi ghim (môn kiểm soát lớp) | Từ chối | **Có** | Từ chối | **Có** | **Có** |
| Sổ tay trích dẫn, tiến độ ôn tập của chính mình | Có | Có | Có | Có | Có |
| Mức sử dụng theo môn, nhật ký thao tác | Từ chối (403) | Từ chối (403) | Từ chối (403) | Từ chối (403) | **Có** |

*Bảng 2.3. Đặc tả tóm tắt các ca sử dụng (Use Cases) trọng tâm.*

| Mã UC | Tên ca sử dụng & Tác nhân | Tiền điều kiện (Pre-conditions) | Luồng sự kiện chính & Hậu điều kiện (Post-conditions) |
| --- | --- | --- | --- |
| **UC01** | Tiếp nhận & lập chỉ mục học liệu nền (`STUDENT`, `LECTURER`, `ADMIN`) | Đã xác thực JWT; tệp PDF/DOC/DOCX hợp lệ, dung lượng trong hạn mức. | Kiểm tra quyền tải theo `visibility` và phân công môn → băm SHA-256 chống trùng → ghi bản ghi `UPLOADED/QUEUED` → worker nền trích xuất, OCR (nếu bật), gắn `[Đề mục: Chương > Mục]`, chia đoạn, sinh vector 384 chiều → lưu Chroma và `document_chunks` → chuyển `READY`. |
| **UC02** | Quản lý lớp học phần & đăng ký môn (`ADMIN`, `LECTURER`, `STUDENT`) | Môn học tồn tại trong bảng `subjects`. | `ADMIN` phân công `lecturer_ids` và bật `restricted=true`; `STUDENT` gửi yêu cầu `POST /subjects/{id}/enroll` (khi mở tự đăng ký); quyền đọc `SUBJECT` và hội thoại môn được cập nhật tức thời mà không phát sinh bảng SQL riêng cho thành viên lớp. |
| **UC03** | Hỏi đáp lai hai giai đoạn kèm kiểm chứng nguồn (`STUDENT`, `LECTURER`, `ADMIN`) | Chủ sở hữu hội thoại; tài liệu trong phạm vi ở trạng thái `READY` và còn quyền đọc. | Kiểm tra lại quyền phạm vi → mở rộng câu tiếp nối (nếu có) → `Retriever` hợp nhất `Vector + BM25` bằng RRF → `Reranker` xếp hạng lại ứng viên → chọn context không trùng trang → gọi `LLMProvider` (streaming hoặc JSON) → parser CommonMark xác thực `source:chunk_id` (tự phục hồi tối đa 1 lần nếu thiếu) → commit nguyên tử cặp `messages` và `message_sources`. |
| **UC04** | Sinh trắc nghiệm & Flashcards ôn tập chủ động (`STUDENT`, `LECTURER`, `ADMIN`) | Chủ sở hữu hội thoại; có ít nhất một tài liệu `READY` được phép truy cập. | Lấy mẫu hoặc truy xuất đoạn theo chủ đề yêu cầu → gửi ngữ cảnh có gắn `chunk_id` tới `generate_grounded_quiz` → kiểm tra nghiêm ngặt cấu trúc 4 phương án, chỉ số đáp án đúng và whitelist `chunk_id` có thật → trả bộ câu hỏi trắc nghiệm và thẻ lật 3D mở thẳng đến trang PDF/đoạn Word. |
| **UC05** | Soạn, phát hành bộ ôn tập cho lớp và luyện tập (`LECTURER`, `ADMIN`, `STUDENT`) | GV được phép chia sẻ tài liệu vào môn; môn có tài liệu chia sẻ ở trạng thái `READY`. | GV chọn môn, tài liệu, chủ đề, khoảng trang → `POST /study-sets/draft` sinh câu hỏi có nguồn mà không lưu → GV sửa, sắp xếp, tự viết thêm câu → lưu nháp hoặc phát hành → service kiểm tra quyền quản lý môn, từ chối nguồn `PRIVATE`, nguồn thuộc môn khác và trang không tồn tại → SV thấy bộ đã phát hành của môn được đọc → nộp kết quả vào `study_attempts` kèm đáp án từng câu (server chấm lại, đánh dấu nộp muộn) → trang tiến độ xếp câu sai vào lịch ôn lại → GV xem kết quả từng câu từ lượt đầu của mỗi SV. |
| **UC06** | Xem hoạt động lớp ẩn danh (`LECTURER`, `ADMIN`) | GV phụ trách môn, hoặc môn mở và GV đã chia sẻ tài liệu vào môn. | Chỉ tính hội thoại của tài khoản `STUDENT` trong môn → tổng hợp số câu hỏi, câu trả lời có nguồn, đánh giá, trang được trích nhiều, từ khóa → chỉ trả nội dung câu hỏi khi số SV đã hỏi đạt ngưỡng ẩn danh (3) → không trả định danh người hỏi. |

### 2.1.4. Yêu cầu phi chức năng

Yêu cầu phi chức năng gồm khả năng kiểm thử từng thành phần, tránh lộ dữ liệu nhạy cảm, phản hồi lỗi có kiểm soát và truy nguyên kết quả. Đề tài ưu tiên cấu trúc mô đun có thể thay provider. Nó chưa đặt ra hoặc chứng minh cam kết thông lượng, số người dùng đồng thời hay độ sẵn sàng của một dịch vụ vận hành quy mô lớn. Các giới hạn tài nguyên được biểu diễn thành cấu hình và lỗi rõ ràng để ứng dụng không báo thành công khi chưa hoàn tất công việc.

### 2.1.5. Xác thực và quy tắc phạm vi truy cập

Mật khẩu được lưu bằng Argon2id; JWT mang danh tính và thông tin thời hạn, issuer, audience. Role và `is_active` được đọc từ database mỗi request. Vì vậy, khóa tài khoản hoặc đổi role có tác dụng theo trạng thái hiện tại, thay vì chờ token chứa quyền cũ hết hạn. Đăng ký không cho tự chọn role; các thao tác nhạy cảm thuộc quản trị viên.

`PRIVATE` được đọc bởi người tải hoặc quản trị viên, nhưng quyền quản trị tài liệu không mở rộng thành quyền đọc hội thoại của người khác. Trong scope môn học, chỉ tài liệu `SUBJECT` hoặc `PUBLIC` thuộc đúng môn và đã `READY` được chọn; tài liệu riêng của chính người hỏi cũng không tự nhập vào phạm vi này. Trong `PRIVATE_DOCUMENT`, tài liệu phải là tài liệu riêng do người hỏi sở hữu. Các quy tắc cụ thể giúp tránh việc ghép nhầm quyền đọc file với quyền sử dụng một loại hội thoại.

Trang tài khoản cho phép đổi họ tên và mật khẩu với các điều kiện kiểm tra riêng; người dùng không tự đổi role. Đăng nhập Google xác minh token phía server, còn liên kết vào tài khoản email đã có yêu cầu bằng chứng sở hữu phù hợp. `token_version` trên `users` giúp thu hồi các JWT cũ sau đổi hoặc đặt lại mật khẩu mà không thêm bảng phiên. Khôi phục mật khẩu dùng token ngẫu nhiên, chỉ lưu hash, có thời hạn và chỉ sử dụng một lần. Khả năng gửi thư phụ thuộc SMTP; khi chưa cấu hình, giao diện và API thông báo chưa khả dụng thay vì báo thư đã gửi.

### 2.1.6. Phân quyền theo lớp học phần

`SubjectMembershipService` bổ sung nghiệp vụ lớp học phần mà không thêm bảng SQL: chính sách lớp học phần được lưu bền vững ở sidecar JSON `.subject_memberships.json` đồng bộ bằng khóa tệp độc quyền `flock` và phép thế tệp nguyên tử `os.replace`. Mỗi môn có cờ `restricted` (mặc định `false` để tương thích hoàn toàn với học phần mở), cờ `allow_self_enroll`, danh sách `lecturer_ids` và danh sách `student_ids`. Tầng `DocumentRepository._accessible_query` loại trừ trực tiếp tập `blocked_subject_ids` ngay trong biểu thức SQL `WHERE`, nhờ đó phân trang và `X-Total-Count` chỉ đếm tài liệu được phép đọc. Quyền được tái kiểm tra ở mọi lượt mở tài liệu, gửi tin nhắn và tạo đề ôn tập; sinh viên không bao giờ nhìn thấy danh sách UUID của sinh viên khác trong phản hồi API.

## 2.2. Kiến trúc hệ thống, mô hình dữ liệu và đặc tả API

### 2.2.1. Kiến trúc tổng thể

Hệ thống gồm giao diện web, backend nghiệp vụ, lõi RAG và các kho dữ liệu. Backend tổ chức theo router, service và repository. Router nhận request và serialize response; service thực hiện quy tắc nghiệp vụ, điều phối và transaction; repository thực hiện truy vấn, ghi dữ liệu. Lõi RAG nhận các dependency qua constructor, không biết người dùng, role hoặc kết nối PostgreSQL. Business service tính danh sách `document_ids` hợp lệ rồi mới gọi lõi.

Các khả năng mở rộng như OCR tùy chọn, ngữ cảnh câu hỏi tiếp nối, truy xuất lai, xếp hạng lại, streaming và xử lý tài liệu nền đều được ghép quanh các interface lõi sẵn có. Chúng giữ nguyên tám bảng nghiệp vụ lõi, public interface và ranh giới quyền; các lượt thực nghiệm đã đóng băng không bị hồi tố theo thiết kế mới.

```mermaid
flowchart TB
    U[Trình duyệt React và TypeScript] --> H[FastAPI: router và xác thực]
    H --> B[Business services: quyền, phạm vi, transaction]
    B --> DB[(PostgreSQL: 8 bảng lõi + 7 bảng học tập)]
    B --> F[(PDF và Word gốc trên disk hoặc volume)]
    B --> R[RAGService và DocumentIndexingService]
    R --> E[EmbeddingProvider]
    R --> V[VectorStore: Chroma]
    V --> C[(Vector, text, metadata)]
    R --> P[RAGPromptBuilder]
    R --> L[LLMProvider]
    L --> API[API của nhà cung cấp LLM]
    H --> RS[Research service]
    RS --> SN[(Snapshot và artifacts nghiên cứu riêng)]
```

*Hình 2.1. Kiến trúc thành phần và trách nhiệm lưu trữ.*

Thiết kế này tạo hai ranh giới đáng chú ý. Thứ nhất, nhà cung cấp embedding và LLM được thay qua adapter, không làm router phụ thuộc trực tiếp một SDK cụ thể. Thứ hai, chỉ mục nghiên cứu tách khỏi Chroma của ứng dụng. Thử nhiều cấu hình không ghi đè chỉ mục đang phục vụ người dùng; kết quả nghiên cứu có thể gắn với đúng bản chụp dữ liệu thay vì phụ thuộc các PDF còn đang được quản lý trên giao diện.

Lõi điều phối trực tiếp bằng các class theo hợp đồng, không dùng LangChain.

### 2.2.2. Mô hình dữ liệu nghiệp vụ

PostgreSQL có mười lăm bảng, chia hai nhóm. Tám bảng nghiệp vụ lõi (Bảng 2.4, Hình 2.2) phục vụ tài khoản, danh mục, học liệu và hỏi đáp; bảy bảng học tập theo vai trò (mục 2.4.7, Hình 2.4) được thêm bằng hai migration riêng, chỉ tham chiếu tới bảng lõi và không đổi cột hoặc ràng buộc nào của chúng. Mỗi bản ghi dùng khóa chính UUID và thời điểm tạo theo UTC; những thực thể cần cập nhật có thêm `updated_at`. Các enum giữ nguyên giá trị đã thống nhất trong hợp đồng dự án. Bảng quản lý phiên bản migration của Alembic không được tính là một bảng nghiệp vụ bổ sung.

*Bảng 2.4. Vai trò các bảng nghiệp vụ lõi.*

| Bảng | Vai trò và ràng buộc thiết kế |
| --- | --- |
| `users` | Tài khoản, email duy nhất, password hash, role và trạng thái hoạt động |
| `majors` | Ngành học, mã ngành duy nhất |
| `subjects` | Môn thuộc một ngành; cặp mã môn và ngành duy nhất |
| `documents` | Người tải, môn tùy chọn, tệp gốc, dung lượng, visibility, trạng thái; SHA256 chống trùng và snapshot đoạn Word tại lúc lập chỉ mục |
| `document_chunks` | Text theo chunk, vị trí trang PDF hoặc đoạn Word, chunk index, chunk ID duy nhất và liên hệ vector |
| `conversations` | Chủ sở hữu, tiêu đề, scope và tài liệu hoặc môn phù hợp với scope |
| `messages` | Nội dung/vai trò `USER` hoặc `ASSISTANT`; phản hồi hữu ích/chưa hữu ích tùy chọn của chủ hội thoại |
| `message_sources` | Liên hệ message với tài liệu, chunk tùy chọn, trang và score |

```mermaid
erDiagram
    users ||--o{ documents : uploads
    users ||--o{ conversations : owns
    majors ||--o{ subjects : contains
    subjects ||--o{ documents : groups
    subjects ||--o{ conversations : scopes
    documents ||--o{ document_chunks : contains
    documents ||--o{ conversations : scopes
    conversations ||--o{ messages : contains
    messages ||--o{ message_sources : cites
    documents ||--o{ message_sources : identifies
    document_chunks o|--o{ message_sources : links
```

*Hình 2.2. Quan hệ giữa tám bảng nghiệp vụ lõi; không biểu diễn vector như một cột SQL.*

`documents` giữ tên file gốc để hiển thị nhưng tên file vật lý được tạo riêng. Đường dẫn lưu trữ không xuất hiện trong response công khai. `document_chunks` liên hệ với tài liệu bằng khóa ngoại và duy trì cặp `(document_id, chunk_index)` duy nhất. `message_sources` giữ trang và score để tái hiện nguồn trong lịch sử; nếu chunk bị xóa riêng, khóa ngoại chunk có thể thành null. Giao diện vì vậy phải xử lý trường hợp nguồn không còn văn bản thay vì thay bằng một chunk khác cùng thứ hạng.

Ràng buộc của `conversations` thể hiện sự khác nhau của scope. `SUBJECT` cần `subject_id` và không có `document_id`; cột tùy chọn `selected_document_ids` (migration `e9b42c1a8f31`) cho phép người học mặc định hỏi chung trên toàn bộ tài liệu `READY` của môn hoặc ghim một tập con tài liệu cụ thể ngay trong hội thoại mà không cần tạo bảng phụ. `DOCUMENT` hoặc `PRIVATE_DOCUMENT` cần `document_id`. Trường bắt buộc được kiểm tra cả ở schema và tầng dữ liệu phù hợp. Một hội thoại không thể mang nhãn “theo môn” nhưng lại bí mật sử dụng tài liệu của môn khác.

Khi người tải hoặc `ADMIN` cần điều chỉnh môn học hay phạm vi chia sẻ (`PRIVATE`, `SUBJECT`, `PUBLIC`) sau khi tải lên, `PATCH /api/v1/documents/{document_id}` chỉ cập nhật metadata trong PostgreSQL và giữ nguyên tệp gốc cùng toàn bộ vector đã lập chỉ mục trong Chroma, tránh chi phí nhúng lại. Xóa tài liệu phải đi qua `DocumentService` để điều phối SQL, file và vector. Khóa ngoại cascade xử lý các bản ghi con trong SQL, nhưng không thể tự xóa Chroma hoặc file. Hội thoại gắn trực tiếp với tài liệu bị xóa theo tài liệu; hội thoại theo môn vẫn tồn tại, trong khi nguồn thuộc tài liệu đã xóa không còn. Hành vi này cần được giải thích trong lịch sử để người dùng hiểu vì sao một nguồn cũ không mở lại được.

### 2.2.3. Hợp đồng đối tượng và các interface lõi

`DocumentPage` biểu diễn một trang có `document_id`, `document_name`, `page_number`, `text`. `DocumentChunk` bổ sung `chunk_id`, `chunk_index`; `RetrievedChunk` bổ sung `score`, `rank`. Các model này dùng chung trong pipeline để không phải chuyển qua nhiều kiểu nguồn không thống nhất. Số trang bắt đầu từ 1, chunk index từ 0, rank từ 1; text không được rỗng hoặc chỉ có khoảng trắng. Validation không âm thầm sửa nội dung văn bản hợp lệ.

`EmbeddingProvider` có ba thao tác: mã hóa danh sách tài liệu, mã hóa câu hỏi và đọc số chiều. `VectorStore` nhận chunk cùng embedding, tìm kiếm theo vector và danh sách tài liệu, xóa theo tài liệu hoặc làm rỗng collection. `Retriever.retrieve` nhận câu hỏi, Top K, tập ID và ngưỡng tùy chọn; nó không gọi LLM. `LLMProvider.generate` nhận system prompt, user prompt và trả văn bản. `RAGService.ask` điều phối hỏi đáp và giữ interface độc lập HTTP.

Các khả năng mới được ghép thêm quanh interface cũ: processor OCR sau loader, lexical search để hợp nhất thứ hạng và capability streaming native của provider. `RetrievedChunk.score` luôn là cosine thật; `rank` có thể mang thứ tự hợp nhất khi bật hybrid. Không dùng điểm BM25 hoặc RRF thay cosine trong cùng trường score.

Tên model Pydantic `DocumentChunk` tại `app.rag.schemas` và entity ORM tại `app.models.document_chunk` được giữ theo hợp đồng. Chúng đảm nhiệm hai vai trò khác nhau: trao đổi dữ liệu trong pipeline và ánh xạ dữ liệu SQL. Luận văn phân biệt bằng module và ngữ cảnh sử dụng; không tự đổi tên public interface để mô tả một kiến trúc khác mã thực tế.

### 2.2.4. Đặc tả API

Backend cung cấp 128 endpoint nghiệp vụ dưới tiền tố `/api/v1`, xác thực bằng Bearer JWT; chỉ đăng ký, đăng nhập, cấu hình đăng nhập Google và `/health` là công khai. Tài liệu OpenAPI được sinh tự động tại `/api/v1/docs`, còn danh mục đầy đủ được kiểm tra tự động và lưu trong `docs/API_INVENTORY.md`. Bảng 2.5 tóm tắt các nhóm endpoint.

*Bảng 2.5. Các nhóm API chính.*

| Nhóm | Số endpoint | Chức năng tiêu biểu |
| --- | ---: | --- |
| `/auth` | 21 | Đăng ký, đăng nhập mật khẩu/Google, ảnh đại diện, đổi mật khẩu, khôi phục tài khoản, đăng xuất mọi phiên |
| `/users` | 4 | Quản trị viên xem tài khoản, đổi vai trò và trạng thái |
| `/majors`, `/subjects` | 21 | Danh mục ngành, môn; đăng ký lớp học phần, phân công giảng viên, chính sách môn; môn phụ trách, thống kê lớp, câu hỏi ghim, nhóm lớp của môn |
| `/documents` | 13 | Tải lên, đổi phạm vi/môn học không lập chỉ mục lại, đếm theo trạng thái, liệt kê có tìm kiếm/phân trang, tải tệp gốc, xem trước, nội dung đoạn Word, thử lại, xóa |
| `/conversations` | 9 | Tạo, chọn tập tài liệu nguồn trong môn, đổi tên, xóa hội thoại; gửi câu hỏi (JSON hoặc SSE), phản hồi câu trả lời, tạo đề ôn tập |
| `/research` | 25 | Bộ câu hỏi có phiên bản, duyệt nhãn, chạy và đọc thực nghiệm, chấm điểm, xuất kết quả |
| `/study-sets`, `/study-attempts` | 23 | Thư viện bộ ôn tập, ngân hàng câu hỏi riêng theo môn, nhập/xuất Excel (`.xlsx`), AI viết lại từng câu, giao bản sao đa nhóm, hẹn giờ mở, giới hạn số lượt, lịch sử phiên bản, thùng rác; thống kê từng câu, xuất Word/Excel; ghi lượt làm và lịch ôn cách quãng |
| `/class-groups` | 3 | Đổi tên, xóa nhóm lớp và đặt danh sách học viên của nhóm |
| `/notebook` | 5 | Sổ tay trích dẫn: lưu, tìm, ghi chú, xóa nguồn đã lưu |
| `/operations`, `/admin`, `/audit-events` | 4 | Chỉ số vận hành, mức sử dụng theo môn, nhật ký thao tác dành cho ADMIN |

Quy ước phản hồi lỗi được thống nhất: 401 khi xác thực không hợp lệ, 403 khi vi phạm quyền, 404 khi tài nguyên không tồn tại hoặc không được phép thấy, 409 khi xung đột trạng thái, 429 khi vượt hạn mức (kèm `Retry-After`). Danh sách có phân trang trả tổng số bản ghi qua header `X-Total-Count`, tính sau khi áp dụng quyền.

## 2.3. Thiết kế quy trình xử lý học liệu, chia đoạn theo đề mục và truy xuất ngữ cảnh

### 2.3.1. Tiếp nhận tài liệu và trạng thái xử lý

Tài liệu tiếp tục dùng đúng bốn trạng thái `UPLOADED`, `PROCESSING`, `READY`, `FAILED`. Khi bật worker nền, `POST /api/v1/documents` trả HTTP 201 sau khi lưu PDF và metadata với giai đoạn `QUEUED`; phản hồi này xác nhận tiếp nhận, còn máy chủ tiếp tục lập chỉ mục. Chỉ tài liệu `READY` mới được dùng làm ngữ cảnh khi gửi câu hỏi. Client đọc `processing_status` và metadata tiến độ thay vì coi HTTP 201 là xử lý đã hoàn tất. Những lỗi như không trích xuất được text hợp lệ, provider embedding lỗi hoặc kho vector không ghi được phải được phản ánh bằng trạng thái tương ứng.

Migration `67ad48c12ef0` bổ sung ba cột vào `documents`: `processing_stage`, `processing_error` và `processing_attempts`. Giai đoạn và lỗi có thể null; số lần xử lý không âm, mặc định 0. Không thêm enum trạng thái, bảng job hoặc bảng nghiệp vụ thứ chín. Các giai đoạn như dọn dữ liệu dở, đọc PDF, OCR khi bật, chuẩn hóa, chia đoạn, embedding và lưu được báo khi bước thật bắt đầu; giao diện hiển thị nhãn ngắn, số lần xử lý và thông báo lỗi an toàn, không ước lượng phần trăm. Tài liệu `READY` cũ giữ nguyên, không bị reindex hoặc gán tiến độ giả.

Worker xử lý tuần tự bằng session SQL độc lập với request và chỉ tải model khi có việc. Khi khởi động lại, nó đọc các bản ghi `UPLOADED` hoặc `PROCESSING`, dọn vector/chunk chưa hoàn chỉnh rồi xây lại từ PDF gốc; không tự xử lý lại `FAILED`. Người tải hoặc `ADMIN` có thể yêu cầu `POST /api/v1/documents/{document_id}/retry` cho tài liệu `FAILED`; phản hồi HTTP 200 đưa tài liệu trở về hàng đợi. Khóa trên filesystem phối hợp worker, retry và xóa; thao tác xung đột trả lỗi có kiểm soát. Đây là mô hình một coordinator cục bộ dùng chung SQL và storage, chưa phải hàng đợi phân tán cho nhiều máy.

Giao diện theo dõi các ID đang xử lý ngay cả khi người dùng đổi bộ lọc trạng thái, cập nhật từng tài liệu và giữ dòng hiện có khi lỗi mạng tạm thời. Polling giới hạn số request đồng thời, bỏ phản hồi cũ, dừng với tài liệu đã kết thúc hoặc không còn quyền truy cập, khi ẩn tab và khi rời trang. Nút hỏi đáp chỉ được mở ở `READY`; điều kiện này vẫn được backend kiểm tra lại.

### 2.3.2. Trích xuất, chia đoạn và lập chỉ mục

Loader kiểm tra đường dẫn và định dạng thật, đọc từng trang bằng PyMuPDF rồi bỏ trang không có text. Cleaner chuẩn hóa khoảng trắng mà giữ dấu tiếng Việt, số, dấu câu và nội dung học thuật. Chunker ưu tiên ranh giới đoạn, sau đó ranh giới câu, cuối cùng mới cắt theo chiều dài. Chunk không đi qua hai trang; overlap chỉ nằm trong cùng trang. Chunk ID dùng UUID5 từ metadata và text để cùng đầu vào, thứ tự và tham số tạo cùng định danh.

`PDFOCRProcessor` tùy chọn nằm giữa loader và cleaner, không thay đổi hành vi `PDFDocumentLoader`. Nó đọc lại trang scan hoặc ảnh để bổ sung chữ nhận dạng, giữ text gốc và số trang vật lý. Tài nguyên cục bộ `vie+eng` được chuẩn bị bằng `backend/scripts/setup_ocr.py` theo [hướng dẫn OCR](docs/OCR_SETUP.md). `OCR_ENABLED=false` là mặc định mã nguồn; bật lên chỉ áp dụng upload mới, không reindex tài liệu cũ hoặc sửa corpus nghiên cứu. OCR không xác nhận các ký tự nhận dạng là đúng và không hiểu quan hệ trong hình ảnh.

`DocumentIndexingService` gọi loader, processor OCR nếu có, cleaner, chunker, embedding rồi vector store. Tầng nghiệp vụ dùng `IndexingVectorStore` quan sát các chunk thực đã ghi để lưu metadata SQL và duy trì tên tài liệu gốc. Số lượng, số chiều và tính hữu hạn của vector được kiểm tra trước khi ghi. Cơ chế upsert tránh nhân bản cùng chunk ID, nhưng đổi nội dung hoặc cấu hình có thể sinh ID mới; lập lại chỉ mục cần xóa dữ liệu cũ có kiểm soát thay vì giả định upsert tự dọn mọi phiên bản.

SQL, file và Chroma không có distributed transaction. Thiết kế dùng compensation, trạng thái lỗi và phục hồi hàng đợi từ PDF gốc để xử lý thất bại qua nhiều kho. Điều này giảm khả năng để lại tài liệu trông như sẵn sàng khi chưa hoàn chỉnh, nhưng không tương đương cam kết nguyên tử khi process bị dừng ở bất kỳ thời điểm nào. Nhật ký, kiểm tra trạng thái và sao lưu offline khi mọi writer đã dừng vẫn cần khi vận hành; khóa cục bộ không thay thế quy trình phục hồi được kiểm chứng.

### 2.3.3. Nguồn Word và chống tải trùng

Tệp DOCX được đọc trực tiếp từ XML theo thứ tự đoạn và hàng bảng; ảnh raster nhúng được OCR khi cấu hình bật. DOC nhị phân xuất văn bản UTF-8 tạm qua LibreOffice. Cả hai luồng giữ nguyên tệp gốc và không chuyển Word thành PDF. Field `page_number` trong các domain object giữ nguyên interface nhưng mang số đoạn logic đối với Word; mọi nơi trình bày phải ghi Đoạn/Segment. PDF tiếp tục mang nghĩa trang vật lý.

Snapshot đoạn Word được lưu cùng transaction hoàn tất lập chỉ mục trong `documents.word_source_segments`. Khi mở nguồn, server trả đúng đoạn đã dùng, kiểm tra quyền và tính toàn vẹn tệp, không chạy lại OCR theo cấu hình mới. Tài liệu cũ chưa có snapshot dùng cách đọc native-only cũ để tránh dịch số đoạn. Snapshot chỉ lưu văn bản trong cơ sở dữ liệu nghiệp vụ đã có, không tạo thêm bảng hoặc sửa bản gốc.

Chống trùng sử dụng SHA256 nội dung cùng tên gốc trong phạm vi cùng người tải, visibility và môn. Khóa tải theo tài khoản ngăn hai request đồng thời tạo bản sao; tệp gốc được kiểm tra lại trước khi tái sử dụng. Upload mới trả HTTP 201; dùng lại tài liệu trả 200 và `reused=true`, không đổi trạng thái, tính lại quota hoặc tự xử lý lại tài liệu lỗi. Tệp cùng nội dung nhưng khác tên được lưu riêng để giữ đúng tên mới, có tính quota. Hash nội bộ không trả về cho trình duyệt và không dò trùng giữa các tài khoản. Đây là chống trùng nội dung trong một phạm vi, không phải giao dịch phân tán nhiều máy.

### 2.3.4. Ngữ cảnh đề mục và truy xuất hai giai đoạn

Module `heading_context.py` nhận diện phân cấp chương/mục của giáo trình tiếng Việt và tiếng Anh (hoặc cây XML `heading_path` từ `WordStructureSidecar`), gắn tiền tố `[Đề mục: Chương > Mục]` vào các trang/đoạn kế thừa trong lúc lập chỉ mục mà giữ nguyên `word_source_pages` đóng băng để không làm lệch vị trí trích dẫn. Sau bước truy xuất ứng viên (`Vector + BM25 + RRF`), tầng `Reranker` (`HybridAcademicReranker` cục bộ không cần mạng hoặc `CrossEncoderReranker` thần kinh tải lười) chấm điểm cặp câu hỏi – đoạn văn theo độ phủ IDF của thuật ngữ chuyên môn, cụm từ liền kề, mã lệnh kỹ thuật và sự khớp đề mục, cập nhật lại thứ tự `rank` trước khi chọn ngữ cảnh mà vẫn bảo toàn giá trị tương đồng cosine gốc trong `RetrievedChunk.score`.

Đối với câu hỏi cụ thể, service lấy thêm ứng viên với số lượng mặc định gấp ba Top K và tối đa 60. Bước chọn ngữ cảnh giảm đoạn chỉ có tiêu đề hoặc lời cảm ơn, giảm trùng lặp và ưu tiên phân bố trên những trang có nội dung. Đây là heuristic được cài đặt để cải thiện đầu vào sinh, không phải mô hình reranker đã huấn luyện. Điểm xếp nội bộ không ghi đè cosine score của nguồn.

`RAG_HYBRID_ENABLED` và `RAG_RERANKER_ENABLED` điều khiển hai giai đoạn này. Khi bật truy xuất lai, BM25 cục bộ chỉ tìm trong các tài liệu được phép, giới hạn mặc định 5.000 đoạn và trả lỗi khi vượt thay vì tìm trên một corpus thiếu. Thẻ nguồn và lịch sử vẫn sắp theo cosine để người đọc đối chiếu. Mức đóng góp của từng giai đoạn được đo riêng trong Chương 4.

## 2.4. Thiết kế luồng hỏi đáp, tóm tắt, định vị nguồn đối chiếu và nhật ký thực nghiệm

### 2.4.1. Luồng hỏi đáp và kiểm soát ngữ cảnh

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant W as Giao diện
    participant B as ChatService
    participant R as RAGService
    participant V as Retriever và Chroma
    participant L as LLMProvider
    participant D as PostgreSQL
    U->>W: Gửi câu hỏi trong hội thoại
    W->>B: POST message kèm Bearer token
    B->>D: Kiểm tra chủ sở hữu và phạm vi
    B->>R: ask với document_ids hợp lệ
    R->>V: Truy xuất ứng viên trong phạm vi
    V-->>R: Chunks và cosine score
    alt Không có context phù hợp
        R-->>B: Thông báo thiếu thông tin, nguồn rỗng
    else Có context
        R->>L: Prompt chỉ chứa câu hỏi và bằng chứng
        L-->>R: Văn bản trả lời
        R->>R: Kiểm tra định danh trích dẫn
        R-->>B: Câu trả lời và nguồn thật
    end
    B->>D: Lưu cặp message và nguồn trong transaction
    B-->>W: ChatResponse
    W-->>U: Hiển thị và mở PDF khi chọn nguồn
```

*Hình 2.3. Trình tự hỏi đáp; lỗi provider hoặc nguồn không hợp lệ làm lượt lưu bị hủy.*

Hình 2.3 thể hiện đường đi lõi của phản hồi JSON. Trước truy xuất, sau kiểm tra ownership, `ChatService` nhận diện một số câu tiếp nối bằng quy tắc xác định và bổ sung chủ đề từ USER cùng hội thoại, mặc định tối đa ba câu/2.000 ký tự lịch sử. Không gọi LLM viết lại hoặc dùng ASSISTANT làm evidence; message lưu nội dung câu hỏi gốc. Cơ chế bật mặc định bằng `RAG_FOLLOWUP_ENABLED`, chưa phải giải quyết đồng tham chiếu ngữ nghĩa đầy đủ.

Context QA mặc định tối đa 20.000 ký tự; nếu chạm giới hạn, đoạn cuối có thể bị cắt. Prompt dùng JSON giữ Unicode, tách chỉ dẫn với text được coi là dữ liệu không đáng tin cậy. LLM nhận câu hỏi (có thể bổ sung chủ đề USER theo quy tắc) và bằng chứng tài liệu; lịch sử không được coi là bằng chứng. Nếu không có bằng chứng sau lọc, hệ thống trả câu từ chối chuẩn và không gọi LLM. Khi LLM trả đúng câu đó, nguồn cũng rỗng để tránh gợi ý rằng có bằng chứng hỗ trợ một nội dung chưa được trả lời.

Backend chỉ nhận liên kết nguồn có chunk ID thuộc context đã gửi. Với câu QA chưa có citation theo hành vi tương thích, context được dùng làm danh sách nguồn dự phòng; do đó không được diễn giải mọi source card là một trích dẫn được mô hình gắn rõ trong câu. Với yêu cầu tóm tắt, citation bắt buộc, phải bao phủ từng tài liệu và không vượt hạn mức. Nguồn ngoài phạm vi hoặc bị bịa làm phát sinh lỗi trước khi lưu lịch sử.

`RAG_REQUIRE_CITATIONS=false` giữ hành vi QA tương thích trên; bật lên sẽ từ chối câu trả lời QA có nội dung mà thiếu citation rõ. Response tính `evidence_status` mà không thêm bảng DB: `CITED` chỉ khi mọi nguồn trả về đều được dẫn rõ hợp lệ; `RETRIEVED_ONLY` khi có nguồn nhưng không đạt; `NO_SOURCES` khi không nguồn. Đây là ràng buộc cấu trúc, chưa đánh giá nguồn có hỗ trợ từng khẳng định hay không.

Streaming dùng delta Gemini native qua capability bổ sung, giữ `LLMProvider.generate`. Cùng `POST /api/v1/conversations/{conversation_id}/messages` nhận `Accept: text/event-stream`; provider không hỗ trợ hoặc tắt `RAG_STREAMING_ENABLED` trả JSON. Streaming bật mặc định mã nguồn. Quyền tài liệu được kiểm tra lại trước delta; text chỉ là bản tạm tới khi kiểm tra nguồn và lưu hoàn chỉnh. Lỗi/hủy trước commit rollback cặp message. Sau dừng hoặc mất kết nối, frontend đối chiếu lịch sử vì server có thể đã commit, giữ câu hỏi và không tự gửi lại POST.

### 2.4.2. Tóm tắt tài liệu dài

Nhận diện yêu cầu tổng quan toàn tài liệu là bước deterministic. Câu “tóm tắt nội dung chính của tài liệu” đi theo luồng tổng quan; câu hỏi tóm tắt một khái niệm cụ thể vẫn đi theo QA. Luồng tổng quan lấy thêm một ứng viên vượt giới hạn để phát hiện corpus quá lớn, không dùng ngưỡng cosine loại các trang ít giống câu hỏi chung. Sau khi bỏ nội dung chỉ gồm số hoặc lời kết rõ ràng, service sắp theo tài liệu, trang và chunk.

Triển khai mới mặc định giới hạn 1.000 chunks, 200.000 ký tự text toàn phạm vi và 30 nguồn khác nhau. Đầu vào tối đa 40.000 ký tự tiếp tục dùng một lượt sinh; phần dài hơn được chia theo nhóm trang, mặc định 12.000 ký tự mỗi nhóm, tối đa 20 nhóm, rồi tổng hợp. Có thể chọn khoảng trang PDF bao gồm cả trang đầu và trang cuối. Nếu corpus vượt ngân sách hoặc số tài liệu không thể vừa ngân sách nguồn, hệ thống báo giới hạn thay vì âm thầm bỏ phần còn lại. Đầu ra được kiểm tra định danh nguồn ở từng bước; bản tổng hợp phải giữ nguồn thuộc context gốc, mục riêng cho mỗi PDF và công bố phạm vi văn bản đã dùng. Các bước nhóm được giữ nội bộ khi streaming để không ghép bản nháp trung gian vào câu trả lời cuối.

Ngân sách mới được ghi bằng policy `scoped-summary-and-context-v4` khi bật khả năng phân cấp. Snapshot lịch sử không có các trường mới khôi phục giới hạn cũ, trong đó ngưỡng 40.000 ký tự cũng là tổng ngân sách; không tự chuyển các lượt V1 đã cố định sang pipeline mới. Cụm “toàn tài liệu” trên giao diện tiếp tục chỉ phần text đã lập chỉ mục, gồm OCR nếu upload đã được xử lý; hình ảnh hoặc phần chưa nhận dạng có thể còn thiếu. Đây là giới hạn theo ký tự của ứng dụng, không phải một phép đo số token hay cam kết độ đầy đủ ngữ nghĩa của bản tóm tắt.

### 2.4.3. Trình bày và định vị nguồn đối chiếu

Giao diện render Markdown có tiêu đề, danh sách, bảng và code; HTML tùy ý và ảnh từ xa bị loại. Chunk ID là khóa liên hệ bền vững giữa liên kết và danh sách nguồn, không dùng hạng 1, 2, 3 làm danh tính. Nhãn trang lấy từ metadata backend. Khi mở nguồn, giao diện gọi API PDF có Bearer token, tạo blob URL để hiển thị và thu hồi URL khi hết sử dụng. Cách này giữ kiểm tra quyền tại server trong khi vẫn cho phép đối chiếu ngay trong luồng đọc câu trả lời.

Delta streaming chỉ hiển thị text tạm, chưa render Markdown hoặc liên kết; kết quả hoàn tất mới dùng thành phần trình bày trên. Thẻ nguồn và lịch sử sắp theo cosine để đối chiếu, kể cả khi truy xuất bật hybrid; thứ tự này không đại diện cho thứ hạng retrieval thô.

Tài liệu và lịch sử có tìm kiếm, bộ lọc và phân trang phía server; tổng số dòng chỉ tính dữ liệu người dùng được phép đọc. Hội thoại có thể đổi tiêu đề và xuất Markdown/JSON qua kiểm tra ownership. Trong chat, PDF mở cạnh câu trả lời ở màn hình lớn hoặc trong hộp xem trên mobile. Trình đọc nhận blob qua API có xác thực, giữ số trang vật lý, hủy tải cũ khi đổi nguồn và thu hồi URL khi đóng. Chỉ tô sáng khi văn bản tham chiếu khớp thực với text của PDF; trường hợp không khớp, nhiều vị trí khớp hoặc trang scan được giải thích thay vì đoán vùng nguồn. Tô sáng là hỗ trợ định vị, không xác nhận nội dung câu trả lời đúng.

### 2.4.4. Ôn tập chủ động và phản hồi người học

Luồng `POST /api/v1/conversations/{conversation_id}/quiz` tái sử dụng chính cơ chế kiểm tra quyền phạm vi của hội thoại, trích chọn các đoạn văn giàu thông tin (loại bỏ mục lục/lời cảm ơn), yêu cầu LLM sinh cấu trúc JSON gồm câu hỏi, 4 lựa chọn, đáp án đúng, lời giải thích và `source_chunk_id`. Bộ kiểm chứng hậu kỳ đối chiếu từng `source_chunk_id` với tập ngữ cảnh thực đã cấp (cho phép tối đa một lượt sửa định dạng nếu thiếu nguồn) trước khi trả về giao diện. Trên trình duyệt, khung đối chiếu bằng chứng song song cho phép kéo thanh chia tỷ lệ màn hình (`32%–62%`), chuyển nhanh giữa các nguồn trích dẫn và chuyển giữa chế độ làm bài trắc nghiệm chấm điểm tức thời với chế độ thẻ ghi nhớ 3D (*3D Flip Flashcards*).

Phản hồi được lưu bằng các cột nullable trên `messages`. Chỉ chủ hội thoại còn quyền đọc phạm vi được đánh dấu câu ASSISTANT; có thể sửa/gỡ. Ý kiến hữu ích/chưa hữu ích và lý do tùy chọn không sửa câu trả lời, nguồn hoặc nhãn chuẩn. Chúng là tín hiệu sử dụng, không phải phép đo correctness hoặc đánh giá chuyên gia.

### 2.4.5. Không gian thực nghiệm và nhật ký nghiên cứu

Không gian nghiên cứu lưu dataset có revision và các lượt `RETRIEVAL`, `GENERATION`, `OUT_OF_SCOPE`. Một lượt sinh phải tham chiếu lượt truy xuất hoàn tất, cùng phiên bản dataset và cấu hình đã chọn. Snapshot giữ PDF, nhãn, hash và cấu hình; model, policy và giới hạn xử lý được ghi vào manifest. Trạng thái `PENDING`, `RUNNING`, `COMPLETED`, `FAILED` phân biệt việc đã xếp hàng với việc đo xong. Đây là cơ sở kỹ thuật cho thiết kế thực nghiệm ở Chương 4, chưa phải bảo đảm rằng nhãn hoặc điểm thủ công đã được xác nhận độc lập.

ADMIN ghi nhận quyết định cho từng câu bằng một sidecar riêng, không thêm cột vào CSV tám trường. Bản ghi ràng buộc revision, SHA256 của bytes CSV xuất ra, SHA256 PDF và số trang nguồn; danh tính và thời điểm lấy từ phiên đăng nhập và server. Mỗi lần lưu kiểm tra revision để tránh ghi đè quyết định mới hơn. Chỉ khi mọi câu của cùng phiên bản hợp lệ đã được xác nhận, trạng thái mới là `APPROVED`; thay nhãn hoặc nguồn không kế thừa phê duyệt cũ. Trạng thái này thể hiện tài khoản đã chủ động xác nhận, không tự chứng minh người duyệt là chuyên gia hoặc độc lập với người soạn.

Công cụ đối chứng giữ cùng dataset, PDF, embedding, chỉ mục và cấu hình, chỉ thay chế độ vector hoặc hybrid. Mỗi câu được chạy theo cặp với thứ tự luân phiên; thời gian đo bao quanh `Retriever.retrieve`, không bao gồm xây chỉ mục và không có bước warm-up riêng. Báo cáo phân biệt Hit/MRR của câu trong phạm vi với ứng viên trả về cho câu ngoài phạm vi. Web chỉ kiểm tra cấu trúc, hash nội bộ và tính lại chỉ số từ bundle được nhập; nhãn `IMPORTED_UNVERIFIED` không chứng nhận lượt chạy đó thực sự đã xảy ra. Không dùng báo cáo nhập như một kết quả nghiên cứu đã được duyệt.

### 2.4.6. Hạn mức sử dụng và quan sát vận hành

Hạn mức lượt hỏi, lượt tóm tắt, số PDF và dung lượng thuộc tài khoản được kiểm tra ở service. Bộ đếm nằm trong ledger file riêng, dùng file lock, đọc có validation và thay file nguyên tử; dữ liệu lỗi chặn tác vụ thay vì tự cấp lại hạn mức. Khóa tác vụ chat chỉ được nhả khi cả phản hồi và worker sinh native đã kết thúc; dừng nhận trên trình duyệt không được mở thêm lượt song song trong khi provider cũ còn xử lý. Session SQL được rollback và giải phóng sớm khi dừng. Cơ chế dùng chung storage cục bộ và một backend/coordinator, không phải điều phối quota phân tán hoặc hệ thống tính cước provider.

Telemetry ghi route template, trạng thái HTTP, thời gian và request ID; không ghi câu hỏi, đáp án, token hoặc đường dẫn chứa định danh người dùng vào bộ chỉ số. p50/p95 chỉ tính trên cửa sổ mẫu có giới hạn và số liệu reset khi process khởi động lại. Theo dõi đến body cuối phân biệt phản hồi hoàn tất với stream bị gián đoạn; lỗi trước headers được trả an toàn và vẫn có request ID. Những số liệu này hỗ trợ chẩn đoán, chưa phải phép đo tải cực đại, chất lượng RAG hoặc ngân sách sử dụng thực tế của nhà cung cấp.

### 2.4.7. Tính năng học tập theo vai trò, nhóm lớp và nhật ký thao tác

Để giảng viên không chỉ dùng hệ thống như một người học, các tính năng theo vai trò được lưu trong bảy bảng riêng (Hình 2.4). Chúng là dữ liệu quan hệ thật: cần khóa ngoại, xóa dây chuyền và truy vấn tổng hợp, nên không đặt vào sidecar JSON như chính sách lớp học phần. Migration `1c7e4b92d5a0` tạo năm bảng đầu tiên; migration `7d2e9a41c3b8` thêm hai bảng nhóm lớp và các cột nullable cho bộ ôn tập có giờ, hạn và đáp án từng câu; migration `f31c84b76dae` bổ sung các cột `kind` (`set`, `bank`, `version`), `version_of`, `opens_at`, `attempt_limit` và `deleted_at` ngay trên `study_sets` để hỗ trợ ngân hàng câu hỏi độc lập, lịch sử phiên bản, hẹn giờ mở bài, giới hạn số lượt làm và thùng rác khôi phục mà vẫn giữ đúng tổng cộng 15 bảng SQL (tám bảng lõi và bảy bảng học tập).

```mermaid
erDiagram
    subjects ||--o{ study_sets : "bộ ôn tập"
    subjects ||--o{ class_groups : "nhóm lớp"
    class_groups ||--o{ class_group_members : "thành viên"
    users ||--o{ class_group_members : "học viên"
    class_groups o|--o{ study_sets : "giao cho nhóm"
    users o|--o{ study_sets : "người tạo"
    users ||--o{ study_attempts : "lượt luyện"
    study_sets o|--o{ study_attempts : "theo bộ"
    conversations o|--o{ study_attempts : "theo hội thoại"
    users ||--o{ saved_citations : "sổ tay"
    message_sources ||--o{ saved_citations : "nguồn đã lưu"
    subjects ||--o{ pinned_questions : "câu hỏi ghim"
    users o|--o{ audit_events : "người thực hiện"
```

*Hình 2.4. Bảy bảng học tập theo vai trò và khóa ngoại tới bảng lõi.*

`study_sets` giữ danh sách câu hỏi dạng JSON cùng nguồn trang của từng câu; service từ chối câu trích từ tài liệu `PRIVATE`, từ tài liệu của môn khác hoặc trỏ tới trang/đoạn vượt quá số đã lập chỉ mục, nên một bộ ôn tập phát hành cho lớp không làm lộ tài liệu cá nhân. Bản nháp chỉ người quản lý môn thấy; người học thấy bộ đã phát hành nếu đọc được nội dung môn. `study_attempts` lưu điểm và các câu làm sai của từng lượt; khi bộ ôn tập bị xóa, khóa ngoại về `NULL` để lịch sử học của người học không mất. `saved_citations` chụp lại tên tài liệu, trang, đoạn trích và câu hỏi gốc tại lúc lưu; ràng buộc duy nhất `(user_id, message_source_id)` chặn lưu trùng, và xóa hội thoại sẽ xóa các mục liên quan. `pinned_questions` là danh sách có thứ tự, thay toàn bộ trong một transaction.

`class_groups` chia học viên của một môn thành các nhóm, tên nhóm duy nhất trong môn; `class_group_members` chỉ nhận tài khoản `STUDENT` đang hoạt động và được học môn đó. Một bộ ôn tập giao cho nhóm chỉ thành viên nhóm và người quản lý môn thấy; xóa nhóm đưa bộ về phạm vi cả môn. Bộ ôn tập có thể đặt thời gian làm bài (1–180 phút) và hạn hoàn thành. Khi đó mỗi lượt làm gửi đáp án từng câu (`answers`); server chấm lại điểm từ chính bộ ôn tập thay vì tin số do trình duyệt gửi, ghi thời gian làm và đánh dấu `late` khi nộp sau hạn. Từ cùng dữ liệu này, hai chức năng được tính khi đọc mà không cần bảng riêng. Thứ nhất là kết quả từng câu cho giảng viên: chỉ lấy lượt làm đầu tiên của mỗi học viên để lượt luyện lại không làm đẹp số liệu, rồi đếm tỉ lệ đúng và số lần chọn từng phương án, không trả định danh người làm. Thứ hai là lịch ôn lại ngắt quãng cho học viên theo kiểu hộp Leitner: câu sai về hộp đầu và đến hạn ngay, mỗi lần đúng lên một hộp với khoảng chờ 1, 3 rồi 7 ngày, đúng bốn lần liên tiếp thì coi là đã nhớ chắc.

Thống kê lớp được tính khi đọc, không lưu thêm bảng: chỉ đếm hội thoại của tài khoản `STUDENT` trong môn hoặc trên tài liệu của môn, nên câu hỏi thử của giảng viên không làm lệch số liệu. Từ khóa được rút từ các cặp âm tiết liền kề sau khi bỏ hư từ và câu mẫu, ưu tiên cặp xuất hiện nhiều hơn khi hai cặp chồng lấn ("tóm tắt nội dung" tách thành "tóm tắt" và "nội dung", không thành "tắt nội"). Nội dung câu hỏi chỉ được trả khi ít nhất ba người học đã hỏi trong khoảng thời gian được chọn; dưới ngưỡng này giao diện chỉ hiện số liệu đếm, để giảng viên không nhận ra một người học qua câu hỏi của họ.

`audit_events` ghi các thao tác quản trị sau khi service đã commit: tải lên, xử lý lại, xóa tài liệu chia sẻ; đổi vai trò, khóa tài khoản; tạo, sửa, xóa ngành và môn; đổi quyền truy cập môn; câu hỏi ghim và bộ ôn tập. Tài liệu riêng tư của người học không được ghi. Ghi nhật ký lỗi chỉ được ghi log và rollback, không hoàn tác thao tác đã thành công. Tên và vai trò người thực hiện được chụp lại, nên nhật ký vẫn đọc được khi tài khoản đổi vai trò về sau.
