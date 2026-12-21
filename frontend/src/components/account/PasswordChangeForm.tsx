import {
  useId,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { Eye, EyeOff } from "lucide-react";
import { authApi } from "../../api/authApi";
import { useAuth } from "../../contexts/AuthContext";
import { passwordStrength } from "../../utils/passwordStrength";
import { tokenStore } from "../../utils/tokenStore";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";

interface PasswordChangeFormProps {
  onChanged: () => void;
  onPendingChange?: (pending: boolean) => void;
}

/** A password input with a show/hide toggle beside it. */
function PasswordField({
  label,
  children,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  children?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  // The toggle's name avoids the field's words so "Mật khẩu mới" still
  // finds exactly one control; hints sit outside the label for the same reason.
  return (
    <div className="pw-wrap">
      <label>
        {label}
        <span className="pw-field">
          <input {...input} type={shown ? "text" : "password"} />
          <button
            type="button"
            className="pw-toggle"
            aria-label={shown ? "Ẩn ký tự" : "Hiện ký tự"}
            aria-pressed={shown}
            onClick={() => setShown((value) => !value)}
          >
            {shown ? (
              <EyeOff size={16} aria-hidden="true" />
            ) : (
              <Eye size={16} aria-hidden="true" />
            )}
          </button>
        </span>
      </label>
      {children}
    </div>
  );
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
  const [fresh, setFresh] = useState("");
  const [again, setAgain] = useState("");
  const { currentUser } = useAuth();
  const strength = passwordStrength(fresh, currentUser?.email);
  const meterId = useId();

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
      setFresh("");
      setAgain("");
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
        <PasswordField
          label="Mật khẩu hiện tại"
          name="current_password"
          autoComplete="current-password"
          required
          maxLength={128}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        />
        <PasswordField
          label="Mật khẩu mới"
          name="new_password"
          autoComplete="new-password"
          required
          minLength={10}
          maxLength={128}
          value={fresh}
          onChange={(event) => setFresh(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={[helpId, fresh ? meterId : "", error ? errorId : ""]
            .filter(Boolean)
            .join(" ")}
        >
          {fresh && (
            <span className="pw-meter" data-score={strength.score} id={meterId}>
              <span className="pw-bars" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="pw-meter-text">
                Độ mạnh (ước lượng): <strong>{strength.label}</strong>
                {strength.tips.length > 0 && ` · ${strength.tips.join(" ")}`}
              </span>
            </span>
          )}
        </PasswordField>
        <PasswordField
          label="Xác nhận mật khẩu mới"
          name="confirmation"
          autoComplete="new-password"
          required
          minLength={10}
          maxLength={128}
          value={again}
          onChange={(event) => setAgain(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        >
          {again && (
            <span
              className="pw-match"
              data-ok={again === fresh || undefined}
              aria-live="polite"
            >
              {again === fresh
                ? "Hai mật khẩu khớp nhau."
                : "Chưa khớp với mật khẩu mới."}
            </span>
          )}
        </PasswordField>
        <div className="account-actions">
          <Button type="submit" disabled={pending}>
            {pending ? "Đang đổi mật khẩu…" : "Đổi mật khẩu"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
