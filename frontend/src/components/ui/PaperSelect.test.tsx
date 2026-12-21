import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { PaperSelect } from "./PaperSelect";

const OPTIONS = [
  { value: "vi", label: "Tiếng Việt" },
  { value: "en", label: "Tiếng Anh" },
  { value: "fr", label: "Tiếng Pháp" },
];

function Harness() {
  const [value, setValue] = useState("vi");
  return (
    <label>
      <span>Ngôn ngữ</span>
      <PaperSelect
        label="Ngôn ngữ"
        value={value}
        options={OPTIONS}
        onValueChange={setValue}
      />
    </label>
  );
}

describe("PaperSelect", () => {
  it("opens a listbox and picks with the pointer", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole("combobox", { name: "Ngôn ngữ" });
    expect(box).toHaveTextContent("Tiếng Việt");
    await user.click(box);
    expect(box).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("option", { name: "Tiếng Việt" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.click(screen.getByRole("option", { name: "Tiếng Anh" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(box).toHaveTextContent("Tiếng Anh");
    expect(box).toHaveFocus();
  });

  it("works from the keyboard and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole("combobox", { name: "Ngôn ngữ" });
    box.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(box).toHaveTextContent("Tiếng Pháp");
    await user.keyboard("{Enter}{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(box).toHaveTextContent("Tiếng Pháp");
  });

  it("does not reopen when a wrapping label forwards the click", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("Ngôn ngữ"));
    await user.click(screen.getByRole("option", { name: "Tiếng Anh" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
