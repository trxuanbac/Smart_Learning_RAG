import { useEffect, useRef, useState } from "react";
import {
  clearReadingProgress,
  readReadingProgress,
  setReadingMemoryEnabled,
  writeReadingProgress,
  type ReaderIdentity,
  type ReadingPosition,
  type SavedReadingPosition,
} from "../utils/readingProgress";
const CHANGED = "smart-learning-rag:reader-memory-changed";

/** Remember only opted-in device-local locators; reopening always waits for explicit Resume. */
export function useReadingProgress(
  identity: ReaderIdentity | null,
  maximum: number,
  capture: () => ReadingPosition | null,
  apply: (position: ReadingPosition) => void,
  citationTarget: boolean,
) {
  const key = identity ? JSON.stringify(identity) : "";
  const [state, setState] = useState<{
    key: string;
    enabled: boolean;
    saved: SavedReadingPosition | null;
    error: string;
  }>({ key: "", enabled: false, saved: null, error: "" });
  const live = useRef({
    identity,
    key,
    capture,
    apply,
    citationTarget,
    maximum,
  });
  live.current = { identity, key, capture, apply, citationTarget, maximum };
  const interacted = useRef(false);
  const pending = useRef<{
    identity: ReaderIdentity;
    key: string;
    position: ReadingPosition;
  } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  function reload() {
    const current = live.current;
    if (!current.identity) {
      setState({ key: "", enabled: false, saved: null, error: "" });
      return;
    }
    const loaded = readReadingProgress(current.identity);
    const invalid =
      loaded.saved && loaded.saved.position.page > current.maximum;
    setState({
      key: current.key,
      enabled: loaded.enabled,
      saved: invalid ? null : loaded.saved,
      error: loaded.unavailable
        ? "Trình duyệt không cho phép lưu vị trí đọc trên thiết bị này."
        : invalid
          ? "Vị trí đã lưu không còn hợp lệ với tài liệu đang xem."
          : "",
    });
  }
  useEffect(() => {
    interacted.current = false;
    reload();
    const changed = () => reload();
    window.addEventListener("storage", changed);
    window.addEventListener(CHANGED, changed);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener(CHANGED, changed);
      window.clearTimeout(timer.current);
      if (pending.current?.key === key) {
        writeReadingProgress(
          pending.current.identity,
          pending.current.position,
        );
        pending.current = null;
      }
    };
    // The stable key contains all identity fields; callbacks are kept in live.current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, maximum]);
  function record(position: ReadingPosition | null) {
    const current = live.current;
    if (
      !interacted.current ||
      !position ||
      !current.identity ||
      !readReadingProgress(current.identity).enabled
    )
      return;
    window.clearTimeout(timer.current);
    pending.current = {
      identity: current.identity,
      key: current.key,
      position,
    };
    timer.current = window.setTimeout(() => {
      const entry = pending.current;
      pending.current = null;
      if (!entry || entry.key !== live.current.key) return;
      if (!writeReadingProgress(entry.identity, entry.position))
        setState((old) => ({
          ...old,
          error: "Không lưu được vị trí đọc trên thiết bị này.",
        }));
      else reload();
    }, 500);
  }
  function enable(enabled: boolean) {
    const current = live.current;
    if (!current.identity) return;
    if (!setReadingMemoryEnabled(current.identity.userId, enabled)) {
      setState((old) => ({
        ...old,
        error: "Trình duyệt không cho phép lưu vị trí đọc.",
      }));
      return;
    }
    if (!enabled) {
      window.clearTimeout(timer.current);
      pending.current = null;
    } else {
      interacted.current = true;
      record(current.capture());
    }
    reload();
    window.dispatchEvent(new Event(CHANGED));
  }
  function resume() {
    const current = live.current;
    if (!current.identity || current.citationTarget) return;
    const loaded = readReadingProgress(current.identity);
    if (
      loaded.enabled &&
      loaded.saved &&
      loaded.saved.position.page <= current.maximum
    ) {
      interacted.current = true;
      current.apply(loaded.saved.position);
    } else reload();
  }
  function forget() {
    const current = live.current;
    if (!current.identity) return;
    window.clearTimeout(timer.current);
    pending.current = null;
    if (!clearReadingProgress(current.identity))
      setState((old) => ({
        ...old,
        error: "Không xóa được vị trí trên thiết bị này.",
      }));
    else {
      reload();
      window.dispatchEvent(new Event(CHANGED));
    }
  }
  const view =
    state.key === key ? state : { enabled: false, saved: null, error: "" };
  return {
    ...view,
    available: !!identity,
    record,
    enable,
    resume,
    forget,
    citationTarget,
    identityKey: key,
    interact: () => {
      interacted.current = true;
    },
  };
}
