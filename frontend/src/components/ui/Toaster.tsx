import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import {
  dismissToast,
  getToasts,
  subscribeToasts,
  type Toast,
} from "../../utils/toastStore";

const DISMISS_AFTER_MS = 6000;
const icons = { success: CheckCircle2, error: CircleAlert, info: Info };

function ToastItem({ toast }: { toast: Toast }) {
  useEffect(() => {
    const timer = window.setTimeout(
      () => dismissToast(toast.id),
      DISMISS_AFTER_MS,
    );
    return () => window.clearTimeout(timer);
  }, [toast.id]);
  const Icon = icons[toast.tone];
  return (
    <li className="toast" data-tone={toast.tone}>
      <Icon size={18} aria-hidden="true" className="toast-icon" />
      <div className="toast-body">
        <strong>{toast.title}</strong>
        {toast.detail && <span>{toast.detail}</span>}
      </div>
      <button
        type="button"
        className="icon-button toast-close"
        aria-label="Đóng thông báo"
        onClick={() => dismissToast(toast.id)}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * Bottom-right stack. A polite live region (no role=status, so pages keep a
 * single status role for their own inline messages) announces each toast once.
 */
export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts, getToasts);
  return (
    <ol className="toaster" aria-live="polite" aria-label="Thông báo">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </ol>
  );
}
