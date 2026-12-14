# Quy tắc giao diện

Tài liệu này là nguồn chuẩn cho mọi thay đổi giao diện. Token nằm trong
`src/styles/product-theme.css` (nạp sau cùng, ghi đè CSS cũ). Khi thêm CSS mới,
dùng token; không viết mã màu, bo góc hay thời lượng cứng.

## Màu

| Vai trò | Token | Sáng | Tối |
| --- | --- | --- | --- |
| Màu nhấn (link, trạng thái chọn, tiến trình, focus) | `--color-accent` | `#2563eb` | `#3b82f6` |
| Nền nhấn nhạt | `--color-accent-soft` | `#eff6ff` | xanh 14% |
| Viền nhấn | `--color-accent-border` | `#bfdbfe` | xanh 32% |
| Nút chính (mực) | `--color-primary` | `#18181b` | `#fafafa` |
| Chữ / chữ phụ | `--color-foreground` / `--color-muted-foreground` | zinc | zinc |
| Viền | `--color-border` / `--color-border-strong` | zinc | zinc |

- **Một màu nhấn duy nhất** (xanh dương). Không dùng teal, indigo hay gradient.
- **Một họ xám duy nhất: zinc** (`#fafafa … #09090b`). Không dùng slate/gray.
- Màu trạng thái giữ riêng: xanh lá = sẵn sàng, vàng = đang xử lý, đỏ = lỗi.
- Class Tailwind `text-foreground`, `bg-card`… đọc token lúc chạy nên tự đổi
  theo nền tối; `text-primary` là màu nhấn.

## Hình khối

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--radius-inline` | 4px | thanh tiến trình, kbd, đoạn tô sáng |
| `--radius-control` | 8px | nút, ô nhập, select |
| `--radius-card` | 12px | thẻ, bảng |
| `--radius-modal` | 14px | hộp thoại, popover |
| `--radius-pill` | 999px | chip, nhãn trạng thái |

Viền 1px cho thẻ; bóng đổ chỉ dành cho lớp nổi (dialog, popover, menu).

## Chuyển động

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--motion-press` | 110ms | phản hồi khi nhấn (`scale(0.97)`) |
| `--motion-enter` | 200ms | phần tử xuất hiện, đổi trạng thái |
| `--motion-special` | 420ms | khoảnh khắc hiếm (chuyển sáng/tối) |
| `--ease-ui` | `cubic-bezier(0.23, 1, 0.32, 1)` | mọi hiệu ứng |

Nguyên tắc:

1. Mỗi hiệu ứng phải có mục đích (phản hồi, liên tục không gian, đổi trạng
   thái). Không có mục đích thì không làm.
2. Thao tác lặp lại nhiều (đổi tab, cuộn, chuyển trang qua menu) **không** có
   hiệu ứng.
3. Chỉ animate `transform`, `opacity`, màu nền/viền. Văn bản đang đọc không
   bao giờ di chuyển để trang trí.
4. Tiến trình chỉ phản ánh sự kiện thật từ backend, không chạy giả theo giờ.
5. `prefers-reduced-motion` tắt mọi hiệu ứng (quy tắc chung trong
   `styles.css`). Animation lặp phải kết thúc ở trạng thái hiển thị đầy đủ.
6. Animation lặp phải dừng khi khuất màn hình (`usePlayWhenVisible`).

## Các mẫu đã có

- `ReplyProgress`: dải 4 bước khi đang trả lời (Tìm nguồn → Viết câu trả lời →
  Kiểm chứng trích dẫn → Lưu hội thoại).
- Chip trích dẫn ↔ thẻ nguồn: rê chuột hoặc focus một bên thì cả cặp sáng lên
  (`is-evidence-linked`), không tự cuộn.
- `SkeletonRows`, `DashboardSkeleton`: khung chờ cùng hình dạng nội dung thật.
- Khung đối chiếu trượt vào từ bên phải; đoạn Word được trích có vệt quét.
- Chuyển sáng/tối lan tròn từ nút (View Transitions, có dự phòng).
- Trang đăng nhập: minh hoạ tự diễn 10 giây.

## Bố cục

- ≤ 1024px: thanh bên mặc định thu gọn thành dải icon.
- ≤ 760px: 3 số liệu tổng quan xếp một hàng; thẻ nguồn xếp dọc.
- Ô nhập có icon: bọc trong `.collection-search` hoặc `.auth-input-wrap`.

## Kiểm tra trước khi gộp

- `make check` và `make test-e2e`.
- Chụp lại các trang đã đổi ở 1440 / 768 / 390px, cả nền sáng và tối.
- Đếm mã màu lạ: mọi mã hex ngoài zinc, màu nhấn và màu trạng thái là lỗi.
