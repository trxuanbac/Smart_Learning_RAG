import { expect, it } from "vitest";
import { passwordStrength } from "./passwordStrength";

it("rates short, guessable and varied passwords honestly", () => {
  expect(passwordStrength("").score).toBe(0);
  expect(passwordStrength("abc").score).toBe(1);
  expect(passwordStrength("password12345").label).not.toBe("Mạnh");
  expect(passwordStrength("abcd1234XYZ!").tips.join(" ")).toMatch(/chuỗi liền/);
  expect(
    passwordStrength("an.nguyen2026!", "an.nguyen@example.com").score,
  ).toBeLessThan(4);
  const strong = passwordStrength("Gió-thổi7 qua đồi!");
  expect(strong.score).toBe(4);
  expect(strong.label).toBe("Mạnh");
  expect(strong.tips).toEqual([]);
});
