import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRef, type RefObject } from "react";
import { AccountPage } from "../../pages/AccountPage";

/** Focus-managed account settings matching the 2-column Help Center shell. */
export function AccountSettingsDialog({
  open,
  onOpenChange,
  returnFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const content = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="settings-overlay" />
        <Dialog.Content
          ref={content}
          className="settings-dialog"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            content.current
              ?.querySelector<HTMLButtonElement>(
                '[role="tab"][aria-selected="true"]',
              )
              ?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusRef.current?.focus({ preventScroll: true });
          }}
        >
          <Dialog.Title className="sr-only">Cài đặt</Dialog.Title>
          <Dialog.Description className="sr-only">
            Hồ sơ, bảo mật và giao diện của tài khoản.
          </Dialog.Description>
          <Dialog.Close asChild>
            <button
              type="button"
              className="icon-button settings-close-btn"
              aria-label="Đóng cài đặt"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </Dialog.Close>
          <AccountPage embedded />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
