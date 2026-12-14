# Bàn giao đồ án Smart Learning RAG

Tài liệu này liệt kê các sản phẩm nộp, cách dựng lại chúng và những việc cần làm trước khi nộp. Kết quả thực nghiệm xem tại [RESEARCH_RESULTS](RESEARCH_RESULTS.md); hạn chế xem tại [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md).

## 1. Sản phẩm nộp

Các tệp trong `submission/` được sinh tự động bằng lệnh ở mục 3, không sửa tay.

| Tệp | Nội dung |
| --- | --- |
| [Luận văn Word](submission/thesis.docx) | Bản chính để nộp và chỉnh định dạng theo mẫu trường |
| [Luận văn PDF](submission/thesis.pdf) | Bản A4 để đọc và in |
| [Luận văn HTML](submission/thesis.html) | Bản có mục lục liên kết, mở cục bộ |
| [Slide bảo vệ](submission/defense.pptx) | Slide 16:9 kèm ghi chú thuyết trình |
| [Mã nguồn ZIP](submission/smart-learning-rag-source.zip) | Mã nguồn, kiểm thử, bản thảo, cấu hình mẫu |
| [Manifest mã nguồn](submission/source_manifest.json) · [Manifest tài liệu](submission/document_manifest.json) | Danh sách tệp và mã băm SHA-256 |

Gói mã nguồn **không** chứa `.env`, khoá API, mật khẩu, PDF người dùng, cơ sở dữ liệu, chỉ mục vector, model, `node_modules` hay chính thư mục `submission/`.

## 2. Tệp nguồn có thể chỉnh

| Tệp | Nội dung |
| --- | --- |
| [thesis/manuscript.md](thesis/manuscript.md) và [thesis/chapters/](thesis/chapters/01_introduction.md) | Bản thảo luận văn |
| [thesis/identity.json](thesis/identity.json) | Thông tin trường, sinh viên, giảng viên |
| [defense/slides.md](defense/slides.md) | Nội dung slide |
| [defense/demo_script.md](defense/demo_script.md) | Kịch bản demo |
| [defense/questions_and_answers.md](defense/questions_and_answers.md) | Câu hỏi bảo vệ dự kiến |
| [Phiếu duyệt bộ kiểm định (PDF)](review/holdout-v2/question_review.pdf) · [CSV](review/holdout-v2/question_review.csv) | Phiếu để người có chuyên môn duyệt câu hỏi và nguồn chuẩn |

## 3. Dựng lại luận văn, slide và gói mã nguồn

Yêu cầu Pandoc và Chromium, xem chi tiết tại [thesis/BUILD.md](thesis/BUILD.md). Chạy từ gốc repository:

```bash
backend/.venv/bin/python backend/scripts/render_thesis_figures.py
backend/.venv/bin/python backend/scripts/assemble_graduation_manuscript.py
backend/.venv/bin/python backend/scripts/build_graduation_documents.py --pdf
backend/.venv/bin/python backend/scripts/package_graduation_source.py
```

Lệnh cuối tạo lại `smart-learning-rag-source.zip` và `source_manifest.json`. Chạy lại mỗi khi mã nguồn hoặc tài liệu thay đổi để manifest khớp với bản nộp.

## 4. Việc cần làm trước khi nộp

1. **Khớp cấu trúc với đề cương.** Đề cương đã duyệt có 4 chương; bản thảo hiện có 6 chương (`thesis/chapters/01`–`06`). Gộp lại theo đúng mục 1.1–4.4 của đề cương.
2. **Chấm điểm câu trả lời (mục 4.3 đề cương).** Các cột `correctness_score`, `faithfulness_score`, `citation_score` trong [holdout_v2/answer_evaluation.csv](research/results-study-v2/holdout_v2/answer_evaluation.csv) còn trống. Chấm 24 câu trong phạm vi theo thang 0–2, nên có người chấm thứ hai để tính độ đồng thuận.
3. **Duyệt bộ câu hỏi.** Nhờ người có chuyên môn duyệt phiếu ở mục 2; ghi rõ người duyệt và ngày.
4. **Dựng lại tài liệu** bằng lệnh ở mục 3, sau đó mở Word cập nhật mục lục (F9), kiểm tra hình, bảng, số trang; mở PowerPoint chạy thử trình chiếu.
5. **Diễn tập bảo vệ** theo [kịch bản demo](defense/demo_script.md).

## 5. Chạy ứng dụng

Xem [README](../README.md), [RUNBOOK](RUNBOOK.md) và [GEMINI_SETUP](GEMINI_SETUP.md). Giữ khoá API và mật khẩu ngoài tài liệu nộp.
