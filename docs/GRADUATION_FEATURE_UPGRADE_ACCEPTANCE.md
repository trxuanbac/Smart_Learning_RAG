# Nâng cấp ứng dụng và hồ sơ đồ án — 21–22/10/2026

Đợt này bổ sung khả năng sử dụng học liệu và kiểm soát câu trả lời, giữ nguyên PROJECT CONTRACT. Đây là nghiệm thu phần mềm; không phải kết quả nghiên cứu chất lượng sinh hoặc xác nhận nhãn của giảng viên.

## Các thay đổi

| Phần | Hành vi và giới hạn |
| --- | --- |
| OCR cục bộ | `PDFOCRProcessor` bổ sung chữ từ ảnh, kể cả trang đã có text. Giữ text gốc, UUID và số trang; không sửa PDF. OCR có thể sai dấu, số, khoảng cách và không chứng minh đã hiểu sơ đồ. `PDFDocumentLoader` giữ nguyên trách nhiệm. |
| Câu hỏi nối tiếp | Dùng tối đa ba câu USER gần nhất trong chính hội thoại đã kiểm tra quyền, tối đa 2.000 ký tự lịch sử. Không đưa câu trả lời ASSISTANT vào làm bằng chứng; lưu nguyên câu hỏi người dùng. Đây là quy tắc xác định, chưa phải giải quyết mọi trường hợp đồng tham chiếu. |
| Nguồn minh bạch | `CITED` yêu cầu mọi nguồn trả về có liên kết trích dẫn thực trong CommonMark; `RETRIEVED_ONLY` chỉ là ngữ cảnh truy xuất. Cả hai đều không xác nhận tính đúng của từng khẳng định. Chế độ nghiêm ngặt từ chối QA có nội dung nhưng thiếu trích dẫn hợp lệ. |
| Streaming Gemini | Cùng POST `/api/v1/conversations/{conversation_id}/messages`, yêu cầu `Accept: text/event-stream`. Nhận delta thật từ provider, hiển thị văn bản tạm, kiểm tra nguồn trước khi lưu. Lỗi hoặc hủy trước commit không lưu lượt dở dang. Provider không hỗ trợ dùng phản hồi JSON như trước. |
| Tìm kiếm kết hợp | Tùy chọn BM25 + vector, hợp nhất bằng RRF và giữ thứ tự ứng viên khi chọn context. `RetrievedChunk.score` vẫn là cosine thật; thứ tự thẻ nguồn theo cosine là cách trình bày bằng chứng, không phải thứ hạng RRF. Có giới hạn quét và lọc UUID trước khi đọc. |
| Cấu hình nghiên cứu | Snapshot chế độ tìm kiếm, giới hạn quét và quy tắc citation khi tạo job. Worker phục hồi cấu hình đó; không dùng cờ vận hành mới để thay đổi job cũ. Nghiên cứu vẫn đọc text gốc, ghi rõ `ocr_enabled=false`. |

Frontend giữ API `send` cũ, hỗ trợ SSE hoặc JSON trên một POST, có nút dừng, phục hồi bản nháp và đối chiếu lịch sử khi kết nối lỗi. Dữ liệu tạm chưa được render thành nguồn có thể bấm. Bộ đọc SSE giới hạn cả dòng, frame, comment và dòng data rỗng.

## Sử dụng và cấu hình

Từ `backend`, chuẩn bị tài nguyên OCR bằng `python scripts/setup_ocr.py`. Script dùng revision cố định và SHA-256 của tài nguyên chính thức; không tải model LLM. [Hướng dẫn OCR](OCR_SETUP.md) mô tả kiểm tra, giới hạn và xử lý lỗi.

Mặc định mã nguồn giữ `OCR_ENABLED=false`, `RAG_HYBRID_ENABLED=false`, `RAG_REQUIRE_CITATIONS=false`; follow-up và streaming bật. Môi trường phát triển hiện được cấu hình bật OCR và citation nghiêm ngặt, giữ hybrid ở chế độ tùy chọn. Không xuất `.env`, khóa hoặc mật khẩu vào báo cáo.

OCR chỉ áp dụng cho thao tác lập chỉ mục mới khi bật cấu hình. Hai PDF đang có và chỉ mục ứng dụng cũ không được tự động ghi lại. Các ngưỡng, giới hạn và cấu hình nằm trong [`.env.example`](../backend/.env.example). Docker có volume OCR riêng; Nginx tắt buffer phản hồi để chuyển tiếp SSE. Đợt này chưa nghiệm thu Docker runtime.

## Bằng chứng kiểm tra

Kiểm thử dùng PDF tổng hợp, model BoW cục bộ, Chroma và database cô lập; thay thế ranh giới HTTP/LLM bằng fixture. OCR đã chạy thật bằng PyMuPDF/Tesseract cục bộ. Không coi fixture hoặc câu trả lời thử là dữ liệu nghiên cứu.

Các hồi quy được kiểm tra gồm: OCR phân biệt `<` và `>`, `C` và `C++`, `INPUT` và `IN PUT`; câu tiếng Anh có `no-cache` không nhận nhầm lịch sử; hủy trong lúc tạo response rollback trước commit; đợi producer trước khi đóng session; giới hạn SSE trước khi tích lũy toàn dòng; lỗi HTTP gzip không giải nén hai lần; snapshot mode không thay theo cấu hình live.

Kết quả ngày 22/10: **1.001 kiểm thử backend đạt**, **90 kiểm thử frontend đạt**, **25 fixture E2E đạt**, hai ca backend E2E tùy chọn bỏ qua. TypeScript/Vite build, Ruff, `pip check` và 63/63 mục PROJECT CONTRACT đều đạt. Suite backend có 538 cảnh báo deprecation từ thư viện. [Hồ sơ kiểm chứng](research/feature_upgrade_verification.json) lưu lệnh, hash log và mã nguồn liên quan; [log gốc](verification/feature-upgrade-2026-10-22/) cho phép đối chiếu.

Health backend, OpenAPI phiên bản, trang đăng nhập và xác thực cục bộ đã phản hồi 200; hai PDF gốc vẫn READY. Đây là kiểm tra vận hành cục bộ và kiểm thử với fixture, chưa phải chạy hỏi đáp Gemini thật hoặc đo tải.

## Phân biệt phiên bản phần mềm và nghiên cứu

V1 vẫn có 19/24 Top 1, 21/24 Top 3, 22/24 Top 5 và MRR@5 0,84375 ở cấu hình cố định. Các điểm này thuộc phiên bản trước nâng cấp, không chứng minh OCR, follow-up, streaming hoặc hybrid cải thiện độ đúng. V2 vẫn chưa đo và không phải tập kiểm định độc lập mới. Generation/OOS và duyệt độc lập của con người chưa hoàn tất.

Không sửa CSV V1/V2, giao thức đóng băng, run cũ hoặc bảng kết quả cũ. Metadata answer policy mặc định giữ cấu trúc v1; khi bật hybrid hoặc citation nghiêm ngặt, ghi v2 cùng cờ tương ứng. Các lượt sau phải có snapshot, cấu hình và kết quả riêng.

[Bản chụp mã nguồn trước nâng cấp](submission/source-before-feature-upgrade-2026-10-21.zip) và [manifest](submission/source-before-feature-upgrade-manifest.json) phục vụ đối chiếu mã, không phải một môi trường chạy độc lập. [Gói nguồn hiện tại](submission/smart-learning-rag-source.zip) và [manifest](submission/source_manifest.json) được dựng lại cùng tài liệu bàn giao; không chứa `.env`, tài liệu PDF người dùng, database hay tài nguyên model.

Các phần còn cần dữ liệu hoặc quyết định thật của người thực hiện: thông tin trường/sinh viên và mẫu trường, duyệt nhãn độc lập, đánh giá generation/OOS khi được cho phép, diễn tập bảo vệ. Không tạo chữ ký, danh tính hoặc điểm số thay cho các bước này.
