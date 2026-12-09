# Cài đặt lặp lại, CI và đo tải cục bộ

## Kiểm chứng cài sạch ngày 24/10/2026

Lock đã được cài vào virtual environment mới trên Linux ARM64/Python3.12.15 từ PyPI và kho CPU PyTorch chính thức, bắt buộc khớp hash; `pip check`, import CPU Torch/Chroma/sentence-transformers và 1.369 test đạt. Có 32 ca skip vì công cụ ngoài môi trường tối thiểu (Pandoc/Node, Docker CLI, dữ liệu OCR Việt/Anh và diễn tập backup opt-in). Không coi những ca đó là đã kiểm chứng trong Linux tối thiểu. Bộ đầy đủ trên máy phát triển có 1.400 test đạt và một ca backup opt-in bỏ qua; hồi quy Nginx/proxy được chạy riêng sau đó.

Image backend đã chuyển sang kiểm tra manifest trước cài và dùng lock tương ứng kiến trúc với `--require-hashes`, CPU Torch cài riêng. Image mới đã build và chạy health/request ID bằng user không root, không mạng. Image frontend cũng đã build; worker PDF.js thật được kiểm tra MIME JavaScript và file thiếu trả404. Cấu hình development và production đều có hồi quy Nginx cho `.mjs`.

Linux amd64 mới được resolve/pin/hash, chưa có lượt thực thi sạch trên kiến trúc đó trong đợt này. CI GitHub đã chuẩn bị nhưng chưa chạy từ xa. Bằng chứng chi tiết ở [nghiệm thu](verification/research-operations-2026-10-24/verification.json).

## Dependency backend

`backend/requirements.txt` và `requirements-dev.txt` vẫn là các nguồn khai báo dependency theo PROJECT CONTRACT. Các file trong `backend/requirements-locks/` chốt toàn bộ dependency bắc cầu bằng phiên bản chính xác và SHA256, dành cho **Python 3.12 trên Linux amd64/arm64**, dùng PyTorch CPU. Đây không phải bản `pip freeze` từ macOS.

| File | Vai trò |
|---|---|
| `linux-amd64.lock` | Runtime Linux x86_64 |
| `linux-arm64.lock` | Runtime Linux aarch64 |
| `torch-cpu.lock` | Wheel CPU được cài trước, không kéo CUDA |
| `tooling.lock` | uv 0.13.5 và Ruff 0.17.1 dùng để kiểm tra/tạo lock |
| `manifest.json` | Hash nguồn khai báo, hash từng lock, số package, Python và resolver |

Kiểm tra provenance không cần mạng và chưa cần cài dependency:

```bash
cd smart-learning-rag/backend
python scripts/check_dependency_locks.py
```

Cài trên Linux amd64 trong virtual environment Python 3.12:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python scripts/check_dependency_locks.py
python -m pip install --require-hashes --no-deps --only-binary=:all: \
  --index-url https://download.pytorch.org/whl/cpu \
  -r requirements-locks/torch-cpu.lock
python -m pip install --require-hashes --only-binary=:all: \
  -r requirements-locks/linux-amd64.lock -r requirements-locks/tooling.lock
python -m pip check
```

Trên Linux ARM64 thay `linux-amd64.lock` bằng `linux-arm64.lock`. Tách bước Torch giúp các dependency còn lại lấy từ PyPI, tránh dò tất cả package qua kho PyTorch. Mỗi wheel tải xuống đều phải khớp hash; thiếu wheel phù hợp sẽ báo lỗi thay vì tự build source. Không áp dụng lock Linux lên macOS/Windows; các hệ đó có thể dùng `requirements-dev.txt` như trước hoặc chạy Docker Linux.

Khi chủ động cập nhật dependency:

```bash
python scripts/regenerate_dependency_locks.py
python scripts/check_dependency_locks.py
```

Lệnh tái tạo dùng container Python 3.12 Linux riêng, mạng tới PyPI và kho CPU chính thức của PyTorch, cùng uv đã pin/hash. Nó không mount `.env`, PDF, database hoặc model cache của ứng dụng. Có thể dùng `--image <image-Python3.12-Linux-đã-có>` để tránh tải base image. Sau đó phải cài sạch với hash, chạy `pip check`, test backend và kiểm tra contract trước khi nhận bản lock mới. Không sửa riêng `manifest.json` để bỏ qua nguồn đã thay đổi. Khi nâng uv, cần duyệt và cập nhật bootstrap tooling lock tương ứng; script cố ý không tự đổi resolver.

Lock pin dependency Python, chưa tạo môi trường giống nhau từng byte: base image, OS libraries, Python patch release và CPU vẫn có thể khác. Model embedding cần quản lý revision/cache theo hồ sơ thực nghiệm riêng. Kết quả nghiên cứu cũ giữ nguyên dependency snapshot của lần chạy đó; lock mới không chứng minh đã chạy lại thí nghiệm.

Tham chiếu: [pip hash checking](https://pip.pypa.io/en/stable/topics/secure-installs/), [uv pip compile](https://docs.astral.sh/uv/pip/compile/).

## CI chuẩn bị cho GitHub

`.github/workflows/ci.yml` chạy khi push, pull request hoặc khởi chạy thủ công **sau khi repository được đưa lên GitHub**. Tạo file workflow chưa có nghĩa đã chạy trên GitHub; workspace hiện không cần có Git remote.

- Backend: Python 3.12, kiểm tra lock, cài CPU/hash lock, `pip check`, Ruff, contract và pytest bằng cấu hình test/offline. Không đưa provider key, SMTP hoặc database thật vào job.
- Frontend: Node 24, `npm ci`, unit test, type check/build và Playwright với dữ liệu fixture. Kiểm thử backend thật vẫn là lựa chọn riêng, không bật trong CI này.
- Chỉ cấp `contents: read`; checkout không giữ credential. GitHub Actions được chốt bằng commit SHA của release chính thức.
- Test chuyển PDF luận văn thật `test_pdf_contains_real_vietnamese_text_and_a4_pages` được loại rõ ràng trong job backend vì cần Pandoc, frontend npm và Chromium cục bộ. Các test an toàn của trình xuất vẫn chạy; các test DOCX/PPTX tự skip khi thiếu Pandoc. Bài diễn tập backup Docker vẫn opt-in. Không xem các mục skip là bằng chứng đã kiểm chứng xuất PDF/khôi phục.

Chạy các kiểm tra tương ứng tại máy phát triển:

```bash
cd backend
python -m ruff check app scripts tests
python scripts/audit_project_contract.py
python -m pytest -q
cd ../frontend
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

## Đo tải HTTP an toàn trên localhost

`backend/scripts/measure_local_load.py` đo độ trễ đến khi nhận HTTP response header trên endpoint nhỏ, chỉ GET. Mặc định 50 yêu cầu `/health`, đồng thời 2, tối đa 5 yêu cầu/giây và dừng lập lịch sau 30 giây. Mọi báo cáo lấy số quan sát thực tế; không tạo điểm hoặc công suất giả.

```bash
cd backend
python scripts/measure_local_load.py \
  --base-url http://127.0.0.1:8000 \
  --requests 50 --concurrency 2 --requests-per-second 5 \
  --duration 30 --timeout 5 \
  --output data/evaluation/results/local-http-load-001.json
```

Các đường dẫn được phép: `/health`, `/api/v1/auth/me`, `/api/v1/documents`, `/api/v1/subjects`, `/api/v1/conversations`. Có thể lặp `--endpoint` để xoay vòng; documents/conversations tự giới hạn 20 dòng. Endpoint cần đăng nhập lấy bearer token từ biến môi trường `LOCAL_LOAD_BEARER_TOKEN`, hoặc tên biến khác bằng `--token-env`; không truyền token trong tham số lệnh, URL, file kết quả hoặc commit. Chỉ dùng token của tài khoản kiểm thử bạn được phép sử dụng. Không cần token khi chỉ đo health.

Giới hạn cứng: tối đa 1.000 yêu cầu, 20 đồng thời, 50 yêu cầu/giây, 60 giây lập lịch và 30 giây timeout tổng cho mỗi yêu cầu. Yêu cầu đang chạy được hoàn tất hoặc timeout sau hạn lập lịch. Chỉ chấp nhận origin `127.0.0.1`, `localhost` hoặc `[::1]`; localhost kết nối trực tiếp loopback, không qua DNS/proxy môi trường. Không theo redirect, không đọc/lưu body, không log token hoặc lỗi kết nối chi tiết. File báo cáo phải mới, không ghi đè lần đo cũ.

JSON gồm số thực hiện/thành công/lỗi, mã HTTP, loại lỗi transport, số yêu cầu theo endpoint, thời gian, RPS quan sát và min/mean/p50/p95/max. Percentile nội suy tuyến tính từ latency của **mọi yêu cầu đã hoàn tất, kể cả lỗi/timeout**. Exit code: 0 khi có quan sát và không lỗi; 1 khi HTTP/transport lỗi; 2 khi tham số/token/output không hợp lệ. Phần chưa được lập lịch do giới hạn thời gian không được điền latency giả.

**Phép đo này không đánh giá RAG, chất lượng câu trả lời, công suất Gemini hoặc số người dùng production.** Muốn đánh giá các phần đó cần quy trình, dữ liệu và cho phép gọi provider riêng. Số lượng request nhỏ trên máy phát triển chỉ là kiểm tra transport ban đầu.

Bản đo thực tế giới hạn 20 GET `/health` được lưu tại `docs/verification/reproducibility-2026-10-24/local-read-only-load.json`; đây là số liệu HTTP cục bộ, không dùng thay kết quả luận văn về retrieval/generation.
