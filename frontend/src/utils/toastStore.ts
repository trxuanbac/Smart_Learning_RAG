/**
 * A tiny toast queue: modules push messages, <Toaster> renders them.
 * Toasts are for events the user did not just cause on screen (a document
 * finished processing in the background), never a replacement for an inline
 * status next to the control that was used.
 */
export type ToastTone = "success" | "error" | "info";
export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  detail?: string;
}

const MAX_VISIBLE = 3;
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function pushToast(toast: Omit<Toast, "id">) {
  const id = nextId++;
  toasts = [...toasts, { ...toast, id }].slice(-MAX_VISIBLE);
  emit();
  return id;
}

export function dismissToast(id: number) {
  const next = toasts.filter((toast) => toast.id !== id);
  if (next.length === toasts.length) return;
  toasts = next;
  emit();
}

export function subscribeToasts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getToasts() {
  return toasts;
}

/** Test helper: start from an empty queue. */
export function resetToasts() {
  toasts = [];
  emit();
}
