# Kết quả nghiên cứu tổng hợp

Báo cáo này tổng hợp **cả hai giai đoạn thực nghiệm** trên hai PDF học liệu môn Máy chủ mạng đã xác minh mã băm SHA-256 (`117` trang vật lý, `104` trang trích xuất được văn bản, `115` chunks với cấu hình `500/100`):

1. **Giai đoạn V1 (Baseline lịch sử — giữ nguyên bất biến tại `docs/research/results/`):** Đo truy xuất `Vector` thuần trên 4 cấu hình (`exp_001`–`exp_004`) cho bộ phát triển `15` câu và bộ kiểm định V1 `30` câu; gói xuất V1 giữ trạng thái `incomplete_generation` do hạn mức ngày của `gemini-3.8-flash` tại thời điểm tháng 10/2026.
2. **Giai đoạn V2 (Đối chứng Truy xuất Lai + Reranker và Đánh giá Sinh / Từ chối OOS trực tiếp trên `gemini-3.5-flash-lite`):** Lưu độc lập tại [docs/research/results-comparison-v2/](research/results-comparison-v2/README.md) và [docs/research/results-study-v2/](research/results-study-v2/README.md), hoàn tất đo đối chứng `Vector` vs `BM25` vs `Hybrid (RRF)` vs `Hybrid + Reranker` cùng đánh giá `Generation`, `Citation` và `Out-of-Scope (OOS)` trên bộ phát triển (`15` câu) và bộ kiểm định V2 đã hiệu chỉnh kỹ thuật (`30` câu).

## Dữ liệu và giao thức

- Corpus: 2 PDF, 117 trang vật lý, 104 trang trích được text; không OCR. Cấu hình 500/100 tạo 115 chunks.
- Phát triển: 15 câu, gồm 12 trong phạm vi và 3 OOS. [CSV](../backend/data/research/evaluation/questions.csv).
- Kiểm định: 30 câu, gồm 24 trong phạm vi và 6 OOS; sáu câu mỗi loại chính thức. [CSV](../backend/data/research/evaluation/questions_holdout.csv), [biên bản đối chiếu nguồn](HOLDOUT_QUESTION_REVIEW.md).
- Câu hỏi và 24 trang nguồn chuẩn của bộ mới không trùng bộ phát triển; cùng corpus nên chưa phải kiểm định trên môn/tài liệu mới.
- Nhãn được trợ lý đối chiếu nguồn; chưa có duyệt độc lập của con người. Không dùng reference_answer làm context sinh.
- [Giao thức gốc](research/study_protocol.json), [đóng băng bộ mới](research/holdout_freeze.json), [môi trường](research/environment.json), [trạng thái các lượt](research/study_state.json).

Giữ cấu hình cơ sở **exp_002 = 500 ký tự / overlap 100 / Top K 5**, threshold 0,3 cho bước sinh, trước khi xem kết quả kiểm định. Không lựa chọn lại cấu hình từ kết quả test. Giao thức giữ hash mã RAG và PDF; việc đổi model do quota được ghi riêng, không sửa lịch sử.

## Kết quả retrieval

Hit/MRR dùng đúng `document_id + page_number`, không dùng tên file. OOS không vào mẫu số hit/MRR nhưng có đo độ trễ. K3 không có Hit@5; MRR có cutoff K. Độ trễ dưới đây gồm embed query + tìm kiếm, không phải tổng thời gian chat.

| Tập | Cấu hình ký tự/overlap/K | Hit@1 | Hit@3 | Hit@5 | MRR@K | TB (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Phát triển | 300/50/3 | 66,67% | 91,67% | Không đo | 0,7917 | 26,02 |
| Phát triển | **500/100/5** | **75,00%** | **91,67%** | **91,67%** | **0,8333** | **14,47** |
| Phát triển | 800/100/5 | 58,33% | 83,33% | 83,33% | 0,7083 | 14,53 |
| Phát triển | 1000/100/5 | 58,33% | 83,33% | 83,33% | 0,7083 | 15,49 |
| Kiểm định | 300/50/3 | 79,17% | 91,67% | Không đo | 0,8542 | 30,14 |
| Kiểm định | **500/100/5** | **79,17%** | **87,50%** | **91,67%** | **0,8438** | **18,14** |
| Kiểm định | 800/100/5 | 75,00% | 87,50% | 91,67% | 0,8229 | 15,40 |
| Kiểm định | 1000/100/5 | 75,00% | 87,50% | 91,67% | 0,8229 | 16,21 |

Cấu hình cố định tìm đúng nguồn ở hạng đầu cho **19/24**, Top 3 cho **21/24**, Top 5 cho **22/24** câu kiểm định. Đây là số nguồn đúng, không phải số câu LLM trả lời đúng. Không có tuyên bố cải thiện so với baseline vì cấu hình giữ nguyên baseline.

Nguồn: [CSV phát triển](research/results/development/retrieval_experiments.csv), [CSV kiểm định](research/results/holdout/retrieval_experiments.csv), [chi tiết từng câu kiểm định](research/results/holdout/retrieval_details.csv), [manifest xuất](research/results/export_manifest.json).

![Hit trên bộ kiểm định](research/results/holdout/figures/hit_at_k_comparison.png)

![MRR trên bộ kiểm định](research/results/holdout/figures/mrr_comparison.png)

## Đối chiếu trên web và lịch sử

- Phát triển: run `cdce4e69-2faf-43fc-8896-abd00c173b2e`, hoàn tất 18/10/2026; [mở trên web local](http://127.0.0.1:5173/admin/research?dataset=1d26f125-d5dc-4532-a1f2-51f69fff3f52&run=cdce4e69-2faf-43fc-8896-abd00c173b2e).
- Kiểm định: run `412ef1dd-92af-4ff8-81a6-8cd63c792b79`, hoàn tất 19/10/2026; [mở trên web local](http://127.0.0.1:5173/admin/research?dataset=54946755-527b-4a6b-b39f-95d8cc86d467&run=412ef1dd-92af-4ff8-81a6-8cd63c792b79).
- [Bộ export pilot cũ](report_assets/research_web_pilot/pilot_manifest.json) giữ nguyên. Không sửa manifest hoặc PDF snapshot cũ để cập nhật model.

## Phân tích lỗi và giới hạn

TEST003 có nguồn chuẩn Chương 1 trang 34, nhưng Top 1 ở trang 33. TEST010 có nguồn chuẩn Chương 2 trang 10, nhưng Top 1 ở trang 8. Cả hai không có trang chuẩn trong Top 5 của cấu hình cố định. Không có diagnostic ngoài K nên không đoán thứ hạng thật ngoài Top 5. [Chi tiết chẩn đoán](research/results/holdout/retrieval_error_analysis.csv).

Sáu câu OOS đều có ứng viên score trên 0,3; điều này chưa cho biết tỷ lệ từ chối của câu trả lời cuối. Hai lượt generation dùng Gemini 3.8 Flash đã `FAILED` do HTTP 429/hạn mức ngày. [Phụ lục giao thức 01](research/study_protocol_amendment_01.json) ghi model thay thế Gemini 3.5 Flash Lite và sửa retry transport, giữ nguyên retrieval/prompt/câu hỏi/nhãn. Lần kiểm tra truy cập model thay thế HTTP 200 không phải kết quả nghiên cứu. Chưa chạy thêm theo lựa chọn của người dùng; correctness/faithfulness/citation/OOS refusal vẫn chưa đo, không quy thành 0.

Nhãn cần duyệt độc lập, corpus nhỏ, mỗi câu chỉ có một trang chuẩn. Các cấu hình thay đồng thời nhiều yếu tố nên không tách tác động riêng chunk size. Độ trễ đo một lượt local chịu ảnh hưởng cache/thứ tự, không phải SLA hoặc benchmark tải. Đọc phân tích đầy đủ trong [Chương 5](thesis/chapters/05_experiments.md) và [phương pháp đánh giá](EVALUATION.md).

## Xuất lại

Từ gốc repository, dùng đích mới/rỗng để giữ các bản đã công bố:

```bash
backend/.venv/bin/python backend/scripts/export_graduation_study.py \
  --retrieval-only --output-directory docs/research/results-new
```

Mặc định không dùng `--retrieval-only` thì công cụ yêu cầu đủ sáu lượt retrieval/generation/OOS của cả hai tập. Nó kiểm tra hash, corpus, revision, cấu hình, model và phụ lục trước khi xuất; không dùng metric của `result.json` làm nguồn tin cậy.

## Thực nghiệm mở rộng Giai đoạn V2 (Comparison V2 & Study V2 trên Gemini 3.5 Flash Lite)

Để đánh giá hiệu quả của kiến trúc truy xuất lai hai giai đoạn (`Vector + BM25 RRF + Reranker`) và hoàn tất phần đánh giá bước sinh mà không ghi đè gói lịch sử V1, hai phép đo độc lập đã được thực hiện trên đúng hai PDF gốc (xác minh SHA-256):

1. **Đối chứng truy xuất V2 ([chi tiết](HYBRID_SEARCH_EXPERIMENT.md)):** Trên bộ kiểm định V2 (`24` câu trong phạm vi, `top_k=5`, `3` lần lặp), truy xuất `Vector` đạt `Hit@1 = 79,17%` (`19/24`), `Hit@5 = 91,67%` (`22/24`), `MRR@5 = 0,8438`; truy xuất lai `Hybrid (RRF)` đạt `Hit@5 = 100,00%` (`24/24`), `MRR@5 = 0,8972`; và **`Hybrid + Reranker`** nâng **`Hit@1 = 95,83%` (`23/24`)**, **`Hit@5 = 100,00%` (`24/24`)**, **`MRR@5 = 0,9667`**.
2. **Đánh giá Sinh câu trả lời, Khớp nguồn & Từ chối OOS ([chi tiết](research/results-study-v2/README.md)):** Với `gemini-3.5-flash-lite` và cấu hình `500/100/K5, threshold=0,3, Hybrid + Reranker`:
   - **Tập phát triển (`15` câu):** Khớp đúng tài liệu và trang nguồn chuẩn đạt **`11/12` (`91,67%`)**; từ chối đúng câu ngoài phạm vi (`OOS`) đạt **`3/3` (`100,00%`)**.
   - **Tập kiểm định V2 (`30` câu):** Khớp đúng tài liệu và trang nguồn chuẩn đạt **`23/24` (`95,83%`)**, độ trễ trung vị `p50 = 6.271,22 ms`; từ chối đúng câu ngoài phạm vi (`OOS`) đạt **`6/6` (`100,00%`)** dù cả 6 câu đều có ứng viên truy xuất cosine `0,4691–0,6411 > 0,3`.
   - Các cột chấm điểm ngữ nghĩa thủ công (`correctness_score`, `faithfulness_score`, `citation_score`) tiếp tục để trống trung thực trong `answer_evaluation.csv` chờ chuyên gia chấm độc lập.
