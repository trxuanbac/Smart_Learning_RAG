import * as Dialog from "@radix-ui/react-dialog";
import { Keyboard, X } from "lucide-react";
import { useEffect, useState } from "react";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["/"], label: "Đưa con trỏ vào ô hỏi đáp hoặc ô tìm kiếm" },
  { keys: ["Enter"], label: "Gửi câu hỏi" },
  { keys: ["Shift", "Enter"], label: "Xuống dòng trong câu hỏi" },
  { keys: ["Esc"], label: "Đóng khung nguồn hoặc hộp thoại" },
  {
    keys: [isMac ? "⌘" : "Ctrl", "F"],
    label: "Tìm trong tài liệu đang mở",
  },
  { keys: ["?"], label: "Mở bảng phím tắt này" },
];

function isTyping(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  if (!element) return false;
  return (
    element.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName)
  );
}

/** The field "/" moves to: the chat composer first, else the page search. */
function focusTarget() {
  return document.querySelector<HTMLElement>(
    [
      ".chat-workspace .composer textarea:not([disabled])",
      "main input[type='search']:not([disabled])",
      "main .collection-search input:not([disabled])",
    ].join(", "),
  );
}

/**
 * Keyboard shortcut sheet (WeatherGen's "Keyboard shortcuts" card): a
 * top-bar button and "?" open it; "/" jumps to the main field of the page.
 * Both keys are ignored while the user is typing or a modifier is held.
 */
export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      if (isTyping(event.target)) return;
      if (event.key === "?") {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === "/") {
        const field = focusTarget();
        if (!field) return;
        event.preventDefault();
        field.focus();
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="theme-toggle-button shortcuts-trigger"
          aria-label="Phím tắt bàn phím"
          title="Phím tắt (?)"
        >
          <Keyboard size={16} aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content shortcuts-dialog">
          <div className="shortcuts-dialog-header">
            <span className="shortcuts-sticker" aria-hidden="true">
              <Keyboard size={18} />
            </span>
            <Dialog.Title className="text-lg font-semibold">
              Phím tắt bàn phím
            </Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" className="icon-button" aria-label="Đóng">
                <X size={16} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="muted text-sm">
            Dùng được ở mọi trang khi bạn không gõ trong ô nhập.
          </Dialog.Description>
          <ul className="shortcuts-list">
            {SHORTCUTS.map((item) => (
              <li key={item.label}>
                <span>{item.label}</span>
                <span className="shortcuts-keys">
                  {item.keys.map((key, index) => (
                    <span key={key} className="shortcuts-combo">
                      {index > 0 && (
                        <span className="shortcuts-plus" aria-hidden="true">
                          +
                        </span>
                      )}
                      <kbd>{key}</kbd>
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
