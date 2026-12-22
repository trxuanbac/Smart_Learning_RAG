import { useEffect, useState, type FormEvent } from "react";
import { authApi } from "../api/authApi";
import { ApiError } from "../api/http";
import { RecoveryLayout } from "../components/auth/RecoveryLayout";
import { PadlockArt } from "../components/ui/DialogArt";
import { Button } from "../components/ui/Button";
import { ErrorNotice, Loading } from "../components/ui/Feedback";

export function ForgotPasswordPage() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [configError, setConfigError] = useState("");
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setEnabled(null);
    setConfigError("");
    void authApi
      .recoveryConfig(controller.signal)
      .then((config) => {
        if (!controller.signal.aborted) setEnabled(config.enabled);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted)
          setConfigError(
            failure instanceof Error
              ? failure.message
              : "Không kiểm tra được khôi phục mật khẩu.",
          );
      });
    return () => controller.abort();
  }, [retry]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !enabled) return;
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    setPending(true);
    setError("");
    setSent(false);
    try {
      await authApi.forgotPassword(email);
      setSent(true);
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status === 503
          ? "Khôi phục qua email hiện chưa khả dụng. Vui lòng thử lại sau."
          : failure instanceof Error
            ? failure.message
            : "Không gửi được yêu cầu. Vui lòng thử lại.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <RecoveryLayout
      title="Quên mật khẩu"
      description="Nhận liên kết đặt lại mật khẩu qua email đã đăng ký."
      art={<PadlockArt />}
    >
      {configError ? (
        <ErrorNotice
          message={configError}
          retry={() => setRetry((value) => value + 1)}
        />
      ) : enabled === null ? (
        <Loading label="Đang kiểm tra khôi phục mật khẩu…" />
      ) : (
        !enabled && (
          <p className="account-note">Khôi phục qua email chưa được bật.</p>
        )
      )}
      <form
        onSubmit={submit}
        className="account-form"
        aria-label="Khôi phục mật khẩu"
      >
        {error && <ErrorNotice message={error} />}
        {sent && (
          <p role="status" className="account-success">
            Nếu email có tài khoản hỗ trợ khôi phục, bạn sẽ nhận được hướng dẫn.
            Hãy kiểm tra cả thư rác và chờ một lát trước khi gửi lại.
          </p>
        )}
        <fieldset disabled={!enabled || pending}>
          <label>
            Email
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={320}
            />
          </label>
          <Button type="submit" disabled={!enabled || pending}>
            {pending
              ? "Đang gửi…"
              : sent
                ? "Gửi lại hướng dẫn"
                : "Gửi hướng dẫn"}
          </Button>
        </fieldset>
        <p className="account-help">
          Nếu bạn đăng nhập bằng Google, hãy tiếp tục với Google trên trang đăng
          nhập.
        </p>
      </form>
    </RecoveryLayout>
  );
}
