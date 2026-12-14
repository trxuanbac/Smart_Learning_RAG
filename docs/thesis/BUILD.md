# Tạo luận văn và slide bảo vệ

Bản nguồn là `docs/thesis/manuscript.md` và `docs/defense/slides.md`. Công cụ
chuyển đổi nội dung đã viết thành tài liệu thật; công cụ không tạo kết quả thí
nghiệm, thông tin trường, danh tính, chữ ký hay xác nhận học thuật.

Chạy từ thư mục gốc `smart-learning-rag`:

```bash
backend/.venv/bin/python backend/scripts/build_graduation_documents.py
```

Sau khi chỉnh các chương, cập nhật bản ghép trước khi xuất:

```bash
backend/.venv/bin/python backend/scripts/render_thesis_figures.py
backend/.venv/bin/python backend/scripts/assemble_graduation_manuscript.py
```

Bản ghép giữ nguyên chương gốc và thay sơ đồ Mermaid bằng ảnh đã render.
Script tìm Pandoc theo thứ tự: tham số `--pandoc`, `pandoc` trên PATH, rồi
`backend/.runtime/pandoc` (tải bằng `make pandoc`). Tạo DOCX/HTML/PDF và slide:

```bash
make thesis
# tương đương lệnh trên cộng:
backend/.venv/bin/python backend/scripts/build_graduation_documents.py --pdf
```

Kết quả mặc định trong `docs/submission/`:

| Tệp | Nội dung |
| --- | --- |
| `thesis.docx` | Luận văn Word, ảnh nhúng, bảng, liên kết và trường mục lục |
| `thesis.html` | Luận văn HTML có mục lục, CSS và ảnh nhúng; mở trực tiếp bằng trình duyệt |
| `defense.pptx` | Slide PowerPoint và ghi chú thuyết trình từ bản nguồn |
| `thesis.pdf` | Chỉ tạo khi dùng `--pdf`; in HTML bằng Chromium cục bộ |
| `document_manifest.json` | SHA-256, kích thước, nguồn Markdown/CSS/ảnh và phiên bản công cụ |

Manifest xác định những tệp thuộc lần dựng hiện tại. Nếu chạy lại không có
`--pdf`, một PDF từ lần dựng trước có thể còn trong thư mục; PDF đó không thuộc
manifest mới. Dùng `--pdf` khi cần toàn bộ bộ tài liệu đồng bộ.

## Định dạng và thông tin cần bổ sung

DOCX dùng A4; nội dung Times New Roman 13 pt; giãn dòng 1,5; lề trái 3 cm, phải
2 cm, trên/dưới 2,5 cm. Tiêu đề dùng kiểu Heading; bảng 11 pt; đầu bảng lặp lại;
chân trang có trường số trang. Đây là bố cục có thể điều chỉnh khi nhận quy định
của trường, chưa phải xác nhận tuân thủ một mẫu trường cụ thể.

DOCX có **trường mục lục thật**, cần phần mềm dàn trang tính số trang. Sau khi
mở trong Word, chọn toàn bộ nội dung và cập nhật trường (F9 hoặc thao tác tương
ứng trên macOS), rồi chọn cập nhật toàn bộ mục lục. Trong LibreOffice, dùng
Tools → Update → Update All. Kiểm tra bảng, hình, ngắt trang và lưu lại trước
khi nộp. Bản HTML có mục lục liên kết ngay khi dựng; PDF được in từ HTML nên
ngắt trang có thể khác DOCX và không thay thế việc cập nhật trường trong Word.

Chỉ thêm trường, khoa, chuyên ngành, tên sinh viên, mã số và giảng viên khi đã
có thông tin thật. Nội dung này lấy từ Markdown; công cụ không tự suy đoán.

## Quy ước bản nguồn

Lưu Markdown UTF-8. YAML đầu tệp có thể chứa `title`, `subtitle`, `author`,
`date`, `lang: vi`; chỉ khai báo giá trị đã biết. Không bắt buộc có YAML. Trong
luận văn, dùng `#` cho chương, `##`/`###` cho các mục. Số chương/mục được viết
trong tiêu đề để giữ cùng cách đánh số giữa các định dạng. Các trích dẫn `[1]`,
`[2]` và danh mục tài liệu tham khảo giữ nguyên; công cụ không kiểm chứng hay
tự tạo nguồn tham khảo. Dùng bảng Markdown, công thức `$...$`/`$$...$$`, liên
kết `[nhãn](https://...)` và ảnh PNG/JPEG rõ nét.

Ảnh phải tồn tại trong kho dự án. Hỗ trợ đường dẫn tương đối từ thư mục chứa
Markdown hoặc từ gốc dự án, ví dụ:

```markdown
![Kiến trúc hệ thống](docs/figures/system_architecture.png)
```

Với slide, mỗi `##` mở một trang chiếu; `---` cũng có thể ngắt trang chiếu khi
không nằm trong YAML đầu tệp. YAML `title` tạo trang bìa. Giữ mỗi slide ngắn để
PowerPoint không tràn chữ. Ghi chú không xuất hiện trên màn hình trình chiếu:

```markdown
## Phương pháp

- Nội dung đã kiểm chứng từ hệ thống.

::: notes
Lời giải thích dành cho người trình bày.
:::
```

## Phụ thuộc và giới hạn thực thi

Python chỉ dùng thư viện chuẩn cho bộ xuất; không cần thêm `python-docx`,
`python-pptx` hoặc ReportLab. Cần Pandoc có bộ ghi DOCX/PPTX. `--pandoc` ghi đè
lệnh trên PATH; công cụ cũng nhận diện vị trí Anaconda trên máy hiện tại.

PDF cần Node.js và Playwright đã khai báo trong `frontend/package.json`. Sau
khi cài phụ thuộc frontend, cần có Chromium trong cache Playwright hoặc
`backend/data/playwright`. Có thể đặt `PLAYWRIGHT_BROWSERS_PATH` tới cache đã
cài. Bộ xuất không tự tải trình duyệt hay cài gói. Trên môi trường sandbox
macOS của Codex, Chromium có thể cần quyền thực thi ngoài sandbox để đăng ký
cổng tiến trình; nếu bị chặn, lệnh báo lỗi và không tạo tệp giả.

Bộ xuất từ chối nguồn/ảnh/đích vượt ra ngoài thư mục dự án và ảnh từ URL.
HTML dùng tài nguyên nhúng; trình in PDF chặn yêu cầu mạng và JavaScript của
trang. Không dùng raw HTML hoặc raw TeX trong bản nguồn. Thiếu nguồn, thiếu
ảnh, thiếu công cụ, cảnh báo chuyển đổi hoặc lỗi trình duyệt khiến lần dựng
thất bại trước khi công bố tệp mới. Nguồn Markdown, ảnh và dữ liệu nghiên cứu
không bị sửa. Dữ liệu thật phải được tổng hợp, kiểm chứng và trích dẫn trước
khi đưa vào bản nguồn.

Có thể đổi đường dẫn, nhưng tất cả phải nằm trong `--project-root`:

```bash
backend/.venv/bin/python backend/scripts/build_graduation_documents.py \
  --project-root . \
  --manuscript docs/thesis/manuscript.md \
  --slides docs/defense/slides.md \
  --output-dir docs/submission --pdf
```

Tạo gói mã nguồn có thể kiểm tra và chạy lại:

```bash
backend/.venv/bin/python backend/scripts/package_graduation_source.py
```

Lệnh tạo `docs/submission/smart-learning-rag-source.zip` và
`source_manifest.json`. Bên trong ZIP có tiền tố `smart-learning-rag/` và
`SOURCE_MANIFEST.json` ghi hash từng tệp nguồn, không tự hash chính manifest.
Manifest bên ngoài ghi thêm hash của ZIP. Gói giữ mã, kiểm thử, tài liệu,
bản thảo, sơ đồ, báo cáo và các tệp câu hỏi/cấu hình/nhãn được cho phép rõ
ràng trong `backend/data`. Gói bỏ `.env`, dữ liệu tải lên, công việc runtime,
chỉ mục, mô hình, phụ thuộc, cache, kết quả kiểm thử và chính thư mục nộp.
Mẫu `.env.example`/`.env.docker.example` chỉ được giữ khi các khóa bí mật
để trống. Công cụ không đọc các tệp `.env` bị loại và không gọi API. Mẫu
chuỗi khóa giả đã có trong một kiểm thử redaction được cho phép đúng theo
đường dẫn và SHA-256, nhằm giữ nguyên kiểm thử; các khóa có dạng thật khác
trong tệp được chọn sẽ làm lệnh thất bại với giá trị được che.

Kiểm tra tích hợp dùng văn bản và ảnh tạm, không ghi kết quả nghiên cứu:

```bash
backend/.venv/bin/python -m pytest backend/tests/evaluation/test_graduation_documents.py -q
```

Kiểm tra đọc lại XML DOCX/PPTX, tiếng Việt, ảnh nhúng, liên kết, Heading, mục
lục, lề, phông, ghi chú slide và hash. Khi đủ phụ thuộc, kiểm tra PDF còn đọc
lại văn bản và kích thước A4 bằng PyMuPDF đang có trong backend. Việc nhìn lại
bản cuối trong Word/PowerPoint và trình xem PDF vẫn cần thiết khi nội dung
thật thay đổi độ dài.

## Slide và phiếu duyệt

PowerPoint được tạo với bố cục 16:9, chữ Arial, màu mực/teal, số slide và sơ đồ kiến trúc bằng shape chỉnh sửa được. Nội dung/ghi chú/ảnh của nguồn Markdown được giữ; chỉ sơ đồ chi tiết quá cao được thay cách trình bày trên slide bằng bản rộng, không sửa kiến trúc. Biểu đồ so sánh trên slide được vẽ bằng shape từ bảng đếm trong `slides.md`; PNG gốc vẫn giữ ở bộ bằng chứng nghiên cứu. Kết quả được kiểm tra bằng XML và thumbnail QuickLook của bản xem thử; vẫn cần mở trực tiếp trên máy trình chiếu để kiểm tra font và diễn tập.

Phiếu duyệt nhãn được tạo độc lập, không gọi LLM; xem [hướng dẫn](../review/README.md). Tạo vào thư mục mới để bảo toàn công việc người duyệt. CSV bộ câu hỏi gốc, kết quả nghiên cứu và chữ ký/người duyệt không bị công cụ sửa.
