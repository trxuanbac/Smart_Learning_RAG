import type { AccountCapabilities } from "../api/authApi";

export type SecurityItem = { label: string; done: boolean; hint: string };

/** What the server reports, turned into a short checklist. */
export function securityChecklist(
  capabilities: AccountCapabilities,
): SecurityItem[] {
  const items: SecurityItem[] = [
    {
      label: capabilities.has_password
        ? "Mật khẩu riêng đã đặt"
        : "Đăng nhập bằng Google",
      done: capabilities.has_password || capabilities.google_linked,
      hint: "Có cách đăng nhập của riêng bạn.",
    },
  ];
  if (capabilities.email_verified !== undefined)
    items.push({
      label: "Email đã xác minh",
      done: capabilities.email_verified,
      hint: capabilities.email_verified
        ? "Thư khôi phục đến đúng hộp thư của bạn."
        : "Xác minh để nhận thư khôi phục tài khoản.",
    });
  items.push({
    label: "Có cách lấy lại tài khoản",
    done:
      capabilities.google_linked ||
      (capabilities.has_password && capabilities.password_reset_enabled),
    hint:
      capabilities.google_linked ||
      (capabilities.has_password && capabilities.password_reset_enabled)
        ? "Quên mật khẩu vẫn vào lại được."
        : "Khôi phục qua email chưa bật; nhờ quản trị viên nếu quên mật khẩu.",
  });
  return items;
}
