# Kịch bản demo cuối

Tài liệu này là trình tự trình diễn, không phải biên bản đã chạy hoặc bằng chứng các chỉ số đã đạt. Chỉ đọc giá trị đang có trên run thật; trạng thái/kết quả nghiên cứu được ghi riêng tại [RESEARCH_RESULTS](RESEARCH_RESULTS.md). Hướng dẫn thao tác đầy đủ ở [USER_GUIDE](USER_GUIDE.md).

## Chuẩn bị

- Chạy PostgreSQL, migration, backend và frontend theo [RUNBOOK](RUNBOOK.md); dùng tài khoản ADMIN đã được cấp. Không thay `.env` hiện hữu bằng file mẫu.
- Kiểm tra các PDF thực cần demo đã upload và `READY`. Dùng chính tài liệu của ứng dụng; không cần copy sang thư mục corpus CLI.
- Chuẩn bị CSV tám cột đã đối chiếu nguồn, gồm câu trong phạm vi và `OUT_OF_SCOPE` nếu muốn đo cả hai. Giữ nguồn gốc nhãn và xác nhận người/giảng viên duyệt tách biệt; validation hợp lệ chưa có nghĩa nhãn đã được duyệt độc lập.
- Người vận hành cấu hình provider/model và key hợp lệ ở backend nếu muốn chạy generation/OOS thật. Gemini dùng `LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, `LLM_MODEL_NAME` theo [GEMINI_SETUP](GEMINI_SETUP.md); OpenAI dùng key riêng. Khi thiếu key hoặc chưa chọn cấu hình đo, dừng phần đó ở trạng thái chưa đo; không thay bằng fixture/mock trong demo nghiên cứu.
- Giữ `UPLOAD_DIRECTORY`, `CHROMA_PERSIST_DIRECTORY` và `RESEARCH_STORAGE_PATH` riêng biệt. Với storage nghiên cứu, chạy một backend worker/coordinator; giữ volume/thư mục khi restart.

## 1. Phân quyền và hỏi đáp nghiệp vụ

Đăng nhập ADMIN, giới thiệu ngành/môn/tài liệu. Mở một PDF đã READY và giải thích visibility. Nếu cần minh họa quyền, dùng tài khoản STUDENT/LECTURER được cấp sẵn để cho thấy không có quyền vào `/admin/research`, rồi quay lại ADMIN.

Có key thật thì gửi một câu hỏi tự đủ nghĩa trong hội thoại và mở trang nguồn trả về. Chỉ mô tả câu trả lời vừa quan sát; một câu demo không chứng minh chất lượng trên toàn bộ corpus. Nếu chưa có key, trình bày upload/nguồn và phần retrieval nghiên cứu bên dưới.

## 2. Tạo bộ nghiên cứu từ tài liệu hiện có

Mở **Nghiên cứu RAG** → **Tạo bộ dữ liệu mới**. Đặt tên rõ đợt demo, chọn các PDF READY đúng môn/tên/người tải, rồi tạo bộ dữ liệu. Cho thấy tên gốc và số trang; UUID được hệ thống nối nguồn, không cần người dùng tự nhập.

Nhập CSV bằng **Nhập CSV tám cột** → **Nhập câu hỏi**. Mở một câu hỏi trong editor, chọn nguồn và trang gốc để minh họa liên kết. Nếu có lỗi nhãn, sửa theo dòng/trường rồi lưu. Import thay các câu đang lưu, không nối thêm vào cuối.

Nếu muốn minh họa validation, dùng một bộ dữ liệu demo riêng để chỉnh một trang vượt phạm vi, cho thấy lỗi rồi khôi phục đúng. Không đổi nhãn chính thức theo kết quả retrieval. Hoàn tất các chỉnh sửa trước khi chạy: lưu/import tạo phiên bản mới; kiểm tra lại dữ liệu không đổi giữ nguyên phiên bản.

Nêu rõ: validator xác minh format, UUID/tên và số trang; tính đúng nội dung của câu hỏi/đáp án cần người duyệt. Reference_answer dùng cho đánh giá, không làm context trả lời.

## 3. Chạy retrieval và giải thích số liệu

Chọn **Truy xuất**, đánh dấu các cấu hình muốn đo rồi **Bắt đầu đánh giá**. Có thể chọn cấu hình Top K = 3 và ít nhất một cấu hình Top K = 5 để minh họa giới hạn đo. Đợi trạng thái **Hoàn thành**; không đọc giá trị kỳ vọng khi job còn chạy hoặc FAILED.

Trong **Kết quả thực đo**, trình bày:

- UUID tài liệu + trang phải cùng đúng mới có hit; mẫu số Hit/MRR chỉ gồm câu trong phạm vi.
- Hit@5 của Top K = 3 là **Chưa đo**, không phải 0, và run này không được xếp hạng chính theo Hit@5.
- MRR bị cắt ở Top K đã cấu hình; latency đo retrieval, không bao gồm thời gian xây lại index hay thao tác UI.
- Xếp hạng là quan sát theo Hit@5 → MRR → Hit@1 → latency, không tự thay đổi production config và không khẳng định ưu thế thống kê.

Mở **Thông tin mô hình và khả năng tái lập**, đọc model/threshold và metadata của run. Tải `retrieval_experiments.csv`, `retrieval_details.csv` hoặc PNG đang được liệt kê. Bảng và hình phải thuộc cùng lượt đang chọn.

## 4. Generation và kiểm chứng nguồn

Chỉ thực hiện khi có key/model thật. Chọn **Sinh câu trả lời**, **Lượt truy xuất nguồn** vừa hoàn thành ở cùng phiên bản và **Cấu hình đã đo** do người demo chủ động chọn. Nếu đã sửa/import làm đổi phiên bản thì chạy retrieval mới.

Giải thích chi phí có thể phát sinh, chọn ngưỡng nếu cần rồi chạy. Khi hoàn thành, đọc một câu trả lời thực tế, reference answer và source. Chọn **Xem trang nguồn** và mở **Đoạn tham chiếu thực tế** để đối chiếu bằng chứng từ snapshot.

Tỷ lệ đúng document/page là kiểm tra source-match. Chúng không thay thế đánh giá đúng nội dung hoặc bám sát nguồn. PDF snapshot giữ UUID/tên gốc và nội dung lúc chạy, dù tài liệu ứng dụng sau đó thay đổi/xóa; generation/OOS dùng bản chụp của lượt retrieval nguồn đã chọn. Một lượt retrieval mới cần PDF hiện hành READY.

Nếu thiếu key, thông báo đúng: **chưa chạy generation/OOS thật; cần người dùng cung cấp key/model và chọn cấu hình đo**. Không nhập câu trả lời hoặc điểm mẫu để làm đầy màn hình.

## 5. Chấm điểm thủ công

Trong generation đã hoàn thành, mở **Chấm điểm thủ công**. Chọn 0, 1 hoặc 2 cho độ đúng, bám sát nguồn, trích dẫn sau khi đọc evidence; thêm ghi chú rồi lưu. Chỉ nhập điểm đã được người chấm kết luận.

Cho thấy ô **Chưa chấm** là null/trống và mẫu số theo từng tiêu chí. Không gọi ô trống là câu sai, không tự suy điểm từ cosine score. Biểu đồ correctness chỉ xuất hiện khi có điểm correctness thật; tải `answer_evaluation.csv` để kiểm tra các ô chưa chấm vẫn trống.

## 6. OOS, lịch sử và persistence

Nếu có câu OOS và key/model thật, chọn **Ngoài phạm vi**, cùng lượt nguồn/cấu hình và ngưỡng đã chủ động chọn. Đọc câu trả lời thực và giải thích rule exact-refusal: sau trim phải bằng **Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.** Cách diễn đạt khác không tự được tính là đúng.

Đọc rejection rate từ run OOS vừa hoàn thành. Null max similarity nghĩa không có chunk sau ngưỡng; null thời gian LLM nghĩa không có lời gọi LLM thực. Không biến các giá trị này thành 0.

Tải lại trang và chọn run trong **Lịch sử đánh giá** để cho thấy kết quả lưu. Không cần cố tình ngắt một job đang trả phí. Giải thích job PENDING/RUNNING bị bỏ dở khi process dừng sẽ được đánh dấu FAILED khi coordinator mở lại; lời gọi LLM không tự phát lại. Tạo lượt mới sau khi kiểm tra nguyên nhân.

## Bằng chứng giữ sau buổi demo

Ghi lại tên dataset/phiên bản, UUID lượt retrieval và generation/OOS nếu có, cấu hình do người dùng chọn, model/threshold và thời điểm. Giữ CSV/PNG tải từ đúng run và biên bản chấm thực; backup `RESEARCH_STORAGE_PATH` cùng dữ liệu nguồn theo quyền truy cập của corpus.

Kết luận demo dựa trên các phần đã đo: retrieval có thể hoàn thành độc lập với key; generation, citation nguồn của answer, OOS và điểm thủ công chỉ có khi bước tương ứng đã chạy/chấm thật. Các test có LLM mock là bằng chứng kỹ thuật, không phải kết quả chất lượng nghiên cứu.
