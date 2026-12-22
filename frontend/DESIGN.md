# Quy tắc giao diện

Tài liệu này là nguồn chuẩn cho mọi thay đổi giao diện. Phong cách hiện tại là
**"ấm, nét mực"**, cùng ngôn ngữ với WeatherGen của nhóm G6: nền xám, khung trắng
bo lớn, viền mực đen, kem/vàng/đào, nút nâu.

Thứ tự nạp CSS (`src/main.tsx`): `styles.css` → `dark-theme.css` →
`product-theme.css` → **`warm-theme.css`**. Lớp cuối cùng quyết định giao diện:
selector bắt đầu bằng `html:root:root body` để thắng cả hai lớp trước mà không
cần `!important`. Khi thêm CSS mới, dùng token bên dưới; không viết mã màu, bo
góc hay thời lượng cứng.

## Màu

| Vai trò | Token | Sáng | Tối |
| --- | --- | --- | --- |
| Nền ngoài khung | `--ground` | `#e4e4e4` | `#0e0e10` |
| Mặt khung, thẻ | `--surface` | `#ffffff` | `#1b1b1e` |
| Mực (chữ, viền nhấn) | `--ink` | `#1f1f1f` | `#ececef` |
| Chữ phụ | `--ink-muted` | `#4b4b55` | `#b4b4bd` |
| Đường kẻ mảnh | `--line` | `#e6e6e9` | `#2c2c31` |
| Mục đang chọn (menu, hội thoại) | `--pill` | `#feecbc` | `#3b2f12` |
| Bong bóng câu hỏi | `--bubble` | `#fff0c5` | `#33290f` |
| Đốm góc, nền phụ | `--peach` / `--cream` | `#ffdcb6` / `#fef8c4` | tối hoá |
| Vàng nhấn (logo, tô sáng) | `--yellow` | `#ffd565` | — |
| Cam (thanh, viền chip trích dẫn) | `--orange` / `--bar` | `#db7810` / `#ffa34c` | — |
| Link, chữ nhấn | `--brown` (`--color-accent`) | `#a35200` | `#f3a046` |
| Nút chính | `--button-fill` | gradient `#b35a00 → #a35200` | như sáng |
| Focus | `--color-ring` | `#2563eb` | `#60a5fa` |

- Cam `--orange` **không** dùng cho chữ trên nền trắng (không đủ tương phản);
  chữ nhấn dùng `--brown`. Chữ trắng trên nút nâu đạt 4.8:1.
- Focus giữ xanh dương để luôn nổi trên nền kem/vàng.
- Trạng thái: xanh lá `#15803d` = sẵn sàng, hổ phách `#b45309` = đang xử lý,
  đỏ `#b91c1c` = lỗi. Nhãn trạng thái là viên thuốc viền theo màu chữ.

## Hình khối

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--outline` | `1.5px solid var(--ink)` | thẻ ngoài, nút phụ, ô nút tròn |
| `--radius-control` | 12px | ô nhập, select, mục menu |
| `--radius-card` | 22px | thẻ, hộp thoại |
| `--shell-radius` | 28px | khung trắng bao toàn trang |
| `999px` | — | nút, chip, nhãn trạng thái |

- **Khung:** từ 761px, trang nằm trong một khung trắng cách mép 12px
  (`--shell-gap`); thanh bên ngăn với nội dung bằng **nét đứt mực 2px**.
- **Thẻ ngoài:** viền mực + bóng mềm `--card-shadow`. Thẻ số liệu có một đốm tròn
  đào/kem/vàng ở góc phải trên.
- **Nút chính:** nâu, viên thuốc; rê chuột thì nhấc 1px với bóng cứng
  `0 3px 0 var(--ink)`, bấm thì lún xuống. Nút phụ: trắng viền mực.
- **Chip chưa chọn:** viền **đứt**; đã chọn: nền kem, viền liền.
- Phông chữ: Roboto 400/500/700 (tự host, có tiếng Việt); nhãn nhóm viết hoa,
  giãn chữ `0.08em`.

## Chuyển động

| Hiệu ứng | Thời lượng | Ở đâu |
| --- | --- | --- |
| Nhấn nút | 180ms lò xo | `.button-primary/-outline/-danger` |
| Gợn sóng khi bấm | 600ms | `utils/ripple.ts` |
| Icon menu nhún | 420ms | `.nav-item:hover svg` |
| Số đếm chạy lên | 600ms | `CountUp` (trang Tổng quan) |
| Minh hoạ màn trống hiện ra | 520ms | `EmptyArt` |
| Thông báo trồi lên | 360ms | `Toaster` |
| Pháo giấy | 1,4s | `Confetti` (trắc nghiệm ≥ 80%) |
| Chuyển sáng/tối | 420ms | `ThemeToggle` (View Transitions) |

Nguyên tắc:

1. Mỗi hiệu ứng phải có mục đích (phản hồi, liên tục không gian, đổi trạng
   thái, ghi nhận thành tích). Không có mục đích thì không làm.
2. Thao tác lặp lại nhiều (đổi tab, cuộn, chuyển trang qua menu) **không** có
   hiệu ứng. Thẻ đứng yên khi rê chuột; chỉ thứ bấm được mới chuyển động.
3. Chỉ animate `transform`, `opacity`, màu nền/viền. Văn bản đang đọc không
   bao giờ di chuyển để trang trí.
4. Tiến trình chỉ phản ánh sự kiện thật từ backend, không chạy giả theo giờ.
5. `prefers-reduced-motion` tắt mọi hiệu ứng; `CountUp` hiện ngay số thật,
   `Confetti` và gợn sóng không chạy.
6. Animation lặp phải dừng khi khuất màn hình (`usePlayWhenVisible`).

## Các mẫu đã có

- `ReplyProgress`: dải 4 bước khi đang trả lời (Tìm nguồn → Viết câu trả lời →
  Kiểm chứng trích dẫn → Lưu hội thoại).
- Chip trích dẫn ↔ thẻ nguồn: rê chuột hoặc focus một bên thì cả cặp sáng lên
  (`is-evidence-linked`), không tự cuộn.
- `EmptyState art="documents|chat|search|chart"`: minh hoạ nét mực cho màn trống
  cấp trang. Màn trống nhỏ (trong popover, bảng phụ) không dùng `art`.
- `CountUp`: số liệu tổng quan đếm lên một lần khi vào trang.
- `ShortcutsDialog`: nút bàn phím trên thanh trên (ẩn ở ≤ 760px), phím `?` mở
  bảng phím tắt, `/` đưa con trỏ vào ô hỏi đáp hoặc ô tìm kiếm.
- `Toaster` + `pushToast`: chỉ cho sự kiện **người dùng không vừa gây ra trên
  màn hình** (tài liệu xử lý xong ở nền). Kết quả của một thao tác vẫn hiện tại
  chỗ bằng `role="status"`. Vùng thông báo dùng `aria-live`, không `role`.
- `Confetti`: một lần khi làm hết bộ trắc nghiệm và đúng ≥ 80%.
- `SkeletonRows`, `DashboardSkeleton`: khung chờ cùng hình dạng nội dung thật.
- Khung đối chiếu trượt vào từ bên phải; đoạn Word được trích có vệt quét.
- Trang đăng nhập: dòng tiêu đề thứ hai nằm trên dải vàng nghiêng; minh hoạ tự
  diễn 10 giây.
- Thanh bên dùng icon động (`components/icons/AnimatedIcons.tsx`): mỗi icon có
  một chuyển động riêng khi rê chuột, và tự vẽ nét khi mục được chọn.
- Logo là cuốn vở vàng gáy lò xo mặt cười (`components/icons/BrandLogo.tsx`,
  `public/brand/notebook.svg`): viền mực, nhãn giấy trắng, bóng khối cứng. Icon theo chức năng (`components/icons/TopicIcons.tsx`)
  đứng yên, chỉ chạy khi rê chuột vào nút/liên kết chứa nó (hoặc phần tử có lớp `ti-host`);
  dùng `live` cho việc đang diễn ra (đang xử lý tài liệu, đang trả lời).

## Bố cục

- ≤ 1024px: thanh bên mặc định thu gọn thành dải icon.
- ≤ 760px: bỏ khung (toàn màn hình); 3 số liệu tổng quan xếp một hàng, đốm góc
  thu nhỏ; thẻ nguồn xếp dọc; trang chat vừa khít chiều cao màn hình.
- Nút bấm trên điện thoại tối thiểu 44 × 44px. Quy tắc cỡ nút chung giữ cùng độ
  ưu tiên với `product-theme.css` để rule riêng của component (ví dụ nút gửi)
  vẫn thắng.
- Ô nhập có icon: bọc trong `.collection-search` hoặc `.auth-input-wrap`.

## Kiểm tra trước khi gộp

- `make check` và `make test-e2e`.
- Chụp lại các trang đã đổi ở 1440 / 768 / 390px, cả nền sáng và tối.
- Mã màu mới phải là token ở bảng trên hoặc màu trạng thái.
