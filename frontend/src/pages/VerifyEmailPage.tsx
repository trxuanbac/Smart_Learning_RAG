import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { authApi } from "../api/authApi";
import { RecoveryLayout } from "../components/auth/RecoveryLayout";
import { Button } from "../components/ui/Button";
import { ErrorNotice } from "../components/ui/Feedback";

/** Email secrets live only in component memory and the explicit confirmation POST. */
export function VerifyEmailPage() {
  const [token, setToken] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "",
  );
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const location = new URL(window.location.href);
    location.searchParams.delete("token");
    if (new URLSearchParams(location.hash.slice(1)).has("token"))
      location.hash = "";
    window.history.replaceState(
      window.history.state,
      "",
      location.pathname + location.search + location.hash,
    );
  }, []);
  async function confirm() {
    if (pending || !token) return;
    setPending(true);
    setError("");
    try {
      await authApi.verifyEmail(token);
      setToken("");
      setComplete(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không thể xác minh email. Hãy thử lại.",
      );
    } finally {
      setPending(false);
    }
  }
  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    setPending(true);
    setError("");
    setNotice("");
    try {
      await authApi.requestVerification(email);
      setNotice(
        "Nếu tài khoản đủ điều kiện, bạn sẽ nhận được email xác minh. Hãy kiểm tra cả thư rác.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không thể gửi yêu cầu xác minh.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <RecoveryLayout
      title="Xác minh email"
      description="Xác nhận địa chỉ email liên kết với tài khoản của bạn."
    >
      {complete ? (
        <p role="status" className="account-success">
          Email đã được xác minh. Bạn có thể tiếp tục đăng nhập.
        </p>
      ) : token.length >= 32 ? (
        <>
          <p className="muted text-sm">
            Bấm xác minh để hoàn tất. Liên kết chỉ được sử dụng một lần.
          </p>
          {error && <ErrorNotice message={error} />}
          <Button onClick={() => void confirm()} disabled={pending}>
            {pending ? "Đang xác minh…" : "Xác minh email"}
          </Button>
        </>
      ) : (
        <>
          <ErrorNotice message="Liên kết xác minh chưa hợp lệ. Bạn có thể yêu cầu email mới." />
          <form onSubmit={(event) => void resend(event)} className="grid gap-4">
            <label className="field-label">
              Email
              <input
                className="input"
                type="email"
                name="email"
                autoComplete="email"
                maxLength={320}
                required
                disabled={pending}
              />
            </label>
            {error && <ErrorNotice message={error} />}
            {notice && (
              <p role="status" className="account-success">
                {notice}
              </p>
            )}
            <Button type="submit" disabled={pending}>
              {pending ? "Đang gửi yêu cầu…" : "Gửi email xác minh"}
            </Button>
          </form>
        </>
      )}
      <Link className="text-link" to="/login">
        Quay lại đăng nhập
      </Link>
    </RecoveryLayout>
  );
}
