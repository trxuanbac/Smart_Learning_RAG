# Bảng số liệu nghiên cứu pilot

Số thực đo từ run `cdce4e69-2faf-43fc-8896-abd00c173b2e`, dataset `1d26f125-d5dc-4532-a1f2-51f69fff3f52` v1. Nhãn **ASSISTANT_SOURCE_REVIEWED**, chưa ghi nhận duyệt độc lập bởi con người. [Biên bản và giới hạn](../RESEARCH_RESULTS.md); [manifest](research_web_pilot/pilot_manifest.json).

## 1. Thống kê dữ liệu

| Nội dung | Quan sát |
| --- | --- |
| PDF đã upload được chọn | 2, thuộc môn Máy chủ mạng |
| Trang PDF gốc | 44 + 73 = 117 |
| Trang có text | 44 + 60 = 104; không có OCR trong pipeline |
| Câu hỏi pilot | 15 |
| DEFINITION / FACTUAL | 4 / 4 |
| COMPARISON / SYNTHESIS | 2 / 2 |
| OUT_OF_SCOPE | 3 |
| Mẫu số Hit/MRR mỗi cấu hình | 12 câu trong phạm vi |
| Trạng thái nhãn | ASSISTANT_SOURCE_REVIEWED; chưa ghi nhận duyệt độc lập bởi con người |

## 2. Cấu hình thực nghiệm

| Cấu hình | Chunk size (ký tự) | Overlap | Top K |
| --- | --- | --- | --- |
| exp_001 | 300 | 50 | 3 |
| exp_002 | 500 | 100 | 5 |
| exp_003 | 800 | 100 | 5 |
| exp_004 | 1000 | 100 | 5 |

## 3. So sánh retrieval

| Cấu hình | Ký tự / overlap / K | Hit@1 | Hit@3 | Hit@5 | MRR@K | Latency TB (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| exp_001 | 300 / 50 / 3 | 66.67% | 91.67% | Chưa đo | 0.7917 | 26.024 |
| exp_002 | 500 / 100 / 5 | 75.00% | 91.67% | 91.67% | 0.8333 | 14.472 |
| exp_003 | 800 / 100 / 5 | 58.33% | 83.33% | 83.33% | 0.7083 | 14.528 |
| exp_004 | 1000 / 100 / 5 | 58.33% | 83.33% | 83.33% | 0.7083 | 15.489 |

Nguồn: [CSV](research_web_pilot/experiment_results.csv). Mẫu số Hit/MRR=12; K=3 không đo Hit@5.

## 4. Đánh giá generation

WAITING_FOR_GENERATION_EVALUATION — kết nối Gemini thật đã kiểm tra thành công; chưa sinh câu trả lời cho bộ nghiên cứu hoặc có điểm thủ công.

## 5. Đánh giá citation

WAITING_FOR_GENERATION_EVALUATION — chưa đo nguồn của câu trả lời nghiên cứu thật. Kiểm tra kết nối API không tạo citation metric.

## 6. Đánh giá ngoài phạm vi

WAITING_FOR_GENERATION_EVALUATION — chưa chạy OOS hoặc đo tỷ lệ từ chối đúng. Có candidate vượt threshold không đồng nghĩa LLM đã trả lời sai.

## 7. Hiệu năng retrieval

| Cấu hình | Số câu đo | Trung bình (ms) | P50 (ms) | P95 (ms) |
| --- | --- | --- | --- | --- |
| exp_001 | 15 | 26.024 | 15.907 | 61.247 |
| exp_002 | 15 | 14.472 | 14.272 | 17.998 |
| exp_003 | 15 | 14.528 | 13.439 | 18.725 |
| exp_004 | 15 | 15.489 | 15.191 | 19.435 |

Một lượt đo local; gồm embedding câu hỏi và search, không gồm dựng index hoặc LLM. Không suy ra kết quả tải đồng thời.
