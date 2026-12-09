# Hoàn thiện ứng dụng và hồ sơ đồ án — 26/10/2026

## Chức năng sử dụng

- **Word gốc:** DOCX đọc đoạn/bảng trực tiếp; DOC đọc văn bản UTF-8 qua LibreOffice. Giữ nguyên tệp và tên gốc, không chuyển Word thành PDF. Nguồn Word ghi **Đoạn**, PDF ghi **Trang**.
- **OCR DOCX:** khi `OCR_ENABLED=true`, đọc chữ trong ảnh raster nhúng bằng tài nguyên Tesseract cục bộ `vie+eng`. Chưa OCR ảnh DOC nhị phân; vector SVG/EMF/WMF không có raster thay thế sẽ báo không hỗ trợ. OCR không diễn giải sơ đồ/công thức và vẫn cần đối chiếu tệp gốc.
- **Nguồn ổn định:** Word mới lưu snapshot đoạn ngay lúc lập chỉ mục; xem nguồn không chạy OCR lại. Tài liệu cũ giữ locator native-only trước nâng cấp, không tự reindex. Thay đổi tệp gốc sau lập chỉ mục làm preview bị từ chối khi không khớp hash/kích thước.
- **Tải trùng:** cùng tên gốc/nội dung, cùng người tải, visibility và môn sẽ trả tài liệu đã có. Không trừ thêm hạn mức, đổi tên/ID/trạng thái hoặc tự retry tài liệu `FAILED`. Tệp mất/bị thay đổi không được dùng làm bằng chứng tải trùng. Không dò trùng giữa người dùng.
- **Phản hồi:** 👍/👎 cạnh Sao chép dưới câu ASSISTANT đã lưu. Phản hồi chưa hữu ích có lý do và ghi chú tùy chọn tối đa 1.000 ký tự; có thể sửa/gỡ. Chỉ chủ hội thoại còn quyền nguồn được thao tác. Ý kiến không thay nội dung trả lời hoặc nhãn nghiên cứu.

Các giới hạn OCR dùng lại cấu hình hiện có: `OCR_MAX_PAGES` là số trang PDF hoặc số tham chiếu ảnh DOCX tối đa; `WORD_CONVERSION_TIMEOUT_SECONDS` cũng là deadline toàn lượt OCR DOCX. Mỗi ảnh tối đa 20 MB và 40 triệu pixel; tổng text Word tối đa 2 triệu ký tự/10.000 đoạn. Thiếu tài nguyên, timeout hoặc lỗi ảnh làm tác vụ báo lỗi thay vì thông báo đã đọc đủ. DOCX không có ảnh vẫn đọc native khi không cần OCR resource.

## Cập nhật local

Sao lưu private SQL/tệp/chỉ mục khi mọi writer đã dừng, theo [BACKUP_RESTORE](BACKUP_RESTORE.md). Trong `backend`, với virtual environment đã kích hoạt:

```bash
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Migration nối tiếp `c4f8a1d92e70` → `e2c5b93a7d10` (digest) → `f6a81d902c37` (feedback) → `a92d7ef403b1` (snapshot Word). Chỉ thêm cột/index vào `documents` và `messages`, không thêm bảng nghiệp vụ, đổi enum hoặc public RAG interface. Các cột mới nullable; không quét lại hoặc sửa tài liệu/hội thoại cũ khi migrate. Bản ghi cũ thiếu checksum chỉ kiểm kích thước khi đọc, không tự ghi digest hoặc xác nhận nguyên vẹn từ lúc upload. Khóa tải bảo vệ mô hình một backend/coordinator dùng chung storage, không phải dedup phân tán.

Frontend trong `frontend`: `npm run dev`. Mở `http://127.0.0.1:5173`; nếu còn giao diện cũ, tải lại trang. Không cần gửi API key lên chat hoặc nhập lại để dùng các tính năng cục bộ này.

## API bổ sung

`POST /api/v1/documents` giữ một file mỗi request. Upload mới `201` với `reused=false`; dùng lại `200` với `reused=true`. Các endpoint danh sách/metadata vẫn dùng `DocumentResponse`; digest/snapshot nội bộ không lộ qua đó. Queue web gửi lần lượt và phân biệt tệp mới với tệp đã có.

`PUT /api/v1/conversations/{conversation_id}/messages/{message_id}/feedback` nhận:

```json
{"rating":"UNHELPFUL","reason":"WRONG_SOURCES","note":"Nguồn chưa hỗ trợ phần giải thích này."}
```

`rating`: `HELPFUL` hoặc `UNHELPFUL`; `reason` tùy chọn: `INCORRECT`, `MISSING_CONTEXT`, `WRONG_SOURCES`, `UNCLEAR`, `OTHER`. Phản hồi hữu ích không chứa lý do/ghi chú tiêu cực. PUT trả câu trả lời hiện tại cùng các trường `feedback_*`; DELETE cùng đường dẫn trả `204`. Lịch sử tải lại có phản hồi đã lưu. Request ngoài quyền hoặc câu USER bị từ chối. Phản hồi và ghi chú là dữ liệu hội thoại riêng, không phải báo cáo nghiên cứu công khai.

## Hồ sơ học thuật

[Luận văn](submission/thesis.docx), [PDF](submission/thesis.pdf), [slide](submission/defense.pptx), chương nguồn và sơ đồ được đồng bộ với Word, ngôn ngữ, chống trùng và phản hồi. Bản trước được giữ tại `docs/submission/academic-before-graduation-completion-2026-10-26/`.

[Quy trình Word/Việt–Anh](SUPPLEMENTAL_EVALUATION.md) có mẫu CSV trống, sidecar hash/vị trí/ngôn ngữ, validation và chạy retrieval thật sau duyệt. [Phiếu sử dụng](review/usability/tasks.md) có nhiệm vụ và mẫu ghi nhận trống. Chưa có nhãn Word thật, người tham gia hay kết quả mới trong đợt này. Không đưa template/fixture kiểm thử vào kết quả luận văn.

Chủ dự án vẫn cần duyệt nhãn bằng người có chuyên môn, cho phép và thực hiện generation/OOS thật, chấm theo rubric, điền thông tin/mẫu trường và diễn tập bảo vệ. Gemini mới vẫn được hoãn; SMTP và public deployment chưa vận hành thật. Không thể thay những bằng chứng đó bằng số test phần mềm hoặc cam kết điểm bảo vệ.

## Kiểm chứng mốc hoàn thiện trước điều chỉnh nguyên bản

1.620 kiểm thử backend đạt, một ca backup Docker opt-in bỏ qua;339 unit test frontend/48file và110kiểm thử trình duyệt đạt, hai ca harness backend tùy chọn bỏ qua. Build/typecheck, Ruff, Prettier, pip check và63/63mục PROJECT CONTRACT đạt. Bộ backend cuối ghi792cảnh báo thư viện; không dùng số test làm điểm chất lượng học thuật. Bản ghi chi tiết: [verification.json](verification/graduation-completion-2026-10-26/verification.json).

Đã sao lưu private rồi áp dụng migration trên PostgreSQL local, so khớp hash toàn bộ cột cũ/số dòng của tám bảng và khởi động lại backend. Health, trang đăng nhập và OpenAPI /api/v1 trả200. Test fixture đóng Chroma client sau mỗi ca để tránh tích lũy native thread;24lượt tạo/đóng kiểm tra riêng giữ1→1thread. Đây là bằng chứng kiểm thử cục bộ, không phải nghiệm thu production hoặc đo tải người dùng thật.

Điều chỉnh theo yêu cầu giữ nguyên tài liệu: [bản gốc ưu tiên và giới hạn Word](ORIGINAL_DOCUMENT_FIDELITY.md). Tệp cùng nội dung nhưng tên khác được lưu riêng; bản xem text không được dùng thay trang Word thật. Các số kiểm thử ở trên thuộc mốc hoàn thiện trước điều chỉnh này; kiểm chứng mới được ghi riêng.

## Kiểm chứng giữ nguyên tài liệu

Đợt điều chỉnh nguyên bản ngày 26/10/2026 đạt 1.642 kiểm thử backend (1 ca backup tùy chọn bỏ qua, 792 cảnh báo thư viện), 350 kiểm thử frontend trong 48 file và 112 kiểm thử trình duyệt (2 ca harness tùy chọn bỏ qua). Ruff, Prettier, pip check, typecheck/build và 63/63 mục PROJECT CONTRACT đạt. Backend đã khởi động lại, health/login/OpenAPI trả 200; không migration hoặc reindex. Xem [bằng chứng kiểm chứng](verification/original-fidelity-2026-10-26/verification.json).

Luận văn cập nhật 69 trang A4, 18 slide và 17 speaker notes; 14 mục hash nguồn/asset/artifact khớp. Giữ nguyên 72 tệp dữ liệu nghiên cứu đã khóa và các dependency. Kết quả này kiểm chứng phần mềm cục bộ; chưa xác minh phân trang Word trong trình duyệt, không có phép đo LLM/học thuật mới.
