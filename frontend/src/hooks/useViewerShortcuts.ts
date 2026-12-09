import { useEffect, useRef, type RefObject } from "react";

/** Own Ctrl/Cmd+F only while focus is inside this reader's active dialog or panel. */
export function useViewerShortcuts(
  root: RefObject<HTMLElement | null>,
  open: boolean,
  onOpen: () => void,
  onClose: () => void,
) {
  const callbacks = useRef({ open, onOpen, onClose });
  callbacks.current = { open, onOpen, onClose };
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const element = root.current;
      if (!element || !element.getClientRects().length) return;
      const boundary =
        element.closest<HTMLElement>("[role=dialog],.pdf-evidence-panel") ??
        element;
      const target =
        event.target instanceof Node ? event.target : document.activeElement;
      if (!target || !boundary.contains(target)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        event.stopPropagation();
        callbacks.current.onOpen();
        boundary
          .querySelector<HTMLInputElement>(".document-search-panel input")
          ?.focus();
      } else if (event.key === "Escape" && callbacks.current.open) {
        event.preventDefault();
        event.stopImmediatePropagation();
        callbacks.current.onClose();
      }
    };
    // Run before dialog libraries' document capture listeners, so Escape dismisses the tool first.
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, [root]);
}
