/** One HTTP boundary for the application; never put credentials in URLs. */
import { tokenStore } from "../utils/tokenStore";
import { apiErrorDetail } from "../utils/apiErrors";
import { chatErrorDetail } from "../utils/chatErrors";
export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "/api/v1"
).replace(/\/$/, "");
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
function errorMessage(status: number, payload: unknown, path: string): string {
  if (path.startsWith("/auth/verification/") && status === 503)
    return "Tính năng xác minh email chưa khả dụng. Hãy liên hệ quản trị viên hoặc dùng phương thức đăng nhập hiện có.";
  if (
    path === "/auth/login" &&
    status === 403 &&
    typeof payload === "object" &&
    payload !== null &&
    "detail" in payload &&
    payload.detail === "Email verification is required"
  )
    return "Email chưa được xác minh. Mở trang Xác minh email để yêu cầu liên kết mới.";
  if (path.startsWith("/auth/google/")) {
    if (status === 401)
      return "Thông tin Google hoặc mật khẩu chưa hợp lệ. Hãy thử lại; nếu phiên hết hạn, đóng và đăng nhập Google lại.";
    if (status === 503)
      return "Đăng nhập Google tạm thời chưa khả dụng. Vui lòng thử lại hoặc dùng email.";
  }
  if (status === 401)
    return "Phiên đăng nhập không hợp lệ hoặc thông tin đăng nhập chưa đúng.";
  if (status === 403) return "Bạn không có quyền thực hiện thao tác này.";
  if (
    status === 502 &&
    /^\/conversations\/[^/?#]+\/messages$/.test(path) &&
    typeof payload === "object" &&
    payload !== null &&
    "detail" in payload
  ) {
    const detail = chatErrorDetail(payload.detail);
    if (detail) return detail;
  }
  if (status >= 500)
    return "Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.";
  return apiErrorDetail(status, payload, path);
}
interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  responseType?: "json" | "blob" | "response";
}
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const isForm = options.body instanceof FormData;
  if (options.body !== undefined && !isForm)
    headers.set("Content-Type", "application/json");
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 180_000);
  const signal = options.signal
    ? AbortSignal.any([controller.signal, options.signal])
    : controller.signal;
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      body:
        options.body === undefined
          ? undefined
          : isForm
            ? (options.body as FormData)
            : JSON.stringify(options.body),
      signal,
    });
    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      if (response.status === 401 && token && tokenStore.get() === token) {
        tokenStore.clear();
        window.dispatchEvent(new Event("auth:expired"));
      }
      throw new ApiError(
        response.status,
        errorMessage(response.status, payload, path),
        path === "/auth/google/login" &&
          typeof payload === "object" &&
          payload !== null &&
          "detail" in payload &&
          payload.detail === "Google account needs password confirmation"
          ? "GOOGLE_LINK_REQUIRED"
          : undefined,
      );
    }
    if (options.responseType === "response") return response as T;
    if (response.status === 204) return undefined as T;
    return options.responseType === "blob"
      ? ((await response.blob()) as T)
      : ((await response.json()) as T);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (options.signal?.aborted && signal.reason === options.signal.reason)
      throw error;
    if (error instanceof DOMException && error.name === "AbortError")
      throw new ApiError(
        0,
        "Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.",
      );
    throw new ApiError(
      0,
      "Không kết nối được máy chủ. Kiểm tra kết nối và thử lại.",
    );
  } finally {
    window.clearTimeout(timer);
  }
}
export function queryString(
  params: Record<string, string | number | undefined>,
): string {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") query.set(key, String(value));
  });
  return query.size ? `?${query}` : "";
}
/** Catalog lists use server pagination until all authorized rows are loaded. */
export async function collection<T>(
  path: string,
  params: Record<string, string | undefined> = {},
): Promise<T[]> {
  const results: T[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await apiRequest<T[]>(
      `${path}${queryString({ ...params, offset, limit: 100 })}`,
    );
    results.push(...page);
    if (page.length < 100) return results;
  }
}
