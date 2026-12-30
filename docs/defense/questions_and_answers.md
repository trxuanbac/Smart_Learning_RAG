# Câu hỏi và gợi ý trả lời khi bảo vệ

Các câu trả lời dưới đây bám sát mã nguồn và bản thảo nộp hiện hành. Khi trình bày số liệu, mở bảng và manifest của đúng lượt thực nghiệm ở Chương 4 (bao gồm đối chứng V1 và Study V2 trên tập kiểm định đóng băng). Các chỉ số truy xuất, khớp trang nguồn và từ chối OOS đã đo hoàn tất; riêng phiếu chấm ngữ nghĩa thủ công (`answer_evaluation.csv`) giữ minh bạch để chờ người có chuyên môn chấm độc lập. Tài liệu tham khảo [1]–[17] giữ số theo [danh mục luận văn](../thesis/references.md).

## 1. Đóng góp chính của đề tài là gì nếu không huấn luyện mô hình mới?

Đóng góp là một ứng dụng hỏi đáp có phân quyền và nguồn đối chiếu, cùng quy trình đánh giá gắn với mã đã cài đặt. Hệ thống xử lý từ PDF đến vector, chọn context, gọi LLM, kiểm tra chunk ID và mở PDF đúng trang. Phần nghiên cứu lưu snapshot, cấu hình và điều kiện chạy để có thể xem lại. Đây là đóng góp ở mức xây dựng và đánh giá hệ thống; tôi không gọi việc tích hợp API là một kiến trúc LLM mới.

## 2. RAG của đề tài có giống hoàn toàn RAG của Lewis năm 2020 không?

Không hoàn toàn. Công trình [3] nghiên cứu mô hình kết hợp bộ nhớ tham số và truy xuất, có quy trình tinh chỉnh và các cách điều kiện hóa theo tài liệu. Đề tài dùng RAG theo cách ứng dụng: truy xuất bằng chứng, đặt vào prompt rồi gọi mô hình đã có. Không huấn luyện chung retriever và generator, không tái lập benchmark của bài báo. Tôi dẫn công trình để xác định nền tảng, không lấy kết quả của công trình làm số đo của hệ thống.

## 3. Đề tài huấn luyện hay fine-tune thành phần nào?

Đề tài không huấn luyện hoặc fine-tune LLM hay embedding model. Embedding dùng model có sẵn; LLM được gọi qua provider từ cấu hình backend. Việc lập chỉ mục PDF chỉ tính và lưu vector cho dữ liệu, không cập nhật trọng số model. Câu hỏi và `reference_answer` của nghiên cứu cũng không được đưa vào một quy trình học tham số.

## 4. Vì sao lõi RAG tách khỏi tài khoản và HTTP?

Lõi cần thực hiện một nhiệm vụ rõ: nhận câu hỏi, tập tài liệu và dependency rồi trả câu trả lời cùng nguồn. Business service kiểm tra role, ownership và visibility trước khi truyền `document_ids` hợp lệ xuống. Nhờ vậy có thể kiểm thử retrieval, prompt hoặc provider mà không phải dựng toàn bộ HTTP và database. Việc tách lớp không loại bỏ nhu cầu kiểm thử tích hợp; lỗi truyền nhầm phạm vi vẫn phải được kiểm tra tại ranh giới nghiệp vụ.

## 5. Có những bảng nào? Vector nằm ở đâu?

Tám bảng nghiệp vụ lõi là `users`, `majors`, `subjects`, `documents`, `document_chunks`, `conversations`, `messages`, `message_sources`. PostgreSQL lưu metadata, text và quan hệ nghiệp vụ; Chroma lưu vector 384 chiều cùng text/metadata để tìm kiếm. Tệp PDF/Word gốc nằm trong thư mục hoặc volume riêng. Bảy bảng học tập theo vai trò (`study_sets`, `study_attempts`, `saved_citations`, `pinned_questions`, `audit_events` từ migration `1c7e4b92d5a0` và `class_groups`, `class_group_members` từ migration `7d2e9a41c3b8`, cùng các cột mở rộng cho ngân hàng câu hỏi, phiên bản, thùng rác, hẹn giờ mở và đảo đề từ `f31c84b76dae`, `a2f8c4e19d53`) chỉ tham chiếu tới bảng lõi, giữ đúng tổng cộng 15 bảng SQL chuẩn hóa được kiểm tra tự động bởi `audit_project_contract.py`.

## 6. Vì sao vừa có SQL vừa có Chroma? Khi lỗi giữa hai kho thì sao?

Hai kho phục vụ hai kiểu truy vấn khác nhau: SQL quản lý quan hệ, quyền và lịch sử; Chroma tìm đoạn theo vector. File, SQL và Chroma chưa có distributed transaction. Service dùng compensation và trạng thái `FAILED` khi một bước không hoàn tất. Worker hiện tại quét lại `UPLOADED`/`PROCESSING` sau gián đoạn, dọn vector/chunk dở rồi xây lại từ PDF gốc; `FAILED` cần retry tường minh. Process crash vẫn có thể cần kiểm tra dữ liệu còn sót. Vì vậy, tôi không tuyên bố toàn bộ thao tác ba kho luôn nguyên tử; cần sao lưu và phục hồi đồng bộ khi triển khai thực tế.

## 7. Chunk size 500 có phải 500 token không? Vì sao không nối trang?

Đó là 500 ký tự Python; overlap cơ sở là 100 ký tự trong cùng trang. Chunker ưu tiên ranh giới đoạn, rồi câu, cuối cùng mới cắt theo độ dài. Không nối trang giúp mọi chunk giữ một số trang PDF gốc để mở và chấm nguồn rõ ràng. Đổi sang token-based chunking có thể là hướng tiếp theo, nhưng cần đo lại chứ không thể gọi 500 ký tự và 500 token là cùng cấu hình.

## 8. PDF scan hoặc sơ đồ không có text được xử lý thế nào?

Runtime nâng cấp có OCR tùy chọn cho upload mới; mặc định `OCR_ENABLED=false`, nên khi chưa bật thì loader chỉ dùng text trích xuất được và trang chỉ có ảnh không tự trở thành bằng chứng. Khi bật và có đủ tài nguyên, OCR bổ sung text nhận dạng, giữ số trang PDF gốc; nó không hiểu quan hệ trong sơ đồ hoặc bảo đảm nhận dạng đúng. Hai PDF benchmark V1 vẫn giữ corpus và chỉ mục chưa OCR, không tự reindex khi bật cấu hình. Số trang có text có thể khác tổng số trang PDF; tóm tắt và đánh giá phải nói rõ phạm vi này. Chất lượng OCR và tác động tới RAG cần phép đo mới, V2 chưa đo.

## 9. Đổi model embedding nhưng giữ cùng số chiều có dùng lại index được không?

Không thể xem đó là hợp lệ. Cùng số chiều không có nghĩa cùng không gian biểu diễn. Query mới và vector tài liệu cũ có thể không còn so sánh có ý nghĩa. Thiết kế yêu cầu lập lại chỉ mục khi đổi model, ghi model vào provenance và chạy retrieval mới trước generation. Model hiện dùng là `paraphrase-multilingual-MiniLM-L12-v2`, vector đã kiểm tra trong môi trường dự án có 384 chiều.

## 10. Score 0,7 có nghĩa đáp án đúng 70% không?

Không. Score là cosine similarity được adapter chuyển từ cosine distance: `score = clamp(1 − distance, −1, 1)`. Nó đo độ gần trong không gian vector, không phải xác suất đáp án đúng. Đoạn cùng chủ đề có thể điểm cao nhưng không chứa chi tiết cần trả lời. Vì vậy cần kiểm tra retrieval, câu trả lời và nguồn bằng các tiêu chí khác nhau.

## 11. Ngưỡng 0,3 và cấu hình 500/100/5 có phải tối ưu không?

Đây là cấu hình cơ sở được cố định trước khi đọc kết quả bộ kiểm định mới. Pilot hỗ trợ khảo sát, nhưng không đủ để tuyên bố tối ưu cho mọi corpus. Một cấu hình đứng đầu bảng chỉ là tốt nhất quan sát được theo các chỉ số và dữ liệu đã chạy. Muốn hiệu chỉnh threshold phải dùng dữ liệu phát triển riêng; nếu chỉnh sau khi xem test thì cần một tập kiểm định mới để đánh giá lại.

## 12. RAGService lấy gấp ba ứng viên có làm thay đổi kết quả Hit/MRR không?

Thực nghiệm retrieval thuần gọi `Retriever`, không gọi bước heuristic chọn context trong `RAGService`. Khi sinh QA, service lấy mặc định ba lần Top K, tối đa 60, giảm tiêu đề, lời kết và trùng lặp rồi chọn context. Cosine score gốc không bị thay bằng điểm nội bộ. Vì vậy bảng Hit/MRR của retrieval không trực tiếp đo tác động của heuristic; muốn kết luận tác động cần thí nghiệm đối chứng riêng trên bước sinh.

## 13. Tại sao tóm tắt toàn tài liệu không chỉ lấy Top 5?

Câu hỏi tóm tắt thường chung chung; Top 5 có thể chỉ lấy trang mở đầu hoặc vài đoạn giống cách diễn đạt của câu hỏi. `DocumentSummaryService` đọc văn bản đã lập chỉ mục trong đúng phạm vi hội thoại, sắp theo tài liệu và trang: đầu vào tối đa 40.000 ký tự dùng một lượt sinh; tài liệu dài hơn được chia thành tối đa 20 nhóm theo trang (mặc định 12.000 ký tự/nhóm) rồi tổng hợp phân cấp trong trần 1.000 đoạn, 200.000 ký tự và 30 nguồn. Nếu vượt ngân sách, hệ thống thông báo rõ phạm vi thay vì âm thầm cắt bỏ, và mọi bước tổng hợp vẫn kiểm tra chặt định danh `source:chunk_id`.

## 14. Nếu nguồn có thật thì đã chứng minh câu trả lời đúng chưa?

Chưa. Backend xác nhận chunk ID thuộc context và phạm vi; đó là kiểm tra định danh. Nguồn có thể không hỗ trợ đúng khẳng định được dẫn, hoặc chỉ hỗ trợ một phần. Correctness, faithfulness và chất lượng trích dẫn cần được chấm theo nội dung. Với QA chưa có liên kết citation, hệ thống còn giữ cơ chế nguồn dự phòng từ context; phải phân biệt danh sách bằng chứng đã cung cấp với nguồn được mô hình gắn tường minh.

## 15. Vì sao phải dùng parser CommonMark thay vì chỉ tìm chuỗi `source:`?

Liên kết Markdown có nhiều dạng như inline, reference và autolink; một chuỗi trong code hoặc ảnh không nên bị hiểu là citation thật. Backend dùng parser, chỉ lấy đích liên kết và đối chiếu ID với context. Frontend thống nhất cách nhận scheme và decode ID một lần. Cách này tránh chênh lệch cách hiểu giữa hai phía; vẫn không thay thế việc kiểm tra nội dung nguồn có hỗ trợ câu trả lời hay không.

## 16. ADMIN có quyền đọc mọi hội thoại và tài liệu riêng không?

ADMIN có thể quản lý, đọc tài liệu `PRIVATE` theo chính sách tài liệu, nhưng không có ngoại lệ để đọc hội thoại của người khác. Hội thoại luôn kiểm tra chủ sở hữu. JWT cũng không được dùng như nguồn role vĩnh viễn: role và trạng thái hoạt động được đọc từ SQL mỗi request. Đây là hai lớp quyền khác nhau, không thể suy từ quyền quản lý tài liệu sang quyền xem lịch sử cá nhân.

## 17. Quyền lớp học phần (SUBJECT RBAC) và chọn đa tài liệu trong hội thoại môn hoạt động thế nào?

Với môn bật kiểm soát lớp học phần (`SubjectMembershipService`), chỉ giảng viên được phân công mới được tải tài liệu `SUBJECT` lên môn đó và chỉ sinh viên đã đăng ký lớp mới được đọc, hỏi đáp hoặc làm bộ ôn tập của môn. Trong hội thoại phạm vi `SUBJECT`, mặc định hệ thống truy vấn trên toàn bộ tài liệu `READY` được chia sẻ của môn (đảm bảo độ phủ đa tài liệu trong `select_qa_context`); ngoài ra người học có thể dùng cột `selected_document_ids` (`ChatSourcePicker`) để chọn lọc một tập con giáo trình của môn (hoặc kết hợp tài liệu `PRIVATE` của chính mình) mà không làm lộ tài liệu cá nhân cho người khác. Tài liệu `PRIVATE` của người khác luôn bị loại ở tầng SQL trước khi gọi RAG.

## 18. Có lịch sử hội thoại thì có hiểu câu hỏi tiếp nối như “còn cái kia” không?

Runtime nâng cấp nhận diện một số câu nối tiếp bằng quy tắc và bổ sung chủ đề từ các câu USER trước trong cùng hội thoại đã kiểm tra ownership; mặc định tối đa ba câu và 2.000 ký tự. Không có lượt gọi LLM riêng để viết lại, và lịch sử ASSISTANT không được dùng làm bằng chứng. Đây là hỗ trợ có giới hạn, không phải bảo đảm hiểu mọi câu như “còn cái kia”; câu hỏi tự đủ nghĩa vẫn đáng tin cậy hơn khi ngữ cảnh mơ hồ. Kết quả retrieval V1 thuộc trước nâng cấp, chưa đo chất lượng follow-up mới; V2 chưa đo và cần đánh giá riêng.

## 19. Bộ kiểm định mới độc lập tới mức nào?

Bộ mới có 30 câu, gồm 24 câu trong phạm vi và 6 câu ngoài phạm vi; 24 câu trong phạm vi dùng các trang nguồn chuẩn khác các trang chuẩn của bộ phát triển. Câu hỏi và cấu hình cơ sở được cố định trước khi đọc kết quả kiểm định. Tuy nhiên, cả hai bộ dùng cùng hai PDF và cùng lĩnh vực; không thể gọi đó là kiểm định ngoài miền. Không trùng trang chuẩn cũng không chứng minh mọi nội dung và thuật ngữ giữa hai bộ hoàn toàn độc lập.

## 20. Ai tạo và duyệt nhãn? Có thiên lệch khi trợ lý hỗ trợ không?

Trạng thái hiện tại là trợ lý hỗ trợ xây dựng và đối chiếu nguồn, `ASSISTANT_SOURCE_REVIEWED`; chưa ghi nhận người dùng hoặc giảng viên duyệt độc lập. Validator chỉ kiểm tra format, nguồn và giới hạn trang, không chứng nhận đáp án chuẩn. Điều này có thể gây thiên lệch trong cách đặt câu và chọn trang. Tôi công bố giới hạn này và xem duyệt độc lập, sửa nhãn có ghi revision là bước cần thiết trước khi mở rộng kết luận.

## 21. Vì sao Top K = 3 không có Hit@5? MRR ở các K có so trực tiếp được không?

Không quan sát hạng 4–5 thì không đo được Hit@5; ô đó là null hoặc “Chưa đo”, không phải 0. MRR được cắt tại Top K thực sự truy xuất nên phải ghi MRR@3 hoặc MRR@5. Khi so khác cutoff, chênh lệch có thể một phần do phạm vi quan sát khác nhau. Xếp hạng chính theo Hit@5 chỉ nhận cấu hình đủ phép đo này; việc loại khỏi bảng chính không có nghĩa cấu hình Top 3 chất lượng bằng 0.

## 22. Một hit đúng trang có đủ cho câu so sánh nhiều trang không?

Chưa đủ. Quy tắc hiện tại tìm cặp UUID và trang tham chiếu đầu tiên, trong khi một câu tổng hợp có thể cần nhiều bằng chứng. Hit chỉ nói rằng đã tìm thấy trang được gán chuẩn trong cutoff, không nói đủ toàn bộ đáp án. Có thể có nguồn tương đương ở trang khác nhưng vẫn bị tính miss. Hướng phù hợp là nhãn nhiều nguồn và đánh giá độ bao phủ bằng chứng theo câu hỏi hoặc từng khẳng định.

## 23. Câu ngoài phạm vi được đo thế nào? Có tính vào Hit/MRR không?

Câu OOS không có nguồn chuẩn nên không nằm trong mẫu số Hit/MRR, nhưng vẫn có thể đo thời gian truy xuất. Refusal hiện dùng quy tắc nghiêm ngặt: sau trim, đáp án phải đúng câu từ chối chuẩn. Cách từ chối gần nghĩa không tự tính là đạt. Candidate vượt ngưỡng chỉ báo nguy cơ, chưa chứng minh mô hình đã bịa; phải xem đầu ra thực. Cần xem cả câu trong phạm vi bị từ chối nhầm.

## 24. Hơn 2.000 kiểm thử backend và gần 600 kiểm thử frontend đạt có chứng minh chatbot trả lời đúng học thuật không?

Bộ kiểm thử tự động trên bản nộp gồm hơn **2.000 ca kiểm thử backend** (lõi RAG, nghiệp vụ trên SQLite & PostgreSQL 18, đánh giá, vận hành), gần **600 ca kiểm thử frontend** (Vitest), bộ kịch bản đầu–cuối Playwright trên cả màn hình `1440px` và `390px`, cùng **70/70 mục hợp đồng kiến trúc** (`audit_project_contract.py`, 128 API `/api/v1`) đạt `CORRECT`.

Các con số này chứng minh **độ tin cậy kỹ thuật**: phân quyền không rò rỉ, trích dẫn bịa bị từ chối trước khi lưu, giao dịch lỗi được rollback và giao diện hoạt động đúng. Chúng dùng dependency/LLM giả lập có kiểm soát nên **không thay thế** kết quả thực nghiệm học thuật. Chất lượng truy xuất và sinh câu trả lời thực tế được đo độc lập ở Chương 4 trên tập kiểm định đóng băng Holdout V2 (`Hit@5 = 24/24 = 100%`, `Hit@1 = 23/24 = 95,83%`, khớp trang nguồn Gemini `23/24`, từ chối đúng câu ngoài phạm vi `6/6 = 100%`).

## 25. Generation bị HTTP 429 thì nên báo kết quả thế nào?

Phải giữ lượt đó ở trạng thái `FAILED` và nói rõ lỗi phía dịch vụ LLM đang ngăn hoàn tất đánh giá sinh. Không đổi lỗi thành câu trả lời rỗng, điểm 0, tỷ lệ từ chối đúng hoặc một run thành công. Retrieval hoàn tất vẫn là bằng chứng độc lập vì nó không gọi LLM. Khi dịch vụ sẵn sàng, tạo lượt mới với điều kiện đã ghi; không sửa lịch sử thất bại hoặc âm thầm ghép các phần từ lượt khác.

## 26. Tái lập nghiên cứu dựa vào những dữ liệu nào?

Cần dataset revision, câu hỏi đã cố định, PDF snapshot giữ UUID/tên gốc, SHA-256, cấu hình chunk/Top K, model embedding, provider/model sinh, threshold, ngân sách đầu ra và phiên bản answer policy. Bảng, hình và CSV phải cùng run. Snapshot giúp đọc lại nguồn mà không phụ thuộc PDF live còn tồn tại. Vẫn có giới hạn về phiên bản model từ nhà cung cấp và tính không xác định của generation; lưu provenance không bảo đảm từng lần chạy giống từng byte.

## 27. Tài liệu chứa chỉ dẫn độc hại hoặc HTML thì hệ thống có an toàn tuyệt đối không?

Prompt tách chỉ dẫn khỏi dữ liệu và coi text tài liệu là không đáng tin cậy; backend kiểm tra nguồn, frontend bỏ HTML tùy ý và ảnh từ xa. Đây là các biện pháp giảm thiểu, không phải chứng minh LLM luôn chống được prompt injection. PDF mở qua route có xác thực, không qua thư mục static công khai. Khi mở rộng cần tiếp tục đánh giá tình huống tấn công, quyền truy cập và việc mô hình suy diễn ngoài evidence.

## 28. Nếu chỉ được phát triển thêm ba việc, ưu tiên gì?

Trước hết là duyệt nhãn và chấm câu trả lời độc lập để tăng độ tin cậy của đánh giá. Tiếp theo là hỗ trợ nguồn phức tạp: OCR có kiểm chứng và nhãn nhiều trang, nhiều đoạn cho câu tổng hợp. Cuối cùng là mở rộng vận hành từ worker nền và phục hồi hiện có sang quy mô lớn hơn, theo dõi chi phí/độ trễ và đánh giá tải. Mỗi thay đổi cần bộ kiểm định phù hợp; không nên thêm tính năng rồi mặc nhiên tuyên bố chất lượng tăng.

## 29. Upload trả HTTP 201 thì đã hỏi được PDF chưa? Worker và phục hồi có giới hạn gì?

Chưa. `POST /api/v1/documents` trả **HTTP 201** sau khi lưu PDF và metadata, mặc định xếp `UPLOADED`/`QUEUED` vào hàng đợi bền vững trong SQL. Worker dùng session riêng, xử lý lần lượt và lưu công đoạn thực tế: `CLEANUP`, `LOADING`, `OCR` nếu bật, `CLEANING`, `CHUNKING`, `EMBEDDING`, `STORING`, rồi mới `READY` khi vector và chunk SQL đã được ghi. UI hiển thị công đoạn và số lần xử lý, không dựng phần trăm; chỉ cho hỏi khi `READY`. Đóng tab không hủy việc trên server.

Migration `67ad48c12ef0` chỉ thêm `processing_stage`, `processing_error`, `processing_attempts` vào `documents`; vẫn tám bảng nghiệp vụ và bốn trạng thái `UPLOADED`/`PROCESSING`/`READY`/`FAILED`. Gián đoạn để lại việc chờ được quét lại và phục hồi từ PDF gốc; không tự reindex tài liệu `READY` hoặc tự thử lại `FAILED`. `POST /api/v1/documents/{document_id}/retry` trả **HTTP 200** chỉ cho chủ upload hoặc ADMIN và chỉ với `FAILED`, đưa lại về `UPLOADED`/`QUEUED`; tranh chấp khóa hoặc trạng thái không hợp lệ trả 409. Số lần xử lý tăng khi worker thực sự bắt đầu.

Đây là một coordinator cục bộ với embedded Chroma, cần cùng database và shared local storage. Khóa `flock` của worker và từng tài liệu phối hợp xử lý/retry/xóa; kiểm tra PID và khóa phục vụ quy trình backup, không chứng minh an toàn đa host hoặc chặn được mọi writer bên ngoài. Khi backup/restore phải dừng toàn bộ API, worker và CLI ghi dữ liệu, giữ PostgreSQL chạy; khóa không thay thế việc dừng writer. Quy trình tại [BACKUP_RESTORE](../BACKUP_RESTORE.md) chỉ phục hồi vào database và thư mục cô lập, không tự chuyển dữ liệu live.

Đợt backup/restore PostgreSQL thật ngày 22/10 đã đối chiếu đủ số dòng của tám bảng, hash hai PDF gốc và đường dẫn PDF được remap sang uploads cô lập. Kiểm tra tiếp ngày 23/10 xác nhận **97 hash payload filesystem khớp trước khi mở Chroma đã phục hồi**; sau đó Chroma có **115 chunks, vector 384 chiều**. Đây là bằng chứng phục hồi dữ liệu, không phải phép đo chất lượng RAG. Docker ngày 22 và 23/10 có ba container Healthy trong project cô lập, dùng embedding fixture BoW và không có key LLM; HTTP smoke ngày 23/10 đã đạt cho upload nền, retry, tải PDF và xóa; 50 GET metadata có điều tiết đều trả 200 sau tách ngân sách đọc/ghi Nginx. Chưa tuyên bố tải cực đại, chất lượng LLM hay triển khai production thành công.

## Word có cần chuyển thành PDF để hỏi đáp không?

Không. DOCX đọc đoạn/bảng từ XML và OCR raster tùy chọn; DOC xuất văn bản UTF-8 tạm bằng LibreOffice, giữ nguyên tệp gốc. Word trích dẫn theo đoạn logic, PDF theo trang vật lý. Snapshot đoạn tại lúc index giúp nâng cấp OCR không làm dịch vị trí nguồn cũ. DOC binary chưa OCR ảnh và OCR không hiểu ngữ nghĩa sơ đồ.

## Vì sao tải lại một tệp không tạo tài liệu mới?

SHA256 cùng nội dung được đối chiếu trong cùng chủ tải, visibility và môn, sau kiểm tra nguyên bản. Backend dùng lại ID/tên/trạng thái, không tính thêm quota hoặc tự retry FAILED; trả200 reused=true. Tài khoản khác không biết tệp đó đã có, vì không dò trùng xuyên người dùng. Khóa tải phù hợp một coordinator/storage, không tự bảo đảm điều phối đa máy.

## Nút hữu ích có thay phép chấm chất lượng học thuật không?

Không. Đó là ý kiến chủ hội thoại, có thể sửa/gỡ và chưa được chuyên gia xác minh. Correctness, faithfulness, citation và hành vi OOS cần đầu ra thật, nhãn/rubric phù hợp và người chấm. Word/chéo ngôn ngữ có tooling/sidecar riêng nhưng hiện chưa có kết quả mới; retrieval V1 không được hồi tố thành điểm của các chức năng này.

## Thống kê lớp có làm lộ câu hỏi của từng sinh viên không?

Không trả định danh người hỏi. Thống kê chỉ tính hội thoại của tài khoản `STUDENT` trong môn, nên câu hỏi thử của giảng viên không làm lệch số liệu. Số đếm, trang được trích nhiều và từ khóa luôn hiện; nội dung câu hỏi (gần đây và bị đánh giá chưa hữu ích) chỉ trả khi ít nhất ba người học đã hỏi trong khoảng thời gian được chọn. Ngưỡng này giảm khả năng nhận ra một người qua câu hỏi, nhưng không phải bảo đảm ẩn danh tuyệt đối khi lớp rất nhỏ hoặc câu hỏi chứa thông tin cá nhân.

## Vì sao bảy bảng học tập không lưu vào tệp JSON như lớp học phần?

Bộ ôn tập, lượt luyện, nhóm lớp, sổ tay, câu hỏi ghim và nhật ký cần khóa ngoại, xóa dây chuyền, ràng buộc duy nhất và truy vấn tổng hợp theo môn. Đó là dữ liệu quan hệ, nên lưu trong PostgreSQL bằng migration riêng là chuẩn hơn. Chính sách lớp học phần là cấu hình nhỏ theo môn, đọc ở mọi request, nên vẫn giữ trong sidecar có khóa tệp.

## Kết quả từng câu của bộ ôn tập được tính thế nào? Có lộ tên sinh viên không?

Hệ thống chỉ lấy lượt làm đầu tiên của mỗi sinh viên, vì các lượt luyện lại thường có điểm cao hơn và sẽ che mất chỗ lớp thật sự hiểu sai. Với mỗi câu, giảng viên thấy tỉ lệ đúng và số sinh viên chọn từng phương án; một phương án sai được chọn nhiều là dấu hiệu hiểu nhầm cần giảng lại. Có thể lọc theo nhóm lớp. Kết quả chỉ trả số đếm, không trả tên hay mã sinh viên, và chỉ người quản lý môn xem được.

## Sinh viên có sửa được điểm gửi lên không?

Không. Khi lượt làm kèm đáp án từng câu, server tra lại đáp án đúng trong chính bộ ôn tập và tự tính `correct_count`; số do trình duyệt gửi bị bỏ qua. Câu không thuộc bộ bị từ chối. Thời điểm nộp do server ghi, nên cờ nộp muộn so với hạn cũng do server quyết định. Bộ đếm ngược trên trình duyệt chỉ hỗ trợ người làm; hệ thống chưa phải phần mềm thi có giám sát.

## Lịch ôn lại câu sai hoạt động ra sao?

Theo kiểu hộp Leitner: câu trả lời sai về hộp đầu và đến hạn ôn ngay; mỗi lần đúng lên một hộp với khoảng chờ 1, 3 rồi 7 ngày; đúng bốn lần liên tiếp thì coi là đã nhớ chắc, sai lại thì về hộp đầu. Lịch được tính khi đọc từ đáp án đã lưu của 300 lượt gần nhất, không cần bảng lịch riêng, nên luôn khớp với lịch sử làm bài.

## Khi bật đảo câu hỏi và phương án A–D để chống nhìn bài, thống kê phương án sai của giảng viên có bị lệch không?

Không bị lệch. Khi bộ đề bật `shuffle_questions`, trình làm bài (`Player`) sinh hoán vị xác định theo phiên làm bài của từng sinh viên cho cả thứ tự câu hỏi lẫn bốn vị trí hiển thị A–D, nhưng vẫn giữ ánh xạ ngược từ vị trí hiển thị về chỉ số phương án gốc (`0..3`) trong `study_sets.items`. Khi nộp bài, payload `answers` gửi về server đúng `item_id` và chỉ số phương án gốc đã chọn, nên hàm chấm điểm trên server, biểu đồ phân bố A–D trên `StudySetResultsPage` và báo cáo xuất Excel (`.xlsx`) luôn phản ánh chính xác nội dung phương án mà sinh viên thực sự chọn.

