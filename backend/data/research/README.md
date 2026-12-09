# Dữ liệu nghiên cứu thật

Đã có bộ pilot 15 câu đối chiếu hai PDF thật thuộc môn Máy chủ mạng và một lượt retrieval web hoàn thành với bốn cấu hình. Nhãn là **ASSISTANT_SOURCE_REVIEWED**, chưa ghi nhận duyệt độc lập của con người. Không đưa PDF fixture hoặc điểm kiểm thử vào kết quả luận văn. Xem [RESEARCH_RESULTS](../../../docs/RESEARCH_RESULTS.md).

- `documents/`: corpus dành cho CLI khám phá thư mục; hiện trống. Research Web dùng trực tiếp PDF đã upload và giữ UUID ứng dụng, không yêu cầu copy thủ công vào đây.
- `evaluation/questions.csv`: 15 câu pilot theo đúng tám cột. Cần người dùng/giảng viên duyệt độc lập và mở rộng trước khi kết luận nghiên cứu.
- `evaluation/experiments.yaml`: bốn cấu hình ban đầu, chưa được kết luận cấu hình nào tốt nhất.
- `evaluation/answer_evaluation.csv`: template đánh giá câu trả lời bằng người chấm, chưa có điểm.
- `results/`: đầu ra CLI; template `answer_evaluation.csv` chưa có điểm. Không tự đồng bộ với web.
- `runtime/`: storage web theo `RESEARCH_STORAGE_PATH`, gồm dataset, run, bản chụp PDF, index riêng, kết quả và biểu đồ. Cần sao lưu, không commit PDF/private content.

Giữ một bảng ánh xạ document_id → PDF, dùng đúng ID trong nhãn và mọi lần indexing. CLI cho phép ID ổn định như `ai-001`; nếu kiểm thử trên index ứng dụng, dùng UUID thực từ API. expected_document_name là tên file đầy đủ, không phải stored_file_name UUID. Số trang là chỉ số PDF bắt đầu 1, không phải số in trong giáo trình; trang trống không làm dồn lại số trang.

FACTUAL, DEFINITION, COMPARISON, SYNTHESIS cần reference_answer và nguồn đúng. OUT_OF_SCOPE vẫn cần reference_answer mô tả cách từ chối; để trống ba trường expected_document_id/name/page. Bao phủ cả câu trả lời được và không trả lời được, tránh rò rỉ đáp án vào retrieval filter. Hiện schema có một nguồn chuẩn/câu: câu tổng hợp nhiều trang phải chọn trang chuẩn đủ bằng chứng, ghi nguồn bổ sung trong notes và báo cáo giới hạn single-gold-source. Chưa hỗ trợ chấm đầy đủ multi-page relevance.

Tách tập hiệu chỉnh threshold/config khỏi tập đánh giá cuối. Đọc thử từng PDF bằng inspect_pdf.py, kiểm tra dấu tiếng Việt, tạo 5–10 câu kiểm tra retrieval trước khi viết đủ dataset. Người thứ hai nên đối chiếu ít nhất 10 citation với trang PDF và đoạn evidence thực tế. Không dùng generated fixtures hoặc ví dụ để lấp số lượng câu nghiên cứu.

`data/evaluation/questions.csv` vẫn giữ đường dẫn contract cũ; loader chấp nhận cùng format tại đây. Chọn một file làm dataset cho một đợt chạy và truyền đường dẫn rõ ràng, không trộn hoặc giả định hai file tự đồng bộ. Các lệnh đầy đủ ở docs/RUNBOOK.md và cách tính metric ở docs/EVALUATION.md.

## Giai đoạn thực nghiệm hiện tại

Hướng dẫn chính: [RESEARCH_GUIDE](../../../docs/RESEARCH_GUIDE.md), [USER_GUIDE](../../../docs/USER_GUIDE.md). ADMIN mở `/admin/research`, chọn PDF READY, nhập CSV và gắn nguồn bằng dropdown. Bộ pilot web tên **Máy chủ mạng — Pilot 15 câu**, run `cdce4e69-2faf-43fc-8896-abd00c173b2e`; export/manifest được giữ thêm tại [report assets](../../../docs/report_assets/research_web_pilot/pilot_manifest.json). Backend hiện đã cấu hình key Gemini riêng và kiểm tra kết nối thật với `gemini-3.8-flash` thành công theo [GEMINI_SETUP](../../../docs/GEMINI_SETUP.md). Chưa chạy generation/OOS trên bộ nghiên cứu hoặc chấm điểm thật; kiểm tra kết nối không phải kết quả chất lượng câu trả lời. Nhãn pilot vẫn cần người dùng/giảng viên duyệt độc lập.

Với corpus CLI riêng, `index_research_documents.py` sinh UUID5 trong `results/document_index.csv`. Không thay UUID ứng dụng của bộ pilot bằng UUID5 này. Các script generation/OOS yêu cầu `--experiment-id` do người dùng chọn; không tự chọn cấu hình xếp hạng đầu. Mỗi workflow có file điểm riêng, không tự đồng bộ.
