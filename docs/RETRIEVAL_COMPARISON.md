# So sánh vector và hybrid trên cùng đầu vào

Tính năng này chuẩn bị công cụ chạy và xem kết quả. **Đợt nâng cấp chưa chạy phép đo mới trên corpus luận văn, chưa gọi Gemini/OpenAI và không tạo số liệu nghiên cứu.** Các giá trị trong unit test và kiểm thử trình duyệt chỉ là fixture tổng hợp.

## Câu hỏi nghiên cứu và điều kiện kiểm soát

So sánh `Retriever` hiện có ở hai chế độ: vector và BM25 + vector dùng reciprocal rank fusion. Cả hai dùng cùng một corpus PDF, cùng ID, cùng bộ câu hỏi, một chỉ mục được xây một lần, cùng embedding, chunk size/overlap, top_k và ngưỡng cosine. Không thêm reranker hoặc thay cấu hình ứng dụng từ kết quả so sánh.

Chỉ `question` được gửi vào `retrieve()`. Không đưa `reference_answer`, nguồn đúng hoặc tên file đúng vào context/từ khóa lọc. Chấm bằng đúng `document_id` và số trang vật lý PDF. Không đổi format chính thức của questions.csv hoặc các báo cáo retrieval cũ.

Bộ nhãn phải được con người đối chiếu PDF trước khi dùng làm bằng chứng chính thức. Hash và CSV hợp lệ chỉ xác nhận cấu trúc/đầu vào, không xác nhận đáp án đúng. Nếu sửa nhãn sau khi xem kết quả, phải ghi amendment và dùng tên run mới; không gọi đó là holdout độc lập.

## Chạy khi đã sẵn sàng đo thực tế

Từ `backend`, kích hoạt `.venv` và kiểm tra `EMBEDDING_MODEL_NAME` trong `.env`. Mặc định chỉ dùng model đã có trong cache; không tự tải model mới. Mỗi lần chạy phải chỉ định thư mục output **chưa tồn tại**.

```bash
python scripts/compare_retrieval.py \
  --dataset data/evaluation/questions.csv \
  --document 'ID_TAI_LIEU_1=data/tai_lieu_1.pdf' \
  --document 'ID_TAI_LIEU_2=data/tai_lieu_2.pdf' \
  --chunk-size 500 \
  --chunk-overlap 100 \
  --top-k 5 \
  --output-directory data/evaluation/results/comparison_run_001
```

Thay ID/path bằng PDF thực và giữ ID khớp CSV; không dùng tên file để suy ra ID. Dùng `--score-threshold 0.3` khi ngưỡng này đã được chọn trên tập phát triển; không tối ưu ngưỡng trên chính holdout. Chỉ khi thực sự muốn tải model embedding mới, thêm `--allow-model-download`.

CLI dùng `TemporaryDirectory` và kiểm tra chỉ mục nghiên cứu tách khỏi chỉ mục ứng dụng. Có kiểm tra nguồn, bounds trang, số câu và output trước khi tạo provider. Chỉ mục được xóa/xây trong vùng tạm; không xóa collection đang phục vụ web. Lỗi truy xuất khiến run dừng, không biến thành miss. Có `incomplete.json` khi run lỗi; bundle hoàn tất chỉ xuất sau khi mọi câu chạy và kiểm tra hash cuối cùng thành công.

## Chỉ số và cách diễn giải

- Hit@1/3/5 và MRR@top_k chỉ chấm câu trong phạm vi. Câu ngoài phạm vi có Hit/RR null.
- Độ trễ trung bình, p50, p95 gồm mọi câu được truy xuất, mỗi nhánh có đúng một phép đo cho mỗi câu. Dùng `perf_counter` quanh `retrieve()`, gồm query embedding và lexical scan, không gồm lập chỉ mục/document embedding; không warmup riêng.
- Thứ tự hai nhánh đổi luân phiên theo câu. Điều này giảm một phần thiên lệch thứ tự, không loại bỏ biến động cache/CPU/nền hệ thống. Ít mẫu hoặc số câu lẻ có thể vẫn lệch.
- `paired_differences` là Hybrid trừ Vector trên cùng các câu; có số RR tăng/giảm/hòa và chênh lệch độ trễ từng cặp. Chưa có kiểm định ý nghĩa thống kê hoặc khẳng định tổng quát hóa.
- `out_of_scope_candidate_false_positive_rate`: số câu ngoài phạm vi còn trả ít nhất một ứng viên sau ngưỡng chia cho số câu ngoài phạm vi. Khi không có ngưỡng, vector thường vẫn trả ứng viên; chỉ số này không đo độ đúng hoặc khả năng LLM từ chối. Khi không có câu ngoài phạm vi, giá trị null.
- Tất cả score vẫn là cosine từ store hiện có; điểm RRF chỉ dùng sắp thứ tự, không ghi đè score.

## Artifact mới, không ghi đè báo cáo cũ

| File | Nội dung |
| --- | --- |
| `retrieval_comparison_results.csv` | Từng cặp câu hỏi, nguồn, Hit/RR, thứ tự gọi và độ trễ thực |
| `retrieval_comparison_summary.json` | Chỉ số/denominator theo nhánh và chênh lệch từng cặp |
| `retrieval_comparison_manifest.json` | SHA256 dataset/PDF/config/source, tên model, package versions và quy tắc đo |
| `retrieval_comparison_report.html` | Bảng và biểu đồ độc lập, không script hoặc tài nguyên mạng |
| `retrieval_comparison_metrics.svg` | Biểu đồ Hit/MRR thang 0–1 để xuất/chèn báo cáo |
| `retrieval_comparison_bundle.json` | Bundle portable gồm manifest, quan sát và summary để kiểm tra trên web |

Manifest không chứa API key, DB URL, đường dẫn riêng hoặc reference_answer. Chưa fingerprint trọng số model embedding; tên model + package versions chưa đảm bảo tái lập từng bit khi cache/trọng số thay đổi. Cần giữ cache/model revision và môi trường nếu yêu cầu tái lập chặt hơn. Hash được kiểm tra lại cuối run để từ chối dataset/PDF/source bị thay đổi trong lúc đo.

HTML escape mọi nội dung người dùng, có CSP chặn script/kết nối. Không đưa HTML do người dùng upload vào DOM.

## Xem trên web

ADMIN mở **Nghiên cứu & Đánh giá → So sánh vector và hybrid**, chọn `retrieval_comparison_bundle.json` rồi bấm **Kiểm tra báo cáo**. File JSON tối đa 4 MiB. Backend kiểm tra schema, hash cấu hình, danh tính/bounds nguồn, rank/score, dữ liệu không hữu hạn và tính lại summary từ quan sát; JSON trùng key bị từ chối. Cần chia tập/chọn top_k phù hợp nếu bundle lớn hơn giới hạn nhập.

Route bổ sung: `POST /api/v1/research/retrieval-comparisons/inspect`, multipart field `file`; chỉ ADMIN. Không đọc đường dẫn trong payload, không lưu file và không chuyển nội dung nhập thành trạng thái nghiên cứu được tin cậy. UI luôn ghi **báo cáo nhập ngoài, chưa xác minh nguồn chạy**: không có dataset/PDF gốc đi kèm nên backend không thể chứng minh các truy xuất đã thật sự xảy ra hoặc nhãn đã được duyệt. Hash tự khai không phải chữ ký tin cậy.

Có loading, lỗi, chọn file lại/hủy, xóa bản xem khỏi bộ nhớ; bảng cuộn ngang bằng bàn phím trên màn hình nhỏ. Kết quả nhập không thay thế lịch sử run hoặc số liệu trong luận văn.

## Kiểm thử

```bash
cd backend
.venv/bin/python -m pytest tests/evaluation/test_retrieval_comparison.py \
  tests/evaluation/test_retrieval_comparison_api.py \
  tests/evaluation/test_retrieval_comparison_cli.py -q
```

```bash
cd frontend
npm test -- src/components/research/RetrievalComparisonPanel.test.tsx
```

Tests dùng PDF tổng hợp, embedding/vector store trong bộ nhớ; không tải model, không gọi LLM và không ghi kết quả vào corpus luận văn.
