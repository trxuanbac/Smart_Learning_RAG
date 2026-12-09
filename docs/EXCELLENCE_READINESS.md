# Bản đồ chất lượng và bằng chứng của đồ án

Mục tiêu là sản phẩm dễ dùng, phương pháp chặt chẽ và phần bảo vệ có thể kiểm chứng. Đây là bảng kiểm thực tế, không phải thang chấm của trường và không dự đoán điểm số. Điểm phụ thuộc hội đồng, yêu cầu học thuật và năng lực trình bày của sinh viên.

| Nội dung | Bằng chứng hiện có | Trạng thái và bước còn lại |
| --- | --- | --- |
| Kiến trúc, hợp đồng | Domain/interface cố định, tám bảng, API /api/v1, sơ đồ và kiểm tra hợp đồng | Đã kiểm chứng kỹ thuật; giải thích được vai trò từng tầng |
| Lõi RAG | PDF→OCR tùy chọn→clean→chunk→embedding→retrieval→LLM, nguồn theo UUID/trang | Có OCR cục bộ cho upload mới và chủ đề từ USER gần đây; chưa hiểu đầy đủ tham chiếu nhiều lượt hoặc hình ảnh |
| Quyền dữ liệu | Kiểm tra chủ sở hữu/phạm vi khi chat và mở PDF; kiểm thử nghiệp vụ | Có bằng chứng kiểm thử; không suy thành chứng nhận an toàn tuyệt đối |
| Trải nghiệm | Trạng thái đã đo/chưa đo/chưa chấm, bảng có mẫu số, mobile; nay có Gemini streaming, bản tạm và dừng/đối chiếu lịch sử | Mốc 20/10 có 58 unit, 19 E2E fixture và ảnh 1440/390; fixture không phải nghiên cứu; nghiệm thu nâng cấp ghi riêng |
| Retrieval | Corpus 2 PDF chưa OCR, dev 15/test 30; baseline 500/100/K5 cố định | V1 trước nâng cấp: 19/24 Top 1, 21/24 Top 3, 22/24 Top 5, MRR = 0,84375; hybrid mới chưa có số đo chất lượng |
| Độc lập bộ test | Không trùng câu hoàn toàn hoặc trang gold; cùng corpus | Chưa phải kiểm định trên tài liệu/môn học mới; không tune tiếp trên bộ này |
| Nhãn học thuật | Trợ lý đã đối chiếu nguồn; có phiếu 30 câu kèm hash | **Cần người có chuyên môn duyệt độc lập**, ghi tên/ngày/lý do |
| Chất lượng sinh | Pipeline và bộ đo đã hiện thực, có smoke/lịch sử thật riêng | **Chưa có nghiên cứu generation/OOS hoàn chỉnh**, hoãn theo yêu cầu; không suy từ Hit@K |
| Citation | Parser định danh, whitelist và evidence_status tính từ answer/nguồn | CITED chỉ khi mọi nguồn trả về được dẫn rõ; RETRIEVED_ONLY cho context dự phòng; cần chấm hỗ trợ khẳng định |
| Khả năng tái lập | Snapshot, hash, giao thức, phụ lục, môi trường, manifest xuất | Fingerprint model bổ sung quan sát sau benchmark; không hồi tố pin revision |
| Luận văn | Sáu chương, tài liệu gốc đánh số, so sánh hướng nghiên cứu, số liệu/lỗi/giới hạn | Điền thông tin thật, theo mẫu trường; người viết đọc và chịu trách nhiệm |
| Bảo vệ | Deck chỉnh sửa được, ghi chú, demo lịch sử, 28 Q&A | Cần diễn tập và trả lời bằng hiểu biết của sinh viên |

**Cập nhật nhãn:** [V2 đã được trợ lý rà soát](review/final-assistant-review/README.md), giữ 28 và hiệu chỉnh 2 câu; có đính chính thông tin nằm trong ảnh. V2 chưa được đo và chưa có duyệt độc lập của con người. Các điểm retrieval trong bảng vẫn thuộc V1.

**Bổ sung triển khai ngày 21/10/2026:** [nghiệm thu nâng cấp](GRADUATION_FEATURE_UPGRADE_ACCEPTANCE.md)
ghi kiểm chứng hiện tại riêng với mốc 20/10. OCR dùng bộ tài nguyên `vie+eng`
cục bộ theo [OCR_SETUP](OCR_SETUP.md), tắt mặc định và chỉ áp dụng upload mới.
Hybrid vector/BM25 qua RRF tắt mặc định; thứ hạng hợp nhất không thay ý nghĩa
cosine của score, QA giữ thứ tự ứng viên hợp nhất còn thẻ nguồn trình bày theo
cosine. Follow-up và streaming bật mặc định; follow-up dùng quy tắc trên USER
cùng hội thoại, có giới hạn, không gọi LLM viết lại hoặc dùng ASSISTANT làm
bằng chứng. Streaming nhận delta Gemini native qua cùng route POST messages;
provider không hỗ trợ dùng JSON, bản tạm chỉ thành kết quả khi hoàn tất kiểm tra
và lưu. `RAG_REQUIRE_CITATIONS` tắt mặc định để giữ tương thích QA cũ, có thể bật
để yêu cầu citation rõ. Không có thay đổi dataset/study/protocol gốc, không có
Gemini generation/OOS mới và không có kết luận cải thiện nghiên cứu. V2 cũng
không phải tập kiểm định độc lập mới.

## Ba việc tác động nhiều nhất đến chất lượng học thuật

**Duyệt nhãn độc lập:** dùng [phiếu duyệt](review/README.md). Việc phần mềm tự xác nhận schema/hash đúng không chứng minh đáp án đúng. Nếu cần sửa, tạo phiên bản mới và ghi tác động đến kết quả.

**Hoàn tất đánh giá câu trả lời trong đợt được phép sau:** chạy cùng snapshot/cấu hình, giữ cả thất bại, chấm nội dung và OOS bằng quy tắc rõ. Hiện chưa gọi Gemini thêm theo lựa chọn của người dùng. Không thêm số liệu hoặc biểu đồ chất lượng sinh để làm bản trình bày trông đầy đủ.

**Hiểu và giải thích giới hạn:** score không phải xác suất đúng; đúng trang không bảo đảm trả lời đúng; source card không luôn là citation rõ; heldout cùng corpus không chứng minh ngoài miền; nhiều yếu tố thí nghiệm thay đồng thời nên không kết luận nhân quả về chunk size.

## Diễn tập có bằng chứng

Dành một lượt để trình bày11–12 phút theo [demo](defense/demo_script.md), một lượt để tự giải thích đường đi của một câu hỏi qua các class, và một lượt trả lời [Q&A](defense/questions_and_answers.md). Dùng các lượt đã lưu; không gửi câu hỏi hoặc tạo generation mới trong phạm vi hiện tại. Nếu chưa giải thích được một đoạn code hoặc kết luận, đọc lại module/nguồn và chỉnh lời trình bày trước buổi nộp.

Chuẩn bị bản PDF/CSV/slide cục bộ làm phương án khi mạng hoặc provider lỗi. Phân biệt lịch sử thật, ảnh kiểm thử fixture và kết quả nghiên cứu; không gọi cả ba là dữ liệu thực nghiệm. Giữ [bàn giao](GRADUATION_DELIVERY.md) làm điểm vào các tệp cuối.

## Nghiệm thu vận hành ngày22–23/10/2026

[Hồ sơ xử lý nền](GRADUATION_PROCESSING_ACCEPTANCE.md) bổ sung workerSQL, retry, phục hồi gián đoạn, backup/restore PostgreSQL thật và Docker cô lập. Hiện có 1.055 kiểm thử backend và 110 kiểm thử frontend đạt; 28 E2E fixture đạt, hai ca tùy chọn bỏ qua. Bản khôi phục97 filesystem payload khớp trước mở Chroma,115 chunk truy vấn được; HTTP smoke local/Docker và50 GET có điều tiết đạt. Những bằng chứng này không thay cho chấm chất lượng sinh, duyệt nhãn độc lập hoặc benchmark tải cực đại.
