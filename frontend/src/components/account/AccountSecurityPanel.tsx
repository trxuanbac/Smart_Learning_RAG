import { useEffect, useId, useState } from "react";
import { ExternalLink, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { authApi, type AccountCapabilities } from "../../api/authApi";
import { useAuth } from "../../contexts/AuthContext";
import { Button } from "../ui/Button";
import { ErrorNotice, Loading } from "../ui/Feedback";
import { PasswordChangeForm } from "./PasswordChangeForm";
import { EmailVerificationRow } from "./EmailVerificationRow";
import { SecurityOverview } from "./SecurityOverview";
import { SessionsRow } from "./SessionsRow";
import "../../styles/account-security.css";

/** Show only sign-in methods and security actions supported by the server. */
export function AccountSecurityPanel() {
  const auth = useAuth();
  const navigate = useNavigate();
  const titleId = useId();
  const [capabilities, setCapabilities] = useState<AccountCapabilities | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordPending, setPasswordPending] = useState(false);
  const accountId = auth.currentUser?.id;

  useEffect(() => {
    const controller = new AbortController();
    setCapabilities(null);
    setLoading(true);
    setError("");
    if (!accountId) {
      setLoading(false);
      return () => controller.abort();
    }
    void authApi
      .account(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setCapabilities(result);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được thông tin bảo mật.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [accountId, retry]);

  if (!accountId) return null;

  return (
    <section className="account-security" aria-labelledby={titleId}>
      <header className="settings-section-header">
        <h2 id={titleId}>Đăng nhập và bảo mật</h2>
        <p className="muted">Quản lý phương thức đăng nhập của bạn.</p>
      </header>
      {loading ? (
        <Loading label="Đang tải thông tin bảo mật…" />
      ) : error ? (
        <ErrorNotice
          message={error}
          retry={() => setRetry((value) => value + 1)}
        />
      ) : capabilities ? (
        <div>
          <SecurityOverview capabilities={capabilities} />
          <EmailVerificationRow
            capabilities={capabilities}
            email={auth.currentUser?.email ?? ""}
          />
          {capabilities.has_password && (
            <>
              <div className="settings-row">
                <div className="settings-row-label">
                  <KeyRound size={18} aria-hidden="true" />
                  Mật khẩu
                </div>
                <div className="settings-row-content">
                  <span className="settings-row-value">Đã thiết lập</span>
                  <Button
                    variant="outline"
                    disabled={passwordPending}
                    onClick={() => setPasswordOpen((value) => !value)}
                    aria-expanded={passwordOpen}
                  >
                    {passwordOpen ? "Hủy đổi mật khẩu" : "Đổi mật khẩu"}
                  </Button>
                </div>
              </div>
              {passwordOpen && (
                <PasswordChangeForm
                  onPendingChange={setPasswordPending}
                  onChanged={() => {
                    auth.logoutAfterPasswordChange();
                    navigate("/login", { replace: true });
                  }}
                />
              )}
            </>
          )}
          <div className="settings-row">
            <div className="settings-row-label">
              <ShieldCheck size={18} aria-hidden="true" />
              Google
            </div>
            <div className="settings-row-content">
              <span
                className={`settings-status${capabilities.google_linked ? " settings-status-connected" : ""}`}
              >
                {capabilities.google_linked ? "Đã liên kết" : "Chưa liên kết"}
              </span>
            </div>
          </div>
          {capabilities.google_linked && !capabilities.has_password && (
            <div className="settings-security-note">
              <p className="account-help">Bạn đang đăng nhập bằng Google.</p>
              <a
                className="text-link account-recovery-link"
                href="https://myaccount.google.com/security"
                target="_blank"
                rel="noopener noreferrer"
              >
                Quản lý tài khoản Google{" "}
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>
          )}
          {capabilities.has_password && (
            <div className="settings-row">
              <div className="settings-row-label">
                <Mail size={18} aria-hidden="true" />
                Khôi phục qua email
              </div>
              <div className="settings-row-content">
                {capabilities.password_reset_enabled ? (
                  <Link
                    className="text-link account-recovery-link"
                    to="/forgot-password"
                  >
                    Khôi phục mật khẩu
                  </Link>
                ) : (
                  <div>
                    <span className="settings-row-value">Chưa khả dụng</span>
                    <p className="account-help">
                      Liên hệ quản trị viên nếu bạn không thể đăng nhập.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
          <SessionsRow />
          {!capabilities.has_password && !capabilities.google_linked && (
            <p className="account-help">
              Chưa có phương thức đăng nhập khả dụng. Liên hệ quản trị viên để
              được hỗ trợ.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
