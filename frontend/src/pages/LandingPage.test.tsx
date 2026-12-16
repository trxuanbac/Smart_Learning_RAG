import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, test } from "vitest";
import { LandingPage } from "./LandingPage";

function renderLanding() {
  return render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
}

test("the landing page leads visitors to sign in or register", () => {
  renderLanding();
  expect(
    screen.getByRole("heading", { level: 1, name: /Hỏi giáo trình/ }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Bắt đầu học/ })).toHaveAttribute(
    "href",
    "/login",
  );
  expect(
    screen.getByRole("link", { name: /Tạo tài khoản sinh viên/ }),
  ).toHaveAttribute("href", "/register");
  const header = screen.getByRole("banner");
  expect(
    within(header).getByRole("link", { name: "Đăng nhập" }),
  ).toHaveAttribute("href", "/login");
  expect(
    within(header).getByRole("navigation", { name: "Các phần của trang" }),
  ).toBeInTheDocument();
});

test("section links point at sections that exist", () => {
  const { container } = renderLanding();
  for (const link of screen
    .getByRole("navigation", { name: "Các phần của trang" })
    .querySelectorAll("a")) {
    const id = link.getAttribute("href")!.slice(1);
    expect(container.querySelector(`#${id}`)).not.toBeNull();
  }
});

test("illustrations and the duplicated marquee copy stay out of the a11y tree", () => {
  const { container } = renderLanding();
  for (const art of container.querySelectorAll(".mascot, .sticker"))
    expect(art).toHaveAttribute("aria-hidden", "true");
  const chips = container.querySelectorAll(".landing-marquee .landing-chip");
  const hidden = [...chips].filter(
    (chip) => chip.getAttribute("aria-hidden") === "true",
  );
  expect(hidden.length).toBe(chips.length / 2);
});
