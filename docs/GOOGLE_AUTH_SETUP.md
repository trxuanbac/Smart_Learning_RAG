# Bật đăng ký và đăng nhập Google

Google Identity Services cho phép tạo tài khoản sinh viên và đăng nhập bằng Google ở cả `/login` và `/register`. Email/mật khẩu hiện có vẫn dùng bình thường. Backend kiểm tra chữ ký RSA và claims của Google rồi cấp JWT riêng của ứng dụng. Không dùng Gemini API key, không cần OAuth Client Secret, không yêu cầu quyền Drive/Gmail.

## 1. Tạo OAuth Web Client ID

1. Mở [Google Auth Platform](https://console.cloud.google.com/auth/overview), chọn project Google Cloud của bạn (có thể dùng project đang dùng cho Gemini).
2. Nếu chưa cấu hình, chọn **Get started**. Trong **Branding**, đặt App name là `Smart Learning RAG`, chọn email hỗ trợ và email liên hệ thật của bạn.
3. Chọn Audience phù hợp. Tài khoản Gmail cá nhân thường dùng **External**; **Internal** chỉ dành cho tổ chức Google Workspace. Khi giao diện có mục Test users ở chế độ Testing, thêm các email sẽ dùng để thử và bảo vệ đồ án.
4. Vào **Clients → Create client → Web application**, đặt tên `smart-learning-rag-web`.
5. Trong **Authorized JavaScript origins**, thêm từng dòng:

   ```text
   http://localhost
   http://localhost:5173
   ```

   Nếu chạy Docker, thêm `http://localhost:8080`. Khi có tên miền thật, thêm origin HTTPS chính xác, ví dụ `https://learning.example.edu.vn`. Không thêm `/login`, `/api/v1`, dấu `/` cuối hoặc wildcard vào origin. Dùng `http://localhost:5173` khi thử Google; mở web bằng địa chỉ khác thì origin đó cũng phải được Google chấp nhận và cấu hình riêng.
6. **Authorized redirect URIs** có thể để trống: ứng dụng dùng GIS popup JavaScript callback, không dùng redirect code flow.
7. Tạo client và sao chép **Client ID**, dạng `1234567890-abc.apps.googleusercontent.com`. Client ID là thông tin công khai. Không gửi Client Secret/API key, không tải file credentials JSON vào repository.

[Hướng dẫn tạo client chính thức](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Chỉ các thông tin định danh `openid`, `email`, `profile` cần cho đăng nhập; không bổ sung sensitive scopes để làm tính năng này.

## 2. Cấu hình backend

Điền Client ID thật vào `backend/.env` trên máy bạn:

```dotenv
GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
CORS_ORIGINS=["http://localhost:5173","http://127.0.0.1:5173"]
```

Giữ nguyên JWT_SECRET_KEY, DATABASE_URL và API key hiện tại. Giá trị minh họa ở trên không phải Client ID hoạt động. Khi chưa có Client ID, để `GOOGLE_CLIENT_ID=` trống; giao diện ghi rõ Google chưa được bật và vẫn cho đăng nhập email.

Từ thư mục project:

```bash
cd backend
.venv/bin/python -m pip install -r requirements.txt
# Dừng backend và sao lưu trước migration trên database đang có dữ liệu.
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1
```

Migration `8b13f6a29c40` thêm `users.google_subject`, cho phép `password_hash` null ở tài khoản chỉ dùng Google và bắt buộc có ít nhất một phương thức đăng nhập. Không thay ID/email/hash/quyền của tài khoản hiện tại, không tạo bảng thứ chín. Downgrade bị chặn nếu đã có tài khoản liên kết Google, tránh xóa phương thức đăng nhập. Xem [sao lưu](BACKUP_RESTORE.md) trước khi thao tác database thật.

## 3. Chạy frontend

Từ thư mục project, mở terminal khác:

```bash
cd frontend
npm install
npm run dev -- --port 5173
```

Mở **http://localhost:5173/login**. Vite proxy `/api/v1` tới backend; không cần VITE_GOOGLE_CLIENT_ID hoặc đưa bí mật vào frontend. Nếu có `frontend/.env` cũ, đặt `VITE_API_BASE_URL=/api/v1`, rồi khởi động lại Vite.

Docker: điền `GOOGLE_CLIENT_ID` trong `.env.docker`, thêm origin `http://localhost:8080` vào Google Console và CORS_ORIGINS, sau đó rebuild/restart bằng lệnh triển khai hiện có. Cấu hình production phải dùng HTTPS, APP_ENV=production và CORS_ORIGINS đúng origin của web. Ưu tiên reverse proxy cùng origin cho frontend/API để cookie SameSite=Lax hoạt động; cấu hình web/API khác site chưa được hỗ trợ. Nginx có COOP `same-origin-allow-popups` và Referrer-Policy cho GIS. Nếu proxy ngoài tự đặt CSP, cho phép các endpoint GIS theo tài liệu chính thức.

## 4. Cách dùng và kiểm tra

- Email mới: bấm **Tiếp tục với Google**, chọn tài khoản. Backend tạo duy nhất một user STUDENT; không tự cấp LECTURER/ADMIN.
- Email đã có tài khoản mật khẩu: lần đầu sẽ hỏi **Mật khẩu tài khoản hiện có**. Chỉ sau khi xác nhận đúng mới liên kết Google; giữ nguyên tài liệu, lịch sử, quyền và mật khẩu cũ.
- Tài khoản đã liên kết: những lần sau dùng Google trực tiếp. Backend nhận diện bằng Google `sub`, không lấy email làm khóa liên kết lâu dài; Google đổi email không tự đổi email nội bộ.
- Tài khoản Google mới không được tạo mật khẩu mặc định và chưa có chức năng tự đặt mật khẩu. Muốn dùng tài khoản đó, tiếp tục đăng nhập Google.
- Tài khoản bị quản trị viên khóa không đăng nhập được bằng cả hai cách.
- Thử đăng xuất rồi đăng nhập lại; thử sai mật khẩu ở bước liên kết; kiểm tra `/api/v1/auth/me` và vai trò từ DB.

`/api/v1/auth/google/config` chỉ trả enabled/client_id/nonce và đặt challenge HttpOnly 10 phút. `/api/v1/auth/google/login` chỉ nhận JSON credential/nonce/password tùy chọn, kiểm tra Origin, cookie và nonce trước khi kiểm tra RS256/aud/iss/exp/iat/email_verified/sub. JWT challenge có audience riêng nên không dùng được làm access token. Token Google và mật khẩu không lưu vào URL, sessionStorage, log hoặc database; chỉ JWT ứng dụng được lưu vào sessionStorage theo luồng hiện có. Khóa công khai Google được cache 5 phút và fetch với timeout 5 giây.

Nonce hết hạn sau 10 phút: chọn Thử lại; khi đang ở hộp liên kết, đóng hộp rồi đăng nhập Google lại. Thông báo `origin_mismatch`/`invalid_client`: kiểm tra Web Client ID và origin đúng protocol/host/port, đợi cấu hình Google cập nhật rồi tải lại. Popup không mở: cho phép popup Google, kiểm tra COOP/CSP của proxy. Mạng tới Google lỗi: dùng email nếu tài khoản có mật khẩu và thử Google lại sau.

## 5. Test tự động

```bash
cd backend
.venv/bin/python -m pytest tests/business/test_google_auth.py tests/business/test_google_auth_migration.py tests/business/test_auth.py -q
cd ../frontend
npm test -- src/pages/LoginPage.google.test.tsx src/lib/googleIdentity.test.ts src/contexts/AuthContext.test.tsx
npm run build
```

Tests backend sinh RSA key tại runtime và chỉ thay endpoint JWKS; không giả lập kết quả xác minh token. Database test tách biệt, không đăng ký user Google vào database thật. Tests frontend/Playwright dùng GIS/API fixture có ghi rõ, không chứng minh đăng nhập tài khoản Google thật. Nghiệm thu thực tế cần Web Client ID của chủ dự án và thao tác chọn tài khoản trên trình duyệt; code không tự tạo credentials trên Google Console.

Nguồn kỹ thuật: [verify ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), [GIS JavaScript API](https://developers.google.com/identity/gsi/web/reference/js-reference), [thiết lập origins, COOP, CSP](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).
