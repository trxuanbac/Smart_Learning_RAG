# Frontend — smart-learning-rag

React + TypeScript + Vite, Tailwind CSS, Radix Dialog và các UI primitives nhỏ.
Giao diện tiếng Việt cho ADMIN / LECTURER / STUDENT, dùng API thật `/api/v1`.

## Cài đặt và chạy

Cần Node.js 22.13+ hoặc 24, backend đã migrate/seed theo [README gốc](../README.md).

```bash
npm ci
test -f .env || cp .env.example .env
npm run dev
```

`.env` dùng `VITE_API_BASE_URL=/api/v1` (cũng là mặc định).
Vite proxy tới backend 127.0.0.1:8000; Docker dùng Nginx cùng origin.
Origin frontend cần nằm trong `CORS_ORIGINS` của backend. Không đặt OpenAI/JWT
secret trong bất kỳ biến VITE nào vì bundle được gửi tới trình duyệt.

Google Identity Services được bật bằng `GOOGLE_CLIENT_ID` ở backend, không cần
biến VITE hoặc Client Secret. Xem [thiết lập Google](../docs/GOOGLE_AUTH_SETUP.md).
Mở `http://localhost:5173/login` khi thử với origin Google đã đăng ký.

Đăng nhập bằng tài khoản đã đăng ký hoặc seed development. Mật khẩu seed lấy từ
`DEV_SEED_PASSWORD` của backend, không có tài khoản giả trong frontend.

## Cấu trúc

- `api/`: HTTP client và authApi/userApi/majorApi/subjectApi/documentApi/conversationApi.
- `contexts/`: AuthContext, profile hiện tại và login/logout.
- `routes/`: ProtectedRoute, RoleGuard và route tree.
- `layouts/`: điều hướng desktop/mobile theo vai trò.
- `pages/`: dashboard, môn/tài liệu, hội thoại, chat và quản trị.
- `components/`: form, message list, source card và UI primitives.
- `hooks/`: tải dữ liệu, bỏ qua response của request đã lỗi thời.
- `types/`, `utils/`: model TypeScript khớp backend, format và token storage.

Access token lưu trong `sessionStorage` của tab để hỗ trợ tải lại trang; logout
hoặc 401 xóa token/profile. Backend kiểm tra role và trạng thái user ở mỗi
request. Nguồn chỉ lấy từ response backend; tải PDF qua Bearer-authenticated API.

## Kiểm thử và build

```bash
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright tự bật Vite. Các browser test mặc định có HTTP fixture được ghi rõ là
kiểm thử, không phải dữ liệu luận văn. Browser test nối PostgreSQL/backend thật
được hướng dẫn riêng tại [kiểm chứng](../docs/validation.md).

## Luồng demo

Admin tạo ngành/môn, cấp role giảng viên. Giảng viên tải PDF SUBJECT có môn;
đợi READY. Sinh viên mở môn/tài liệu, tạo hội thoại SUBJECT và hỏi đáp, hoặc tải
PDF PRIVATE rồi tạo PRIVATE_DOCUMENT. Thẻ nguồn hiển thị document_name, trang và
similarity từ backend. Đăng nhập user khác không thấy tài liệu private của bạn.

## Source viewer và bản build Docker

SourceCard chỉ hiện metadata/text do backend cung cấp. “Xem nguồn” fetch PDF với Bearer, mở dialog tại #page, revoke blob URL khi đóng; “Xem đoạn tham chiếu” dùng chunk text SQL nếu có. Điểm hiển thị cosine hai chữ số, không phải xác suất đúng. Client dịch lỗi nghiệp vụ sang tiếng Việt, không render HTML LLM.

Docker build dùng VITE_API_BASE_URL=/api/v1, Nginx proxy backend cùng origin; không có backend secret trong bundle. Xem [RUNBOOK](../docs/RUNBOOK.md), [UI design](../docs/frontend-design.md) và [acceptance](../docs/E2E_ACCEPTANCE_TEST.md). Frontend chưa có lint script riêng; typecheck/build/Prettier và tests được kiểm tra, không báo đã chạy npm lint.
