import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import * as icons from "./TopicIcons";
import { BrandLogo } from "./BrandLogo";

const all = Object.entries(icons);

test("every topic icon is a decorative 24px-grid svg with its own name", () => {
  const names = new Set<string>();
  for (const [exportName, Icon] of all) {
    const { container, unmount } = render(<Icon size={20} />);
    const svg = container.querySelector("svg")!;
    expect(svg, exportName).toHaveClass("topic-icon");
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("width", "20");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).not.toHaveAttribute("data-live");
    names.add(svg.getAttribute("data-icon")!);
    unmount();
  }
  expect(names.size).toBe(all.length);
});

test("live keeps an icon moving without hover", () => {
  const { container } = render(<icons.HourglassIcon live />);
  expect(container.querySelector("svg")).toHaveAttribute("data-live");
});

test("the brand logo is decorative and can be made live", () => {
  const { container, rerender } = render(<BrandLogo size={34} />);
  const svg = container.querySelector("svg")!;
  expect(svg).toHaveClass("brand-logo");
  expect(svg).toHaveAttribute("aria-hidden", "true");
  expect(svg).toHaveAttribute("width", "34");
  expect(svg).not.toHaveAttribute("data-live");
  rerender(<BrandLogo size={30} live />);
  expect(container.querySelector("svg")).toHaveAttribute("data-live");
});
