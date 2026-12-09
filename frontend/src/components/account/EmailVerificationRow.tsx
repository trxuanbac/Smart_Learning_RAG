import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { authApi, type AccountCapabilities } from "../../api/authApi";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";

/** Show only server-reported verification; a send request is not delivery proof. */
export function EmailVerificationRow({
  capabilities,
  email,
}: {
  capabilities: AccountCapabilities;
  email: string;
}) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  if (capabilities.email_verified === undefined) return null;
  async function request() {
    if (pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      await authApi.requestVerification(email);
      setNotice(
        "Nếu tài khoản đủ điều kiện, bạn sẽ nhận được email xác minh. Hãy kiểm tra hộp thư và thư rác.",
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
    <div className="settings-row">
      <div className="settings-row-label">
        <BadgeCheck size={18} aria-hidden="true" />
        Xác minh email
      </div>
      <div className="settings-row-content">
        <div>
          <span
            className={
              capabilities.email_verified
                ? "settings-status settings-status-connected"
                : "settings-row-value"
            }
          >
            {capabilities.email_verified ? "Đã xác minh" : "Chưa xác minh"}
          </span>
          {!capabilities.email_verified &&
            !capabilities.email_verification_enabled && (
              <p className="account-help">
                Tính năng gửi email hiện chưa khả dụng.
              </p>
            )}
          {notice && (
            <p role="status" className="account-help">
              {notice}
            </p>
          )}
          {error && <ErrorNotice message={error} />}
        </div>
        {!capabilities.email_verified &&
          capabilities.email_verification_enabled && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => void request()}
            >
              {pending ? "Đang gửi yêu cầu…" : "Gửi email xác minh"}
            </Button>
          )}
      </div>
    </div>
  );
}
