import { afterEach, beforeEach, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  delete window.google;
  document.head
    .querySelectorAll('script[src="https://accounts.google.com/gsi/client"]')
    .forEach((script) => script.remove());
});
afterEach(() => {
  vi.useRealTimers();
});

test("concurrent callers share one official GIS script", async () => {
  const { loadGoogleIdentity } = await import("./googleIdentity");
  const first = loadGoogleIdentity();
  const second = loadGoogleIdentity();
  expect(first).toBe(second);
  const scripts = document.head.querySelectorAll<HTMLScriptElement>(
    'script[src="https://accounts.google.com/gsi/client"]',
  );
  expect(scripts.length).toBe(1);
  const id = {
    initialize: vi.fn(),
    renderButton: vi.fn(),
    disableAutoSelect: vi.fn(),
  };
  window.google = { accounts: { id } };
  scripts[0].dispatchEvent(new Event("load"));
  await expect(first).resolves.toBe(id);
});

test("script error permits a fresh retry", async () => {
  const { loadGoogleIdentity } = await import("./googleIdentity");
  const first = loadGoogleIdentity();
  const rejected = expect(first).rejects.toThrow("Không kết nối được Google");
  document.head.querySelector("script")!.dispatchEvent(new Event("error"));
  await rejected;
  expect(document.head.querySelector("script")).toBeNull();
  const retry = loadGoogleIdentity();
  const retryRejected = expect(retry).rejects.toThrow();
  expect(retry).not.toBe(first);
  document.head.querySelector("script")!.dispatchEvent(new Event("error"));
  await retryRejected;
});

test("a blocked script times out instead of leaving the form loading", async () => {
  vi.useFakeTimers();
  const { loadGoogleIdentity } = await import("./googleIdentity");
  const result = loadGoogleIdentity();
  const rejected = expect(result).rejects.toThrow("Kết nối Google quá lâu");
  await vi.advanceTimersByTimeAsync(10_000);
  await rejected;
  expect(document.head.querySelector("script")).toBeNull();
});
