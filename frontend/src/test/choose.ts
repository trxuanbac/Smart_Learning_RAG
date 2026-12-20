import { fireEvent, screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

type Clicker = Pick<UserEvent, "click">;

/**
 * Pick an option of a PaperSelect the way selectOptions picks one of a
 * <select>: open it, then click the option whose value (or text) matches.
 */
export async function chooseOption(
  user: Clicker,
  combobox: HTMLElement,
  choice: string | number,
) {
  if (combobox.getAttribute("aria-expanded") !== "true")
    await user.click(combobox);
  const list = await screen.findByRole("listbox");
  const wanted = String(choice);
  const option =
    list.querySelector<HTMLElement>(
      `[role="option"][data-value="${CSS.escape(wanted)}"]`,
    ) ?? within(list).getByRole("option", { name: wanted });
  await user.click(option);
}

/** Open a PaperSelect (if closed) and return its list of options. */
export async function openOptions(user: Clicker, combobox: HTMLElement) {
  if (combobox.getAttribute("aria-expanded") !== "true")
    await user.click(combobox);
  return screen.findByRole("listbox");
}

/**
 * Synchronous stand-in for fireEvent.change(control, { target: { value } }):
 * a PaperSelect is opened and the matching option clicked; any other
 * control receives the change event as before.
 */
export function changeValue(control: HTMLElement, value: string | number) {
  if (
    control.getAttribute("role") !== "combobox" ||
    control.tagName !== "BUTTON"
  ) {
    fireEvent.change(control, { target: { value } });
    return;
  }
  if (control.getAttribute("aria-expanded") !== "true")
    fireEvent.click(control);
  const list = screen.getByRole("listbox");
  const option =
    list.querySelector<HTMLElement>(
      `[role="option"][data-value="${CSS.escape(String(value))}"]`,
    ) ?? within(list).getByRole("option", { name: String(value) });
  fireEvent.click(option);
}
