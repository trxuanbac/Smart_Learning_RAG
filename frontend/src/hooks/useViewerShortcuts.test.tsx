import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { useViewerShortcuts } from "./useViewerShortcuts";

afterEach(() => vi.restoreAllMocks());

test("Escape closes the active reader tool before an enclosing dialog's document capture handler", () => {
  const dismiss = vi.fn();
  const closeTool = vi.fn();
  const enclosingDialog = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented) dismiss();
  };
  document.addEventListener("keydown", enclosingDialog, true);
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    {} as DOMRect,
  ] as unknown as DOMRectList);
  function Reader() {
    const root = useRef<HTMLDivElement>(null);
    useViewerShortcuts(root, true, vi.fn(), closeTool);
    return (
      <div role="dialog">
        <div ref={root}>
          <button>Search result</button>
        </div>
      </div>
    );
  }
  try {
    render(<Reader />);
    fireEvent.keyDown(screen.getByRole("button"), { key: "Escape" });
    expect(closeTool).toHaveBeenCalledOnce();
    expect(dismiss).not.toHaveBeenCalled();
  } finally {
    document.removeEventListener("keydown", enclosingDialog, true);
  }
});
