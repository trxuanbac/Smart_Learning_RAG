import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRef, type RefObject } from "react";
import { AccountPage } from "../../pages/AccountPage";

/** Focus-managed account settings without navigating away from ongoing work. */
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
          <header className="settings-dialog-header">
            <Dialog.Title>Cài đặt</Dialog.Title>
            <Dialog.Description className="sr-only">
              Hồ sơ, bảo mật và mức sử dụng tài khoản.
            </Dialog.Description>
            <Dialog.Close asChild>
              <button
                type="button"
                className="icon-button"
                aria-label="Đóng cài đặt"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>
          <AccountPage embedded />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
