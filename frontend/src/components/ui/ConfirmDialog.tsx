import * as Dialog from "@radix-ui/react-dialog";
import { useState, type ReactNode, type RefObject } from "react";
import { Button } from "./Button";
import { ErrorNotice } from "./Feedback";
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  confirmLabel = "Xác nhận",
  trigger,
  returnFocusRef,
  contentClassName,
  overlayClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => Promise<void>;
  confirmLabel?: string;
  trigger?: ReactNode;
  returnFocusRef?: RefObject<HTMLElement | null>;
  contentClassName?: string;
  overlayClassName?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    setPending(true);
    setError("");
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không thực hiện được thao tác.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!pending) {
          setError("");
          onOpenChange(value);
        }
      }}
    >
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay
          className={`dialog-overlay ${overlayClassName ?? ""}`}
        />
        <Dialog.Content
          className={`dialog-content ${contentClassName ?? ""}`}
          aria-modal="true"
          onCloseAutoFocus={(event) => {
            if (returnFocusRef?.current) {
              event.preventDefault();
              returnFocusRef.current.focus({ preventScroll: true });
            }
          }}
        >
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="muted text-sm leading-relaxed">
            {description}
          </Dialog.Description>
          {error && <ErrorNotice message={error} />}
          <div className="flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="outline" disabled={pending}>
                Hủy
              </Button>
            </Dialog.Close>
            <Button
              variant="danger"
              onClick={() => void confirm()}
              disabled={pending}
            >
              {pending ? "Đang xử lý…" : confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
