# Performance audit

> Bản ghi lịch sử trước đợt hoàn thiện luận văn ngày 19/10/2026. Những nhận xét thiếu PDF/key/kết quả bên dưới mô tả thời điểm cũ; trạng thái hiện tại xem [RESEARCH_RESULTS](RESEARCH_RESULTS.md), [ANSWER_QUALITY_ACCEPTANCE](ANSWER_QUALITY_ACCEPTANCE.md) và [giao thức đã khóa](research/study_protocol.json).

PARTIAL: có công cụ đo thực, chưa benchmark corpus thật hoặc LLM mạng thật. Script measure_performance.py đã chạy với embedding multilingual cached384chiều trên PDF fixture cục bộ; CSV smoke ở /tmp, không đưa vào data/research/results hay kết luận luận văn.

Mốc đo và giới hạn xem EVALUATION.md. Không có tối ưu dựa trên số liệu giả. RAGService và API reuse embedding/model và persistent Chroma theo cấu hình; model không tải lúc startup. Indexing đồng bộ giữ request đến READY/FAILED, có thể chậm với PDF dài/cold model và giữ SQL transaction chat trong lúc LLM trả lời. Với demo nên warm embedding bằng truy vấn/inspect_embeddings trước, kiểm tra thời gian bằng PDF thật rồi mới đặt kỳ vọng.

Ngân sách: PDF20MB mặc định, batch32, top_k<=20, question<=10000ký tự, evidence<=20000ký tự, LLMoutput<=1024tokens mặc định, timeout45s mỗi SDK attempt + retries2. Các giới hạn env có validation; không coi ký tự là token. Context cuối bị cắt giữ đúng nguồn, có thể mất một phần chứng minh nên cần chấm faithfulness.

Chroma embedded yêu cầu một backend worker/process; chưa load/concurrency benchmark hoặc queue. Client timeout180s, proxy180s; nên giữ timeout/retry phù hợp, không gửi lại mù khi chưa biết request trước có commit. Chưa idempotency key cho message nên double-submit qua hai request độc lập có thể tạo hai exchange; UI ngăn gửi lặp trong một request và service rollback nếu LLM lỗi.
