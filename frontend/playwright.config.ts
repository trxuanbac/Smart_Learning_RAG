import { port, origin } from "./e2e/origin";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  // CI: one retry for shared-runner timing (still reported as flaky), and
  // GitHub annotations so each failing test is visible on the run page.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["line"]] : "list",
  // Shared runners render the first PDF/DOCX of a worker slowly under load.
  expect: { timeout: process.env.CI ? 10_000 : 5_000 },
  use: {
    baseURL: origin,
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    // Bind IPv4 explicitly: on Linux "localhost" resolves to ::1 first, so the
    // dev script's --host localhost never answers on 127.0.0.1 (CI timeout).
    command: `npm run dev -- --port ${port} --strictPort --host 127.0.0.1`,
    url: origin,
    reuseExistingServer: false,
  },
});
