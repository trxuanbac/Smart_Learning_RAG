import { useId, useRef, useState, type FormEvent } from "react";
import { authApi } from "../../api/authApi";
import { tokenStore } from "../../utils/tokenStore";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";

interface PasswordChangeFormProps {
  onChanged: () => void;
  onPendingChange?: (pending: boolean) => void;
}

/** Change a local password, keeping fields available for a failed retry. */
export function PasswordChangeForm({
  onChanged,
  onPendingChange,
}: PasswordChangeFormProps) {
  const helpId = useId();
  const errorId = useId();
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("current_password") ?? "");
    const password = String(data.get("new_password") ?? "");
    const confirmation = String(data.get("confirmation") ?? "");
    setError("");
    if (!currentPassword || currentPassword.length > 128) {
      setError("Vui lòng nhập mật khẩu hiện tại, tối đa 128 ký tự.");
      return;
    }
    if (password.length < 10 || password.length > 128) {
      setError("Mật khẩu mới phải có từ 10 đến 128 ký tự.");
      return;
    }
    if (password !== confirmation) {
      setError("Xác nhận mật khẩu chưa khớp.");
      return;
    }
    submitting.current = true;
    setPending(true);
    onPendingChange?.(true);
    const initiatingToken = tokenStore.get();
    try {
      await authApi.changePassword(currentPassword, password);
      // Closing settings must still revoke this session; a later login owns its own session.
      if (!initiatingToken || tokenStore.get() !== initiatingToken) return;
      form.reset();
      onChanged();
    } catch (failure: unknown) {
      if (!initiatingToken || tokenStore.get() !== initiatingToken) return;
      setError(
        failure instanceof Error
          ? failure.message
          : "Không đổi được mật khẩu. Vui lòng thử lại.",
      );
      submitting.current = false;
      setPending(false);
      onPendingChange?.(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="account-form account-password-form"
      aria-label="Đổi mật khẩu"
    >
      <p id={helpId} className="account-help">
        Dùng từ 10 đến 128 ký tự. Sau khi đổi, bạn sẽ đăng xuất khỏi tất cả
        thiết bị.
      </p>
      {error && (
        <div id={errorId}>
          <ErrorNotice message={error} />
        </div>
      )}
      <fieldset disabled={pending}>
        <label>
          Mật khẩu hiện tại
          <input
            type="password"
            name="current_password"
            autoComplete="current-password"
            required
            maxLength={128}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
          />
        </label>
        <label>
          Mật khẩu mới
          <input
            type="password"
            name="new_password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${helpId} ${errorId}` : helpId}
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
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
          />
        </label>
        <div className="account-actions">
          <Button type="submit" disabled={pending}>
            {pending ? "Đang đổi mật khẩu…" : "Đổi mật khẩu"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
