# Đưa smart-learning-rag lên Internet

Bản chuẩn bị ngày 23/10/2026 được thực hiện tại máy phát triển, không mua dịch vụ và không gọi Gemini/OpenAI. Website chưa được mở công khai. Bộ cấu hình production dùng cùng mã nguồn, `/api/v1`, tám bảng nghiệp vụ và một backend worker.

## Phần đã chuẩn bị tại máy

| Thành phần | File/hướng dẫn |
| --- | --- |
| Docker production độc lập, database/backend không publish cổng | `docker-compose.production.yml` |
| Gateway HTTPS, chuyển HTTP sang HTTPS, lưu chứng chỉ lâu dài | `deploy/Caddyfile` |
| IP thật của người dùng, chống giả mạo header, giới hạn theo IP, hỗ trợ SSE | `deploy/nginx.production.conf` |
| Cấu hình mẫu không chứa khóa | `.env.production.example` |
| Tạo file riêng tư, sinh mật khẩu/JWT mới, không ghi đè file cũ | `backend/scripts/prepare_production.py` |
| Kiểm tra cấu hình và Compose, không gọi nhà cung cấp | `backend/scripts/check_production.py` |
| Sao lưu đúng PostgreSQL và volume Docker đang dùng, có xác nhận downtime | `backend/scripts/backup_compose.py` |
| Hướng dẫn chi tiết cấu hình/mạng | [PRODUCTION_CONFIGURATION](PRODUCTION_CONFIGURATION.md) |
| Hướng dẫn sao lưu và diễn tập phục hồi | [COMPOSE_BACKUP](COMPOSE_BACKUP.md), [BACKUP_RESTORE](BACKUP_RESTORE.md) |

Frontend đã được cập nhật Vitest cùng lockfile để xử lý các cảnh báo của bộ công cụ kiểm thử. Kết quả kiểm tra phần mềm, Docker và giới hạn nghiệm thu được ghi riêng trong `verification/production-preparation-2026-10-23/verification.json`. Kết quả này không phải số liệu nghiên cứu hoặc bằng chứng chịu tải production.

## Những việc chưa cần mua gì

Có thể tiếp tục chạy ứng dụng localhost, chạy kiểm thử, kiểm tra cấu hình và diễn tập backup/restore bằng Docker cục bộ. Xem các lệnh kiểm thử ở cuối tài liệu. Không cần mua chứng chỉ TLS riêng cho cấu hình này: Caddy hỗ trợ chứng chỉ tự động qua ACME khi đã có hostname và máy chủ phù hợp. Chứng chỉ public chỉ được cấp khi DNS/cổng truy cập đáp ứng [điều kiện của Caddy](https://caddyserver.com/docs/automatic-https).

Không tự tạo hostname giả để làm cho preflight đạt. Chưa có hostname thì giữ file mẫu, không cần tạo `.env.production` ngay. Các bước trong phần kế tiếp chỉ thực hiện khi đã có thông tin thực.

## Khi đã có hostname và nơi chạy

1. Chọn hostname do bạn kiểm soát và máy chủ chạy được Docker. Có thể dùng hạ tầng sẵn có của trường/lớp nếu được cấp quyền. Trỏ DNS về máy chủ; kiểm tra firewall và quyền truy cập TCP 80/443. Không mở cổng PostgreSQL/backend ra Internet.
2. Từ thư mục dự án hiện tại, tạo cấu hình riêng tư:

   ```bash
   backend/.venv/bin/python backend/scripts/prepare_production.py \
     --domain TEN_MIEN_THAT --email EMAIL_QUAN_TRI \
     --from-backend-env backend/.env
   ```

   Hai giá trị viết hoa là chỗ điền thông tin thực. `--from-backend-env` chỉ sao chép danh sách cho phép gồm model, provider key, Google Client ID và một số tham số RAG/OCR; không sao chép database URL hoặc JWT cũ. Nếu không muốn nhập khóa từ file hiện tại, bỏ tùy chọn này và sửa file mới bằng trình soạn thảo riêng tư. Cả file nguồn và file đích phải thuộc người chạy và không cho group/others đọc (`chmod 600`). Không gửi nội dung `.env.production` lên chat.
3. Kiểm tra:

   ```bash
   backend/.venv/bin/python backend/scripts/check_production.py --env-file .env.production
   ```

   `PASS` chỉ xác nhận các mục đã kiểm tra cục bộ. Các mục `MANUAL` cần kiểm chứng trên máy chủ thật. Checker không kiểm tra model có quyền truy cập, DNS ownership, tài khoản Google thật hoặc quota Gemini. Biến môi trường dùng một dòng, không nội suy và không chứa `$` hoặc backslash để tránh khác biệt giữa dotenv và Compose. Checker loại biến cấu hình từ shell khi render Compose. Khi tự dùng Docker Compose bên ngoài checker, bảo đảm shell không export các biến cùng tên: [Docker ưu tiên giá trị trong shell hơn `--env-file`](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/).
4. Chuẩn bị Google Console: thêm đúng `https://TEN_MIEN_THAT` vào Authorized JavaScript origins, kiểm tra cấu hình audience/branding và các URL chính sách áp dụng cho ứng dụng. Xem [GOOGLE_AUTH_SETUP](GOOGLE_AUTH_SETUP.md). Không cần đưa OAuth Client Secret hoặc Gemini API key vào frontend.
5. Sao lưu và chuẩn bị chuyển dữ liệu. Bản ZIP nguồn không chứa người dùng, PDF, database, index hay API key. Các volume production mới ban đầu rỗng. Cần chuyển PostgreSQL, uploads, Chroma và research runtime cùng nhau, giữ đúng embedding model/dimension và kiểm tra lại đường dẫn PDF trên Linux. Công cụ restore hiện hỗ trợ đích cô lập `*_restore`/`*_test`; không dùng nó để ghi đè trực tiếp database đang phục vụ. Chỉ chuyển traffic sau khi đã kiểm tra phục hồi và có kế hoạch quay về bản cũ.
6. Trên máy chủ đã chuẩn bị, sau khi cấu hình/dữ liệu được kiểm tra và quyết định mở dịch vụ:

   ```bash
   docker compose --env-file .env.production -f docker-compose.production.yml build
   docker compose --env-file .env.production -f docker-compose.production.yml up -d
   docker compose --env-file .env.production -f docker-compose.production.yml ps
   ```

   Đây là lệnh mở dịch vụ public, chưa được chạy trong đợt chuẩn bị. Chỉ chọn một file production; không gộp với Compose localhost. Backend chạy `alembic upgrade head` rồi một worker; không tự seed tài khoản demo. Nếu chưa có Python environment trên VPS, có thể tạo/kiểm tra cấu hình bằng môi trường backend tại máy hiện tại và chuyển file riêng tư qua kênh quản trị đã có; chỉ source code được đóng gói công khai.

## Trước khi nhận người dùng

- Kiểm tra HTTPS thật, đăng ký/đăng nhập, Google login với tài khoản chủ sở hữu, quyền ADMIN/LECTURER/STUDENT và việc cách ly PDF riêng tư.
- Kiểm tra PDF thật, citation, streaming, timeout và lỗi hết quota. Chỉ gọi Gemini khi chủ dự án cho phép; các kiểm thử chuẩn bị hiện dùng fixture và không phát sinh lời gọi LLM.
- Mở thử cho một nhóm nhỏ, đo độ trễ/CPU/RAM/dung lượng và lưu lượng Gemini. Các proxy hiện giới hạn theo IP; chưa có quota ngân sách theo tài khoản hoặc cam kết số người dùng đồng thời. Cần bổ sung/đặt chính sách hạn mức trước khi cho đăng ký đại trà.
- Lưu bản sao lưu ra vị trí khác máy chủ và diễn tập phục hồi định kỳ. Công cụ backup offline gây gián đoạn ngắn nếu dùng `--stop-services`; lịch tự động chưa được cài lên máy đang chạy.
- Kiểm tra lại image/dependency và lỗ hổng trước ngày phát hành. `npm audit` sạch ở lần kiểm tra không thay thế rà soát backend, hệ điều hành, tài khoản quản trị hoặc kiểm thử tải. Backend runtime còn dùng khoảng phiên bản trong `requirements.txt`, chưa có lockfile Linux với hash/digest toàn bộ phụ thuộc.

## Kiểm tra lại tại máy

```bash
backend/.venv/bin/python -m pytest backend/tests/operations -q
backend/.venv/bin/python backend/scripts/audit_project_contract.py
```

Diễn tập Docker thật với dữ liệu tổng hợp, không publish cổng (cần image backend kiểm thử đã build và `postgres:18-alpine` cục bộ):

```bash
docker build -t smart-learning-rag-production-check-backend backend
RUN_DOCKER_OPERATION_TESTS=1 backend/.venv/bin/python -m pytest \
  backend/tests/operations/test_compose_backup_docker.py -q -s
```

Từ thư mục `frontend`, chạy `npm ci`, `npm test`, `npm run build`, `npm audit` và `npm run test:e2e`. Nếu Playwright báo thiếu trình duyệt, chạy `npx playwright install chromium --only-shell`. Các bài E2E mặc định dùng API fixture; hai bài tích hợp backend thật yêu cầu cấu hình harness riêng.
