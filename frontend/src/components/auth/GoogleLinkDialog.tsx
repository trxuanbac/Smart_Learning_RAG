import * as Dialog from "@radix-ui/react-dialog";
import { useState, type FormEvent } from "react";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";

export function GoogleLinkDialog({
  onConfirm,
  onCancel,
}: {
  onConfirm: (password: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password"));
    setPending(true);
    setError("");
    try {
      await onConfirm(password);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không liên kết được tài khoản.",
      );
      form.reset();
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !pending) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content">
          <Dialog.Title className="text-lg font-semibold">
            Liên kết tài khoản Google
          </Dialog.Title>
          <Dialog.Description className="muted text-sm leading-relaxed">
            Email Google này đã có tài khoản. Nhập mật khẩu hiện có để xác nhận
            liên kết. Tài liệu và quyền truy cập của bạn sẽ được giữ nguyên.
          </Dialog.Description>
          <form onSubmit={(event) => void submit(event)} className="grid gap-4">
            {error && <ErrorNotice message={error} />}
            <label>
              Mật khẩu tài khoản hiện có
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
                disabled={pending}
              />
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={onCancel} disabled={pending}>
                Hủy
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Đang liên kết…" : "Xác nhận liên kết"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
