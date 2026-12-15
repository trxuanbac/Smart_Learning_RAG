import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CountUp } from "./CountUp";
import { Confetti } from "./Confetti";
import { EmptyState } from "./Feedback";
import { Toaster } from "./Toaster";
import { ShortcutsDialog } from "../ShortcutsDialog";
import { pushToast, resetToasts } from "../../utils/toastStore";
import { drawRipple } from "../../utils/ripple";

function setReducedMotion(reduce: boolean | undefined) {
  if (reduce === undefined) {
    // @ts-expect-error jsdom has no matchMedia: model the default environment.
    delete window.matchMedia;
    return;
  }
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => resetToasts());
afterEach(() => {
  setReducedMotion(undefined);
  vi.useRealTimers();
});

test("CountUp shows the real value at once without motion support", () => {
  render(<CountUp value={42} />);
  expect(screen.getByText("42")).toBeInTheDocument();
});

test("CountUp shows the real value at once under reduced motion", () => {
  setReducedMotion(true);
  render(<CountUp value={7} />);
  expect(screen.getByText("7")).toBeInTheDocument();
});

test("EmptyState draws an illustration only when asked", () => {
  const { container, rerender } = render(
    <EmptyState title="Trống" description="Chưa có gì" />,
  );
  expect(container.querySelector(".empty-art")).toBeNull();
  rerender(<EmptyState title="Trống" description="Chưa có gì" art="chat" />);
  const art = container.querySelector(".empty-art");
  expect(art).toHaveAttribute("data-kind", "chat");
  expect(art).toHaveAttribute("aria-hidden", "true");
  expect(container.querySelector(".empty-state")).toHaveClass("has-art");
});

test("Toaster announces pushed toasts politely and dismisses them", () => {
  vi.useFakeTimers();
  render(<Toaster />);
  const region = screen.getByRole("list", { name: "Thông báo" });
  expect(region).toHaveAttribute("aria-live", "polite");
  act(() => {
    pushToast({
      tone: "success",
      title: "Tài liệu đã sẵn sàng hỏi đáp",
      detail: "chuong-1.pdf",
    });
  });
  expect(screen.getByText("chuong-1.pdf")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Đóng thông báo" }));
  expect(screen.queryByText("chuong-1.pdf")).toBeNull();
  act(() => {
    pushToast({ tone: "error", title: "Xử lý tài liệu thất bại" });
  });
  act(() => {
    vi.advanceTimersByTime(6000);
  });
  expect(screen.queryByText("Xử lý tài liệu thất bại")).toBeNull();
});

test("Toaster keeps at most three toasts", () => {
  render(<Toaster />);
  act(() => {
    for (const title of ["A", "B", "C", "D"])
      pushToast({ tone: "info", title });
  });
  expect(screen.queryByText("A")).toBeNull();
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});

test("? opens the shortcut sheet and / focuses the main field", () => {
  render(
    <>
      <ShortcutsDialog />
      <main>
        <input type="search" aria-label="Tìm" />
      </main>
    </>,
  );
  fireEvent.keyDown(window, { key: "/" });
  expect(screen.getByRole("searchbox", { name: "Tìm" })).toHaveFocus();
  // Typing "?" inside a field must not open the sheet.
  fireEvent.keyDown(screen.getByRole("searchbox"), { key: "?" });
  expect(screen.queryByRole("dialog")).toBeNull();
  (document.activeElement as HTMLElement).blur();
  fireEvent.keyDown(window, { key: "?" });
  expect(
    screen.getByRole("dialog", { name: "Phím tắt bàn phím" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Gửi câu hỏi")).toBeInTheDocument();
});

test("Confetti bursts once when fired and never under reduced motion", () => {
  vi.useFakeTimers();
  setReducedMotion(false);
  const { container, rerender } = render(<Confetti fire={false} />);
  expect(container.querySelector(".confetti")).toBeNull();
  rerender(<Confetti fire />);
  expect(container.querySelectorAll(".confetti-piece").length).toBeGreaterThan(
    0,
  );
  act(() => {
    vi.advanceTimersByTime(1600);
  });
  expect(container.querySelector(".confetti")).toBeNull();

  setReducedMotion(true);
  rerender(<Confetti fire={false} />);
  rerender(<Confetti fire />);
  expect(container.querySelector(".confetti")).toBeNull();
});

test("ripple draws a decorative span in a primary button only", () => {
  setReducedMotion(false);
  render(
    <>
      <button className="button button-primary">Gửi</button>
      <button className="button button-primary" disabled>
        Khóa
      </button>
    </>,
  );
  const [active, disabled] = screen.getAllByRole("button");
  drawRipple({ button: 0, target: active, clientX: 5, clientY: 5 } as never);
  drawRipple({ button: 0, target: disabled, clientX: 5, clientY: 5 } as never);
  expect(active.querySelector(".ripple")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  expect(active).toHaveTextContent("Gửi");
  expect(disabled.querySelector(".ripple")).toBeNull();
});
