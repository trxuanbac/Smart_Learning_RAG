import { useEffect, useRef, useState } from "react";
import { authApi } from "../../api/authApi";
import { ApiError } from "../../api/http";
import { useAuth } from "../../contexts/AuthContext";
import { loadGoogleIdentity } from "../../lib/googleIdentity";
import type { User } from "../../types/domain";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";
import { GoogleLinkDialog } from "./GoogleLinkDialog";

interface PendingGoogleLink {
  credential: string;
  nonce: string;
}

export function GoogleSignIn({
  disabled,
  onAuthenticated,
  onBusyChange,
}: {
  disabled: boolean;
  onAuthenticated: (user: User) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { loginGoogle } = useAuth();
  const target = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<
    "loading" | "disabled" | "ready" | "error"
  >("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [link, setLink] = useState<PendingGoogleLink | null>(null);
  const working = useRef(false);
  const current = useRef({
    disabled,
    loginGoogle,
    onAuthenticated,
    onBusyChange,
  });
  current.current = { disabled, loginGoogle, onAuthenticated, onBusyChange };

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const element = target.current;
    setStatus("loading");
    setError("");
    element?.replaceChildren();
    async function initialize() {
      try {
        const config = await authApi.googleConfig(controller.signal);
        if (!active) return;
        if (!config.enabled || !config.client_id || !config.nonce) {
          setStatus("disabled");
          return;
        }
        const google = await loadGoogleIdentity();
        if (!active || !element) return;
        const nonce = config.nonce;
        google.initialize({
          client_id: config.client_id,
          nonce,
          auto_select: false,
          ux_mode: "popup",
          callback: (response) => {
            if (!active || current.current.disabled || working.current) return;
            if (!response.credential) {
              setError(
                "Google chưa trả thông tin đăng nhập. Vui lòng thử lại.",
              );
              return;
            }
            working.current = true;
            setBusy(true);
            setError("");
            current.current.onBusyChange(true);
            void current.current
              .loginGoogle(response.credential, nonce)
              .then((user) => {
                if (active) current.current.onAuthenticated(user);
              })
              .catch((failure: unknown) => {
                if (!active) return;
                if (
                  failure instanceof ApiError &&
                  failure.code === "GOOGLE_LINK_REQUIRED"
                )
                  setLink({ credential: response.credential, nonce });
                else
                  setError(
                    failure instanceof Error
                      ? failure.message
                      : "Không đăng nhập được với Google.",
                  );
              })
              .finally(() => {
                working.current = false;
                if (active) {
                  setBusy(false);
                  current.current.onBusyChange(false);
                }
              });
          },
        });
        google.renderButton(element, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          locale: "vi",
          // The empty host can measure 0 before Google renders into it; fall
          // back to the form column so the button never exceeds the card.
          width: Math.min(
            380,
            Math.max(
              200,
              element.clientWidth || element.parentElement?.clientWidth || 300,
            ),
          ),
        });
        setStatus("ready");
      } catch (failure) {
        if (active) {
          setStatus("error");
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được đăng nhập Google.",
          );
        }
      }
    }
    void initialize();
    return () => {
      active = false;
      controller.abort();
      element?.replaceChildren();
    };
  }, [retry]);

  const isLoopbackIp =
    typeof window !== "undefined" && window.location.hostname === "127.0.0.1";
  const localhostHref =
    typeof window !== "undefined"
      ? `http://localhost:${window.location.port || "5173"}${window.location.pathname}${window.location.search}`
      : "http://localhost:5173/login";

  return (
    <div className="google-sign-in" aria-busy={busy || status === "loading"}>
      {isLoopbackIp && status === "ready" && (
        <div className="account-note text-xs">
          Google OAuth không chấp nhận địa chỉ IP <code>127.0.0.1</code> (gây
          lỗi <code>origin_mismatch</code>).{" "}
          <a className="text-link" href={localhostHref}>
            Chuyển sang localhost:{window.location.port || "5173"}
          </a>
        </div>
      )}
      <div
        ref={target}
        hidden={status !== "ready" || isLoopbackIp}
        inert={disabled || busy || link !== null}
        className="google-button-host"
      />
      {status !== "ready" && (
        <Button variant="outline" className="w-full" disabled>
          {status === "loading"
            ? "Đang tải đăng nhập Google…"
            : "Tiếp tục với Google"}
        </Button>
      )}
      {status === "disabled" && (
        <p className="muted text-xs">Đăng nhập Google chưa được bật.</p>
      )}
      {busy && (
        <p role="status" className="muted text-sm">
          Đang xác minh tài khoản Google…
        </p>
      )}
      {error && (
        <ErrorNotice
          message={error}
          retry={() => {
            setLink(null);
            setRetry((value) => value + 1);
          }}
        />
      )}
      {link && (
        <GoogleLinkDialog
          onCancel={() => {
            setLink(null);
            setRetry((value) => value + 1);
          }}
          onConfirm={async (password) => {
            const user = await current.current.loginGoogle(
              link.credential,
              link.nonce,
              password,
            );
            setLink(null);
            current.current.onAuthenticated(user);
          }}
        />
      )}
    </div>
  );
}
