# Bàn giao đồ án smart-learning-rag

Bản bàn giao cập nhật ngày **26/10/2026** gồm phần mềm nâng cấp, luận văn sáu chương, slide và hồ sơ từ kết quả thực đã có. Đợt 21–22/10 bổ sung OCR, câu hỏi nối tiếp, phân biệt nguồn được trích dẫn, native streaming và hybrid retrieval tùy chọn; xem [nghiệm thu bản nâng cấp](GRADUATION_FEATURE_UPGRADE_ACCEPTANCE.md). Đợt 22–23/10 bổ sung xử lý PDF nền, tiến độ, retry và phục hồi, cùng backup/restore thật và Docker cô lập: [nghiệm thu xử lý nền](GRADUATION_PROCESSING_ACCEPTANCE.md). Theo lựa chọn của người dùng, **chưa gọi Gemini thêm**; phần generation/OOS chưa hoàn tất và không có số liệu giả thay thế.

Đợt hoàn thiện ngày26/10 gồm [Word/OCR/chống tải trùng/phản hồi](GRADUATION_COMPLETION.md), snapshot nguồn ổn định, [quy trình đánh giá bổ sung](SUPPLEMENTAL_EVALUATION.md) và mẫu kiểm thử sử dụng. Luận văn hiện68trang A4, slide18trang/17notes đã dựng và kiểm tra hash/hiển thị. Bản học thuật trước nằm trong `submission/academic-before-graduation-completion-2026-10-26/`; số đo V1 và72tệp nghiên cứu được bảo toàn.

Kiểm chứng bản hoàn thiện: **1.620 backend**, **339 frontend unit**, **110 browser** đạt; một ca Docker backup và hai ca harness tùy chọn bỏ qua. Build, Ruff, dependency và63/63mục hợp đồng đạt. [Bằng chứng mới](verification/graduation-completion-2026-10-26/verification.json) tách khỏi các mốc lịch sử dưới đây.

## Mở các tệp chính

| Tệp | Nội dung |
| --- | --- |
| [Luận văn Word](submission/thesis.docx) | Sáu chương, tóm tắt Việt/Anh, hình, bảng, tham khảo và phụ lục |
| [Luận văn PDF](submission/thesis.pdf) | Bản A4 để đọc và đối chiếu bố cục |
| [Luận văn HTML](submission/thesis.html) | Bản có mục lục liên kết và ảnh nhúng, mở cục bộ |
| [Slide PowerPoint](submission/defense.pptx) | 18 trang chiếu 16:9, sơ đồ/chữ/biểu đồ chỉnh sửa được, 17 trang ghi chú thuyết trình |
| [Phiếu duyệt 30 câu](review/holdout-v2/question_review.pdf) | Bản in kèm đáp án/trích nguồn và các ô người duyệt tự điền |
| [CSV ghi nhận duyệt](review/holdout-v2/question_review.csv) | Bảng riêng mở bằng Excel; mọi kết luận/người duyệt/ngày vẫn trống |
| [Mã nguồn ZIP](submission/smart-learning-rag-source.zip) | Mã, kiểm thử, bản thảo, cấu hình mẫu và bằng chứng cho phép đóng gói |
| [Manifest tài liệu](submission/document_manifest.json) | Hash đầu vào/đầu ra và công cụ dựng |
| [Manifest mã nguồn](submission/source_manifest.json) | Danh sách/hash tệp nguồn và hash ZIP |
| [Nghiệm thu bộ bàn giao](submission/delivery_acceptance.json) | Đối chiếu hash, số trang/slide, kết quả kiểm tra và tình trạng nghiên cứu |

Tệp nguồn có thể chỉnh: [bản ghép luận văn](thesis/manuscript.md), [các chương](thesis/chapters/01_introduction.md), [slide](defense/slides.md), [bộ câu hỏi bảo vệ](defense/questions_and_answers.md), [kịch bản demo 11 phút 30](defense/demo_script.md), [thông tin cá nhân](thesis/identity.json). Bản demo hiện dùng lịch sử và retrieval đã lưu, không tạo lượt gọi Gemini mới. Xem thêm [bản đồ bằng chứng và việc cần chốt](EXCELLENCE_READINESS.md), [quy trình duyệt nhãn](review/README.md).

Các cải tiến giao diện và kiểm chứng được ghi trong [UI quality acceptance](UI_QUALITY_ACCEPTANCE.md). [Xem trước slide thật](report_assets/defense_preview/cover.png), [sơ đồ](report_assets/defense_preview/architecture.png), [biểu đồ](report_assets/defense_preview/comparison.png).

**Bộ câu hỏi mới nhất:** [CSV V2](../backend/data/research/evaluation/questions_holdout_v2.csv), [kết luận rà soát](review/final-assistant-review/README.md). Giữ 28, hiệu chỉnh 2 câu; đây là chốt rà soát bằng trợ lý sau thực nghiệm, chưa có phê duyệt độc lập hoặc điểm nghiên cứu V2.

## Bằng chứng nghiên cứu hiện có

Corpus của các lượt đo V1 có hai PDF, 117 trang vật lý, 104 trang có text; không OCR. Bộ phát triển 15 câu và bộ kiểm định 30 câu dùng schema chính thức. Bộ mới không trùng câu hỏi hoàn toàn hoặc trang chuẩn với bộ phát triển, nhưng vẫn trên cùng corpus. OCR chỉ được bổ sung cho thao tác lập chỉ mục mới; không ghi lại hai PDF, chỉ mục ứng dụng hoặc kết quả nghiên cứu cũ.

Cấu hình cố định 500 ký tự / overlap 100 / Top K 5 đạt **19/24 ở Top 1, 21/24 ở Top 3, 22/24 ở Top 5, MRR@5 = 0,84375** trên câu kiểm định trong phạm vi. Đây là kết quả tìm đúng tài liệu và trang, không phải số câu AI trả lời đúng.

[Kết quả và phân tích](RESEARCH_RESULTS.md), [gói số liệu đã kiểm tra](research/results/study_summary.json), [manifest xuất](research/results/export_manifest.json), [giao thức gốc](research/study_protocol.json), [phụ lục đổi model](research/study_protocol_amendment_01.json), [quyết định hoãn generation](research/generation_deferral.json). Gói hiện ghi `incomplete_generation` và không chứa các artifact/metric của generation, citation hoặc OOS. Hai lượt HTTP 429 cũ vẫn giữ `FAILED` trong lịch sử.

Nhãn đã được trợ lý đọc và đối chiếu nguồn, **chưa được người đánh giá độc lập duyệt**. Các cột điểm nội dung chưa chấm giữ trống, không quy thành 0. Không dùng bộ test để chọn lại cấu hình và không đưa reference_answer vào context.

## Kiểm chứng phần mềm

Mới nhất ngày26/10: **[đọc Word gốc trực tiếp](MULTI_FILE_WORD_UPLOAD.md)**, không chuyển PDF. Tệp DOC/DOCX giữ nguyên tên/MIME/byte và được tải xuống đúng bản gốc; DOCX đọc XML, DOC đọc văn bản cục bộ. Nguồn Word mở theo **Đoạn**, PDF giữ **Trang**; hỏi đáp/tóm tắt Việt–Anh và phạm vi vị trí dùng đúng loại nguồn. Toàn bộ kiểm thử đạt **1.529 backend**, **328 frontend unit**, **104 trình duyệt**; một ca backend backup opt-in và hai ca trình duyệt backend thật opt-in được bỏ qua. Ruff, pip check, 63/63 contract và build đạt. [Bằng chứng hiện tại](verification/direct-word-2026-10-26/verification.json) phân biệt đọc thật, QA/LLM giả lập và ảnh fixture. Không gọi Gemini, không sửa dữ liệu/điểm nghiên cứu hoặc dựng lại luận văn/slide. Word đã được bản cũ lưu thành PDF cần tải lại bản gốc. Docker definition được cập nhật; image mới chưa build.

Mốc ngày25/10, trước yêu cầu giữ Word gốc: [tải nhiều PDF/DOC/DOCX](MULTI_FILE_WORD_UPLOAD.md), gửi tuần tự và theo dõi từng tệp. Word được chuyển cục bộ bằng LibreOffice thành PDF để lưu và trích dẫn; bản tải chính thức đã được xác minh hash, DOC/DOCX thật giữ được Việt–Anh, bảng và nhiều trang. Toàn bộ kiểm thử đạt **1.485 backend**, **321 frontend unit**, **102 trình duyệt**; một ca backend backup Docker opt-in và hai ca trình duyệt backend thật opt-in được bỏ qua. Ruff, pip check, 63/63 contract và build đạt. [Bằng chứng hiện tại](verification/batch-word-upload-2026-10-25/verification.json) phân biệt chuyển đổi thật, kiểm thử API cô lập và ảnh fixture. Backend đã nạp code mới; không gọi Gemini, sửa dữ liệu nghiên cứu hoặc dựng lại tài liệu học thuật. Dockerfile/Compose đã chuẩn bị Word nhưng image mới chưa được build trong đợt này.

Mốc ngôn ngữ cùng ngày: [chọn trả lời tiếng Việt / English](ANSWER_LANGUAGE.md) cho hỏi đáp và tóm tắt, giữ nguyên nguồn. Lượt kiểm tra đó đạt **1.450 backend**, **300 frontend unit**, **98 trình duyệt**. [Bằng chứng mốc ngôn ngữ](verification/answer-language-2026-10-25/verification.json) được giữ; chưa chứng nhận độ đúng chéo ngôn ngữ bằng LLM thật.

Mốc giao diện trước đó cùng ngày bổ sung [cuộn thông minh, bản nháp, gợi ý có thể sửa và tìm nguồn](CHAT_USABILITY_UPGRADE.md), đạt **292 unit test**, **93 kiểm thử trình duyệt**, hai ca backend thật tùy chọn được bỏ qua. [Bằng chứng mốc này](verification/chat-usability-2026-10-25/verification.json) được giữ làm lịch sử.

Giao diện ngày24/10: [hướng dẫn hiện tại](WORKSPACE_INTERFACE_UPGRADE.md), [kiểm chứng](verification/workspace-interface-2026-10-24/verification.json). Điều hướng được chia nhóm, Tổng quan và thư viện/lịch sử sắp xếp lại, khung hỏi đáp dễ đọc hơn; Tài khoản mở hộp Cài đặt trên màn hình đang dùng. Các số 217 frontend/55 E2E của mốc nghiên cứu-vận hành được giữ trong hồ sơ lịch sử. Backend, dữ liệu và các tài liệu học thuật không được chạy lại hoặc sửa trong đợt giao diện.

Bản bàn giao nghiên cứu/vận hành ngày24/10: [hướng dẫn](RESEARCH_OPERATIONS_UPGRADE.md), [bằng chứng mới](verification/research-operations-2026-10-24/verification.json). Luận văn, hình và slide được cập nhật theo mã hiện tại; bản trước được lưu trong `docs/submission/academic-before-research-operations-2026-10-24.zip`. Các kết quả học thuật cũ giữ nguyên.

Bản phần mềm ngày24/10 bổ sung tài khoản/đổi mật khẩu, lịch sử/thư viện có tìm kiếm và phân trang, đối chiếu PDF, sao chép và tóm tắt dài. [Hướng dẫn và giới hạn](LEARNING_WORKSPACE_UPGRADE.md), [nghiệm thu mới](verification/learning-workspace-2026-10-24/verification.json), [cấu hình SMTP đang chờ](ACCOUNT_RECOVERY_SETUP.md). Migration `c4f8a1d92e70` đã diễn tập trên PostgreSQL riêng, sao lưu và so khớp toàn bộ trường cũ của tám bảng trước/sau.

- Đăng ký/đăng nhập Google: [hướng dẫn cấu hình và liên kết tài khoản](GOOGLE_AUTH_SETUP.md). Sau khi người dùng điền Client ID, Google local đã enabled và SDK/nút thật tải200. Email/mật khẩu vẫn dùng được; việc chọn tài khoản Google do chủ dự án thực hiện.
- [Sửa lỗi trích dẫn](CITATION_RECOVERY_ACCEPTANCE.md) bổ sung tạo lại có giới hạn, thông báo tiếng Việt và latency cộng đủ các lần gọi.
- Mốc backend ngày24/10: **1.400 kiểm thử đạt**, một ca diễn tập backup Docker được opt-in riêng; suite gồm phục hồi/rollback citation, xác minh RSA Google bằng JWKS fixture, OCR cục bộ, xuất DOCX/PPTX/PDF thật bằng Chromium và kiểm tra cấu hình production. Ca backup Docker opt-in đã chạy riêng và đạt với dữ liệu tổng hợp. Suite không gọi Gemini thật; số mới nhất ở đầu mục.
- Mốc xác nhận đăng xuất ngày25/10 có **256 unit test** và **9 kiểm thử trình duyệt dành riêng cho đăng xuất** đạt; nay được kiểm tra lại trong suite đầy đủ 328/104 ở trên. Xác nhận đăng xuất dùng hộp thoại giữa màn hình với nền tối, cùng kiểu xác nhận xóa hội thoại; Hủy/Esc/bấm nền giữ phiên. [Hồ sơ xác nhận đăng xuất](verification/logout-modal-2026-10-25/verification.json) và [mốc toàn bộ E2E ngày24/10](verification/workspace-interface-2026-10-24/verification.json) được giữ làm lịch sử. Vitest đang ở 4.1.12; kết quả `npm audit` không có lỗ hổng thuộc mốc kiểm tra trước đó, chưa chạy lại trong thay đổi này. Đây không phải chứng nhận toàn bộ luồng với LLM thật.
- Ruff kiểm tra `app`, `scripts`, `tests` đạt; `pip check` không có dependency bị hỏng; **63/63 mục PROJECT CONTRACT** đạt.
- Hồ sơ [chuẩn bị production](verification/production-preparation-2026-10-23/verification.json) ghi kết quả mới; [kiểm chứng sửa citation](research/citation_recovery_verification.json), [Google auth](research/google_auth_verification.json) và [xử lý nền](research/processing_reliability_verification.json) giữ nguyên các mốc trước đó. Manifest tài liệu và mã nguồn ghi nhận từng đầu vào/đầu ra; luận văn/slide giữ bản nghiên cứu-vận hành đã dựng ngày24/10; các thay đổi giao diện sau đó được mô tả trong hướng dẫn phần mềm. Bộ production gồm HTTPS/proxy tin cậy, preflight và backup Docker; [hướng dẫn public](PUBLIC_DEPLOYMENT.md). Chưa có triển khai public hoặc chứng chỉ cho hostname thật.
- Review đã sửa trạng thái bền trước xóa vector khi database gặp lỗi, đồng thời sửa hủy streaming trong lúc retrieval, rollback trước commit, giới hạn frame SSE, bảo toàn nội dung OCR và phục hồi cấu hình nghiên cứu đã đóng băng; có kiểm thử hồi quy.

Suite backend mới nhất ghi 777 cảnh báo deprecation từ PyMuPDF/Chroma. Build frontend đã tách phần chat/nghiên cứu theo trang, entry khoảng 499 kB; trình đọc PDF khoảng 442 kB và worker PDF.js khoảng 1,26 MB được tải riêng khi cần. Các cảnh báo deprecation không làm kiểm tra thất bại; Docker cô lập đã build/chạy thật ở mốc vận hành, HTTP smoke xử lý tài liệu đã đạt và 50 GET metadata có điều tiết đều trả 200; chưa có benchmark tải cực đại hoặc đánh giá tải chat/LLM. Phần mềm đạt kiểm tra kỹ thuật không đồng nghĩa câu trả lời học thuật đã được chấm đúng. Các số 813 backend/58 frontend của đợt 20/10 là mốc lịch sử.

## Những phần cần cập nhật trước khi nộp

1. Điền trường, khoa, họ tên, mã sinh viên, giảng viên và các thông tin thật; áp dụng đúng template của trường khi có. `identity.json` là bảng theo dõi, không tự chèn vào tài liệu: cập nhật bìa/front matter theo hướng dẫn [BUILD](thesis/BUILD.md).
2. Tự đọc, đối chiếu nội dung và tổ chức người có chuyên môn duyệt bộ câu hỏi/đáp án; chấm câu trả lời thực nếu thực hiện đợt generation sau. Chưa có xác nhận của trường hoặc chữ ký được tạo thay.
3. Mở Word, cập nhật toàn bộ mục lục bằng F9/thao tác tương ứng, kiểm tra trang/hình/bảng; mở PowerPoint, thử trình chiếu và diễn tập. PDF được in từ HTML nên ngắt trang có thể khác Word.
4. Generation/OOS được hoãn theo yêu cầu. Khi muốn bổ sung, thực hiện một đợt được cho phép riêng, có quota và cùng provenance; xuất sang thư mục mới rồi cập nhật cả luận văn lẫn slide theo kết quả thật.

## Dựng lại và sử dụng mã

Xem [BUILD](thesis/BUILD.md) cho Pandoc/Chromium và định dạng. Từ gốc repository:

```bash
backend/.venv/bin/python backend/scripts/render_thesis_figures.py
backend/.venv/bin/python backend/scripts/assemble_graduation_manuscript.py
backend/.venv/bin/python backend/scripts/build_graduation_documents.py --pdf
backend/.venv/bin/python backend/scripts/package_graduation_source.py
```

Gói nguồn có tiền tố `smart-learning-rag/` và `SOURCE_MANIFEST.json` bên trong. Không chứa `.env`, khóa API, mật khẩu thật, PDF người dùng, database, index, cache, model, node_modules hoặc chính thư mục submission. Tệp câu hỏi và bằng chứng CSV/JSON được cho phép rõ ràng vẫn có trong gói. Người tái lập chuẩn bị học liệu có quyền sử dụng và cấu hình riêng theo [README](../README.md), [RUNBOOK](RUNBOOK.md), [GEMINI_SETUP](GEMINI_SETUP.md); giữ bí mật ngoài tài liệu nộp.
