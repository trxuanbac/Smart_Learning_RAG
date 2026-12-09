import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import {
  setReadingMemoryEnabled,
  writeReadingProgress,
  type ReaderIdentity,
} from "../utils/readingProgress";
import { useReadingProgress } from "./useReadingProgress";
const identity: ReaderIdentity = {
  userId: "reader",
  documentId: "file",
  fileVersion: "version",
  kind: "PDF",
};
const position = { page: 4, fraction: 0.2, leftFraction: 0, zoom: 1.5 };
beforeEach(() => localStorage.clear());
test("restoring a saved reading location is explicit and cannot replace a citation target or default zoom", () => {
  setReadingMemoryEnabled("reader", true);
  writeReadingProgress(identity, position);
  const restore = vi.fn();
  const { result, rerender } = renderHook(
    ({ citation }) =>
      useReadingProgress(identity, 10, () => null, restore, citation),
    { initialProps: { citation: true } },
  );
  expect(restore).not.toHaveBeenCalled();
  act(() => result.current.resume());
  expect(restore).not.toHaveBeenCalled();
  rerender({ citation: false });
  act(() => result.current.resume());
  expect(restore).toHaveBeenCalledExactlyOnceWith(position);
});
test("out-of-range stored locators never navigate a shorter document", () => {
  setReadingMemoryEnabled("reader", true);
  writeReadingProgress(identity, position);
  const restore = vi.fn();
  const { result } = renderHook(() =>
    useReadingProgress(identity, 2, () => null, restore, false),
  );
  act(() => result.current.resume());
  expect(restore).not.toHaveBeenCalled();
  expect(result.current.error).toMatch(/không còn hợp lệ/);
});

test("initial layout events cannot overwrite a remembered position before deliberate reader activity", () => {
  vi.useFakeTimers();
  try {
    setReadingMemoryEnabled("reader", true);
    writeReadingProgress(identity, position);
    const { result, unmount } = renderHook(() =>
      useReadingProgress(identity, 10, () => null, vi.fn(), false),
    );
    act(() => {
      result.current.record({ ...position, page: 1, zoom: 1 });
      vi.advanceTimersByTime(600);
    });
    expect(result.current.saved?.position.page).toBe(4);
    act(() => {
      result.current.interact();
      result.current.record({ ...position, page: 2 });
      vi.advanceTimersByTime(600);
    });
    expect(result.current.saved?.position.page).toBe(2);
    unmount();
  } finally {
    vi.useRealTimers();
  }
});
