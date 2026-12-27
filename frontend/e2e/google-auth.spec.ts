import { localhost } from "./origin";
/** GIS/API fixtures exercise browser UI only, never claim real Google authentication. */
import { expect, test } from "@playwright/test";

const user = {
  id: "google-ui-fixture",
  full_name: "Người dùng kiểm thử",
  email: "fixture@example.com",
  role: "STUDENT",
  is_active: true,
  created_at: "",
  updated_at: "",
};

for (const width of [1440, 390]) {
  test(`Google UI fixture navigates to student workspace at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      let callback: (value: { credential: string }) => void;
      window.google = {
        accounts: {
          id: {
            initialize: (options) => {
              callback = options.callback;
            },
            renderButton: (element) => {
              const button = document.createElement("button");
              button.type = "button";
              button.textContent = "Tiếp tục với Google";
              button.onclick = () =>
                callback({ credential: "fixture-google-id-token" });
              element.appendChild(button);
            },
            disableAutoSelect: () => {},
          },
        },
      };
    });
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/auth/google/config"))
        return route.fulfill({
          json: {
            enabled: true,
            client_id: "fixture.apps.googleusercontent.com",
            nonce: "fixture-browser-nonce",
          },
        });
      if (path.endsWith("/auth/google/login")) {
        expect(route.request().postDataJSON()).toEqual({
          credential: "fixture-google-id-token",
          nonce: "fixture-browser-nonce",
        });
        return route.fulfill({
          json: { access_token: "fixture-internal-jwt", token_type: "bearer" },
        });
      }
      if (path.endsWith("/auth/me")) return route.fulfill({ json: user });
      return route.fulfill({ headers: { "X-Total-Count": "0" }, json: [] });
    });
    // Google OAuth rejects IP origins, so the app hides the button on 127.0.0.1.
    await page.goto(`${localhost}/login`);
    await expect(
      page.getByRole("button", { name: "Tiếp tục với Google" }),
    ).toBeEnabled();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Tiếp tục với Google" }).click();
    await expect(page).toHaveURL(/\/student$/);
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem("smart-learning-rag.access-token"),
      ),
    ).toBe("fixture-internal-jwt");
  });

  test(`disabled Google leaves registration usable at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/v1/auth/google/config", (route) =>
      route.fulfill({ json: { enabled: false, client_id: null, nonce: null } }),
    );
    await page.goto("/register");
    await expect(
      page.getByRole("button", { name: "Tiếp tục với Google" }),
    ).toBeDisabled();
    await expect(page.getByLabel("Họ và tên")).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Tạo tài khoản" }),
    ).toBeEnabled();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/google-register-disabled-${width}.png`,
      fullPage: true,
    });
  });
}
