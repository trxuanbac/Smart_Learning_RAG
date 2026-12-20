import type { Locator } from "@playwright/test";

/**
 * Pick an option of a PaperSelect the way locator.selectOption picks one of
 * a <select>: open it, then click the option whose value (or text) matches.
 */
export async function chooseOption(combobox: Locator, choice: string) {
  const list = await openList(combobox);
  const byValue = list.locator(
    `[role="option"][data-value="${choice.replace(/"/g, '\\"')}"]`,
  );
  if (await byValue.count()) await byValue.first().click();
  else await list.getByRole("option", { name: choice, exact: true }).click();
}

/** Open a PaperSelect (if closed) and return its list of options. */
export async function openList(combobox: Locator) {
  if ((await combobox.getAttribute("aria-expanded")) !== "true")
    await combobox.click();
  const list = combobox.page().getByRole("listbox");
  await list.waitFor();
  return list;
}
