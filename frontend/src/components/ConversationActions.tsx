import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import { useId, useRef, useState, type FormEvent } from "react";
import { Download, MoreHorizontal, Pencil } from "lucide-react";
import type { Conversation } from "../types/domain";
import { conversationApi } from "../api/conversationApi";
import {
  buildConversationExport,
  type ConversationExportFormat,
} from "../utils/conversationExport";
import { saveBlob } from "../utils/format";
import { Button } from "./ui/Button";
import { ErrorNotice } from "./ui/Feedback";

export interface ConversationActionsProps {
  conversation: Conversation;
  onRenamed?: (conversation: Conversation) => void;
  onError?: (message: string) => void;
}

export function ConversationActions({
  conversation,
  onRenamed,
  onError,
}: ConversationActionsProps) {
  const errorId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(conversation.title);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  function failed(failure: unknown) {
    const message =
      failure instanceof Error
        ? failure.message
        : "Không thực hiện được thao tác. Hãy thử lại.";
    setError(message);
    onError?.(message);
  }
  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = title.trim();
    if (!clean || Array.from(clean).length > 200) {
      setError("Tên hội thoại cần từ 1 đến 200 ký tự.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const updated = await conversationApi.rename(conversation.id, clean);
      onRenamed?.(updated);
      setRenaming(false);
    } catch (failure) {
      failed(failure);
    } finally {
      setPending(false);
    }
  }
  async function exportFile(format: ConversationExportFormat) {
    setPending(true);
    setError("");
    try {
      const detail = await conversationApi.get(conversation.id);
      const output = buildConversationExport(detail, format);
      saveBlob(
        new Blob([output.content], { type: output.mimeType }),
        output.filename,
      );
      setOpen(false);
    } catch (failure) {
      failed(failure);
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog.Root
      open={renaming}
      onOpenChange={(value) => {
        if (!pending) {
          setRenaming(value);
          setError("");
        }
      }}
    >
      <Popover.Root
        open={open}
        onOpenChange={(value) => {
          if (!pending) {
            setOpen(value);
            setError("");
          }
        }}
      >
        <Popover.Trigger asChild>
          <button
            ref={trigger}
            type="button"
            className="icon-button"
            aria-label={`Thao tác hội thoại ${conversation.title}`}
          >
            <MoreHorizontal size={18} />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="end"
            sideOffset={6}
            className="z-50 w-64 max-w-[calc(100vw-2rem)] rounded-md border border-border bg-background p-2 shadow-lg"
            aria-label="Thao tác hội thoại"
          >
            <div className="flex flex-col gap-1">
              <Button
                variant="ghost"
                className="justify-start"
                disabled={pending}
                onClick={() => {
                  setTitle(conversation.title);
                  setError("");
                  setOpen(false);
                  setRenaming(true);
                }}
              >
                <Pencil size={15} />
                Đổi tên
              </Button>
              <Button
                variant="ghost"
                className="justify-start"
                disabled={pending}
                onClick={() => void exportFile("markdown")}
              >
                <Download size={15} />
                Xuất Markdown
              </Button>
              <Button
                variant="ghost"
                className="justify-start"
                disabled={pending}
                onClick={() => void exportFile("json")}
              >
                <Download size={15} />
                Xuất JSON
              </Button>
            </div>
            {pending && (
              <p className="muted text-xs p-2" role="status">
                Đang chuẩn bị tệp…
              </p>
            )}
            {error && <ErrorNotice message={error} />}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <Dialog.Title className="text-lg font-semibold">
            Đổi tên hội thoại
          </Dialog.Title>
          <Dialog.Description className="muted text-sm">
            Đặt tên giúp bạn tìm lại nội dung đã học. Tối đa 200 ký tự.
          </Dialog.Description>
          <form onSubmit={(event) => void rename(event)} className="space-y-4">
            <label>
              Tên hội thoại
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={pending}
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
              />
            </label>
            {error && (
              <div id={errorId}>
                <ErrorNotice message={error} />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button variant="outline" disabled={pending}>
                  Hủy
                </Button>
              </Dialog.Close>
              <Button type="submit" disabled={pending}>
                {pending ? "Đang lưu…" : "Lưu tên"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
