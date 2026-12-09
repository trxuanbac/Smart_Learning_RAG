# Kết quả thực nghiệm Generation, Citation và Out-of-Scope (Study V2)

Thực nghiệm đánh giá toàn trình (`End-to-End RAG Generation + Source Attribution + Out-of-Scope Refusal`) chạy trực tiếp trên mô hình **`gemini-3.5-flash-lite`** với pipeline nâng cấp hai giai đoạn (`chunk_size=500`, `chunk_overlap=100`, `top_k=5`, `score_threshold=0.3`, `rag_hybrid_enabled=true`, `rag_reranker_enabled=true`) trên hai PDF học liệu môn Máy chủ mạng đã xác minh SHA-256 (`115` chunks).

## Tổng hợp kết quả đo lường

| Bộ dữ liệu | Câu trong phạm vi | Khớp đúng tài liệu (`Doc Hit`) | Khớp đúng tài liệu + trang (`Page Hit`) | Câu ngoài phạm vi (`OOS`) | Từ chối đúng chuẩn (`OOS Refusal`) | Độ trễ trung vị `p50` toàn trình (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Phát triển (`questions.csv`) | 12 | **91,67%** (`11/12`) | **91,67%** (`11/12`) | 3 | **100,00%** (`3/3`) | 30.981,69 |
| Kiểm định V2 (`questions_holdout_v2.csv`) | 24 | **95,83%** (`23/24`) | **95,83%** (`23/24`) | 6 | **100,00%** (`6/6`) | 6.271,22 |

## Phân tích học thuật chính

1. **Chống ảo giác ngoài phạm vi (`100%` OOS Refusal):** Cả `3/3` câu OOS tập phát triển (`Q013`–`Q015`, cosine cao nhất `0,6624`) và `6/6` câu OOS tập kiểm định V2 (`TEST025`–`TEST030`, cosine cao nhất `0,6411`) đều thu được 9–15 đoạn ứng viên vượt ngưỡng `0,3`, nhưng mô hình kết hợp prompt ràng buộc bằng chứng đã từ chối chính xác tuyệt đối `9/9` câu bằng thông báo chuẩn và trả `sources=[]`.
2. **Khôi phục trang nguồn chuẩn và hành vi từ chối bảo thủ:** Trên tập kiểm định V2, câu `TEST003` (từng bị trượt ngoài Top 5 ở truy xuất Vector V1) đã được `Hybrid + Reranker` đưa lên đúng trang 34 và trả lời đầy đủ ba phần mềm `Apache, Nginx, IIS`. Một ca duy nhất thiếu nguồn trên tập kiểm định V2 là `TEST010` (`Local Loop`, trang 10): do điểm cosine đơn ngữ/đa ngôn ngữ của đoạn dưới ngưỡng lọc `0,3`, đoạn trang 10 bị chặn trước khi vào context, và LLM đã từ chối trả lời thay vì tự suy diễn kiến thức mạng bên ngoài tài liệu.
3. **Trạng thái chấm rubric thủ công:** Bảng mẫu `answer_evaluation.csv` lưu nguyên câu trả lời hệ thống và để trống ba cột `correctness_score`, `faithfulness_score`, `citation_score` để giảng viên/người đánh giá độc lập chấm theo thang `0–2`.
