import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { SecurityOverview } from "./SecurityOverview";
import { securityChecklist } from "../../utils/securityChecklist";

const base = {
  has_password: true,
  google_linked: false,
  password_reset_enabled: false,
  email_verified: false,
  email_verification_enabled: false,
};

test("the checklist follows only what the server reports", () => {
  expect(securityChecklist(base).map((item) => item.done)).toEqual([
    true,
    false,
    false,
  ]);
  expect(
    securityChecklist({
      ...base,
      email_verified: true,
      password_reset_enabled: true,
    }).every((item) => item.done),
  ).toBe(true);
  const { email_verified: _omitted, ...withoutVerification } = base;
  expect(securityChecklist(withoutVerification)).toHaveLength(2);
});

test("the verdict reads out the score", () => {
  render(<SecurityOverview capabilities={base} />);
  expect(screen.getByText("Cần bổ sung")).toBeInTheDocument();
  expect(screen.getByText("Đạt 1 trên 3 mục.")).toBeInTheDocument();
});
