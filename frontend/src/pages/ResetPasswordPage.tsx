import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { authApi } from "../api/authApi";
import { RecoveryLayout } from "../components/auth/RecoveryLayout";
import { PadlockArt } from "../components/ui/DialogArt";
import { Button } from "../components/ui/Button";
import { ErrorNotice } from "../components/ui/Feedback";
import { tokenStore } from "../utils/tokenStore";

function tokenFromLocation(): string {
  const url = new URL(window.location.href);
  return (
    new URLSearchParams(url.hash.slice(1)).get("token") ??
    url.searchParams.get("token") ??
    ""
  );
}

export function ResetPasswordPage() {
  const [token, setToken] = useState(tokenFromLocation);
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("token");
    if (new URLSearchParams(url.hash.slice(1)).has("token")) url.hash = "";
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !token) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("new_password"));
    setError("");
    if (password !== data.get("confirmation")) {
      setError("Xác nhận mật khẩu chưa khớp.");
      return;
    }
    setPending(true);
    try {
      await authApi.resetPassword(token, password);
      tokenStore.clear();
      window.dispatchEvent(new Event("auth:expired"));
      form.reset();
      setToken("");
      setComplete(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không đặt lại được mật khẩu. Vui lòng thử lại.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <RecoveryLayout
      title="Đặt lại mật khẩu"
      description="Tạo mật khẩu mới để tiếp tục không gian học tập."
      art={<PadlockArt unlock />}
    >
      {complete ? (
        <p role="status" className="account-success">
          Đã đặt lại mật khẩu. Các phiên đăng nhập cũ đã kết thúc. Hãy đăng nhập
          bằng mật khẩu mới.
        </p>
      ) : !token ? (
        <>
          <ErrorNotice message="Liên kết đặt lại mật khẩu chưa hợp lệ." />
          <Link className="text-link" to="/forgot-password">
            Yêu cầu liên kết mới
          </Link>
        </>
      ) : (
        <form
          onSubmit={submit}
          className="account-form"
          aria-label="Đặt lại mật khẩu"
        >
          {error && <ErrorNotice message={error} />}
          <p id="reset-password-help" className="account-help">
            Tối thiểu 10 ký tự. Liên kết chỉ sử dụng được một lần.
          </p>
          <fieldset disabled={pending}>
            <label>
              Mật khẩu mới
              <input
                type="password"
                name="new_password"
                autoComplete="new-password"
                aria-describedby="reset-password-help"
                required
                minLength={10}
                maxLength={128}
              />
            </label>
            <label>
              Xác nhận mật khẩu mới
              <input
                type="password"
                name="confirmation"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
              />
            </label>
            <Button type="submit" disabled={pending}>
              {pending ? "Đang đặt lại…" : "Đặt lại mật khẩu"}
            </Button>
          </fieldset>
          <Link className="text-link" to="/forgot-password">
            Yêu cầu liên kết mới
          </Link>
        </form>
      )}
    </RecoveryLayout>
  );
}
