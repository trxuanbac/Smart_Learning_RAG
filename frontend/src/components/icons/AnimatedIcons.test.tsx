import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import * as icons from "./AnimatedIcons";

const all = Object.entries(icons);

test("every animated icon is a decorative 24px-grid svg with its own name", () => {
  const names = new Set<string>();
  for (const [exportName, Icon] of all) {
    const { container, unmount } = render(
      <Icon size={20} aria-hidden="true" />,
    );
    const svg = container.querySelector("svg")!;
    expect(svg, exportName).toHaveClass("anim-icon");
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("width", "20");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    names.add(svg.getAttribute("data-icon")!);
    unmount();
  }
  expect(names.size).toBe(all.length);
});

test("strokes are normalised to length 1 so they can draw themselves in", () => {
  for (const [exportName, Icon] of all) {
    const { container, unmount } = render(<Icon />);
    const strokes = container.querySelectorAll(".ai-stroke");
    expect(strokes.length, exportName).toBeGreaterThan(0);
    for (const stroke of strokes)
      expect(stroke.getAttribute("pathLength"), exportName).toBe("1");
    unmount();
  }
});
