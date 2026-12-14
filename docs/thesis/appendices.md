# PHỤ LỤC A. CÁC TỆP ĐỐI CHIẾU VÀ TÁI LẬP

| Nhóm | Đường dẫn trong repository | Vai trò |
| --- | --- | --- |
| Giao thức gốc | `docs/research/study_protocol.json` | Quy tắc cố định trước kiểm định |
| Phụ lục giao thức | `docs/research/study_protocol_amendment_01.json` | Lý do đổi model và phạm vi thay transport |
| Đóng băng bộ mới | `docs/research/holdout_freeze.json` | Hash CSV, số câu và thời điểm |
| Trạng thái các lượt | `docs/research/study_state.json` | UUID lượt hoàn tất, thất bại và liên kết |
| Môi trường | `docs/research/environment.json` | Phiên bản quan sát khi thực nghiệm |
| Bộ phát triển | `backend/data/research/evaluation/questions.csv` | 15 câu và đáp án tham chiếu |
| Bộ kiểm định | `backend/data/research/evaluation/questions_holdout.csv` | 30 câu đã cố định |
| Đối chiếu nguồn | `backend/data/research/evaluation/holdout_source_review.json` | Bằng chứng đối chiếu bằng trợ lý |
| Kết quả xuất V1 | `docs/research/results/` | CSV, biểu đồ và manifest lịch sử V1 (bất biến) |
| Đối chứng V2 | `docs/research/results-comparison-v2/` | So sánh `Vector`, `BM25`, `Hybrid RRF` và `Hybrid + Reranker` |
| Thực nghiệm sinh V2 | `docs/research/results-study-v2/` | Kết quả `Generation`, `Citation` và `OOS` trên `gemini-3.5-flash-lite` |

Lượt retrieval phát triển có UUID `cdce4e69-2faf-43fc-8896-abd00c173b2e`; lượt retrieval kiểm định có UUID `412ef1dd-92af-4ff8-81a6-8cd63c792b79`. Không thay UUID bằng tên file để ghép kết quả. Phần PDF nguồn thuộc dữ liệu người dùng; gói mã nguồn không kèm bản PDF, key, mật khẩu, index hay môi trường ảo.

# PHỤ LỤC B. QUY TRÌNH CHẠY VÀ ĐÓNG GÓI

Chạy từ thư mục gốc repository. Python 3.12 được sử dụng cho backend:

```bash
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
```

Sao chép `backend/.env.example` thành `backend/.env`, điền cấu hình riêng và làm theo README cho PostgreSQL, migration và seed. Không đưa bí mật vào tài liệu hoặc commit. Cài frontend bằng `npm ci` trong `frontend/`. Không dùng lại cơ sở dữ liệu/chỉ mục đang phục vụ để chạy nghiên cứu không có snapshot.

Kiểm tra phần mềm:

```bash
cd backend
.venv/bin/python -m pytest -q
.venv/bin/python scripts/audit_project_contract.py
```

Kiểm tra frontend từ `frontend/` bằng `npm test` và `npm run build`. Một số kiểm tra PDF dùng Chromium cục bộ; môi trường bị sandbox có thể cần quyền tạo tiến trình trình duyệt. Kết quả fixture chỉ kiểm tra phần mềm, không được công bố thành số liệu nghiên cứu.

Từ gốc repository, xuất đúng bộ kết quả thực tế đã hoàn tất. Nếu chưa đủ generation, chỉ dùng chế độ công bố retrieval:

```bash
backend/.venv/bin/python backend/scripts/export_graduation_study.py \
  --retrieval-only
```

Đích phải mới hoặc rỗng; không ghi đè gói nghiên cứu đã công bố. Khi đủ sáu lượt hợp lệ, xuất sang đích mới bằng chế độ đầy đủ và cập nhật luận văn theo kết quả mới. Nội dung các lượt thất bại vẫn được giữ.

Xuất luận văn, slide và gói nguồn:

```bash
backend/.venv/bin/python backend/scripts/render_thesis_figures.py
backend/.venv/bin/python backend/scripts/assemble_graduation_manuscript.py
backend/.venv/bin/python backend/scripts/build_graduation_documents.py --pdf
backend/.venv/bin/python backend/scripts/package_graduation_source.py
```

Pandoc và Chromium phải có sẵn. Tệp Word có mục lục dạng trường cần cập nhật trong Word hoặc LibreOffice. Người sử dụng kiểm tra lại số trang, bảng, hình và template của trường trước khi nộp. Các bước này không ký, không xác nhận và không nộp tài liệu thay người thực hiện.

# PHỤ LỤC C. QUY TRÌNH DUYỆT VÀ CHẤM THỦ CÔNG

Người duyệt mở câu hỏi, `reference_answer` và đúng PDF/trang; kiểm tra đáp án có được nội dung nguồn hỗ trợ, câu hỏi có rõ nghĩa và trang chuẩn có đủ bằng chứng. Ghi người duyệt, ngày, trạng thái chấp nhận/sửa/từ chối và lý do. Thay đổi nhãn tạo phiên bản dataset mới; không sửa trực tiếp bản đã đóng băng rồi giữ nguyên hash hoặc UUID lượt cũ.

Sau khi có câu trả lời thực, người chấm sử dụng rubric trong tài liệu đánh giá hiện có của dự án. Correctness đo đúng nội dung đối với câu hỏi; faithfulness đo bám nguồn; citation đo mức nguồn dẫn hỗ trợ cho khẳng định. Các cột điểm phải theo đúng thang của schema, giữ trống khi chưa chấm. Nên có hai người chấm độc lập trên một phần bộ câu hỏi và ghi cách xử lý bất đồng. Nếu dùng LLM hỗ trợ nhận xét, ghi riêng nguồn gốc; không gán đó là điểm của người chấm độc lập.

Không dùng đáp án chuẩn làm context cho AI, không chọn lại cấu hình theo bộ kiểm định rồi giữ tên “kiểm định độc lập”, và không thay lỗi HTTP/API bằng đáp án mẫu. Đối với OOS, phân biệt từ chối thật của pipeline với truy xuất không có nguồn và lỗi dịch vụ. Bản ghi chấm hoàn chỉnh phải liên kết đúng câu trả lời, UUID lượt chạy, revision và hash dữ liệu.

# PHỤ LỤC D. HIỆU CHỈNH NHÃN SAU THỰC NGHIỆM

V2 nằm tại `backend/data/research/evaluation/questions_holdout_v2.csv`, cùng hồ sơ nguồn `holdout_source_review_v2.json`. Báo cáo tại `docs/review/final-assistant-review/README.md` và `ERRATA.md`; phiếu tại `docs/review/holdout-v2/`.

Ba nhóm trợ lý rà 30 câu theo PDF, không được cấp bảng điểm khi đối chiếu; người điều phối đã biết kết quả V1. Kết luận giữ 28, hiệu chỉnh 2, không loại câu. Đây là chốt rà soát kỹ thuật bằng AI, chưa có phê duyệt của người độc lập. Không tự điền người duyệt, ngày duyệt hoặc điểm nội dung.

V1 vẫn là nguồn của các bảng baseline lịch sử (mục 4.2.1–4.2.2). Trên bộ câu hỏi V2, đợt thực nghiệm mở rộng (mục 4.2.3 và 4.3) đã thực hiện các lượt đo riêng tại `docs/research/results-comparison-v2/` và `docs/research/results-study-v2/` mà không sửa đổi snapshot hoặc gán lại kết quả lịch sử V1. Các ô người duyệt độc lập và điểm chấm rubric ngữ nghĩa thủ công vẫn được giữ trống trung thực.
