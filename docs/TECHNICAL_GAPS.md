# Khoảng trống kỹ thuật sau audit

> Baseline lịch sử ngày 01/11. Các mục phần mềm bên dưới đã được triển khai sau audit; xem [trạng thái cập nhật 09/11](IMPLEMENTATION_STATUS.md) và [giới hạn hiện tại](KNOWN_LIMITATIONS.md). Không dùng bảng này làm danh sách tính năng còn thiếu hôm nay.

Ngày01/11/2026. Ưu tiên dựa trên source, không dựa số lượng tính năng mong muốn.

| Mức | Khoảng trống | Phương án phù hợp contract | Bằng chứng nghiệm thu cần có |
| --- | --- | --- | --- |
| P0 | Claim-level evaluation/AI judge chưa có | Module evaluation riêng, strictJSON, evidence whitelist, scores nullable, provenance và retry giới hạn; không đưa reference_answer vào QA context | Unit malformedJSON/foreign IDs/claim ranges; API role/frozen run/stale revision; không tạo nghiên cứu giả |
| P0 | Manual quality review chưa có actor/history đa reviewer | Sidecar theo run/question/reviewer, revision/events atomic; giữ CSV/rubric cũ | Concurrent/stale write, immutable answers, reviewer supplied by auth, agreement khi đủ nhãn |
| P0 | Chưa có generation/OOS đủ mẫu/duyệt học thuật độc lập | Chuẩn bị chạy riêng sau phê duyệt dữ liệu/provider, lưu thất bại và denominator | Đầu ra thật/người chấm; hiện UNVERIFIED, không fabricate |
| P1 | Benchmark chỉ vector–hybrid, thiếu BM25-only/recall precision nDCG gold rõ | Nhánh benchmarkv2 riêng, cùng corpus/config/TopK; gold sidecar độc lập, không sửa benchmarkv1 | Hand-calculated metric tests và retrieval thật trên corpus cô lập; không chọn cấu hình bằng holdout |
| P1 | Word structure/anchor metadata hạn chế | Sidecar cấu trúc riêng, locator SEGMENT ổn định; không đổi DocumentPage/Chunk | DOCX heading/table/list fixtures, offsets/hash/version, exact source navigation |
| P1 | Viewer chưa search/reading progress | Dùng text PDF.js và đoạn Word đã xác thực; state theo user/doc/version, ưu tiên citation explicit | VN/EN/multi-page/scan limits, stale search cleanup, user isolation, browserdesktop/tablet/mobile |
| P1 | AIquality/feedback/token monitoring chưa có | Backend aggregate dữ liệu thật, mẫu số/timewindow; no invented token/cost; tách research từ live chat | Role tests, no data empty state, NULL cho chưa đo; no private chat access escalation |
| P1 | Logout revocation/login throttle/emailverification chưa có | Tận dụng users.token_version; throttle bounded; thêm cột nullable nếu verification cần, không thêm bảng | Isolated migration, replay/expiry/role, Google-only compatibility |
| P1 | SMTP chưa có dịch vụ thật | Hoàn thiện code/config/testmailadapter nhưng không báo đã gửi khi thiếu SMTP | Receipt thật vẫn BLOCKED_EXTERNAL khi chưa có cấu hình |
| P2 | Hiệu năng/UAT ngoài môi trường dev chưa chứng minh | Công cụ đo cô lập + form ghi nhận người dùng thật | Không tự tạo participant/scores/loadcapacity |

## Giải quyết khác biệt giữa master prompt và PROJECT CONTRACT

- Giữ `question`, `reference_answer` và CSV8cột. Không tạo public `expected_answer` hoặc đổi sang question_text.
- Giữ5question_type chuẩn. Multi-hop/reasoning/numerical/table/cross-language/ambiguous/conflict dùng metadata phụ của evaluation, không đổi enum chuẩn.
- Không thêm EvaluationDatasets/AIRequestLogs/UserReadingProgress thành bảng mới chỉ vì tên gợi ý. Tận dụng persistence hiện tại/sidecar hoặc cột tương thích khi có nhu cầu thật.
- Giữ tất cả tên class/interface/domain và /api/v1; mở rộng bằng endpoint/metadata bổ sung, không đổi signature bắt buộc.
- Số trang Word native không phải số đoạn RAG; chỉ page-map khi có bằng chứng cùng phiên renderer.
- Recall/precision/nDCG cần gold đầy đủ/graded; không coi mọi chunk ngoài trang primary là không liên quan khi chưa có nhãn.
- API cost giữ null nếu không có token count và bảng giá/model/timestamp được kiểm chứng.
