import { afterEach, expect, test, vi } from "vitest";
import { conversationDrafts } from "./conversationDrafts";
import { tokenStore } from "./tokenStore";

afterEach(() => vi.restoreAllMocks());

test("drafts are isolated by user and conversation and preserve Vietnamese", () => {
  conversationDrafts.write(
    "user-a",
    "c1",
    "  Trí tuệ nhân tạo\nDòng thứ hai.  ",
  );
  conversationDrafts.write("user-a", "c2", "Bản khác");
  expect(conversationDrafts.read("user-a", "c1")).toBe(
    "  Trí tuệ nhân tạo\nDòng thứ hai.  ",
  );
  expect(conversationDrafts.read("user-a", "c2")).toBe("Bản khác");
  expect(conversationDrafts.read("user-b", "c1")).toBe("");
  conversationDrafts.write("user-a", "c1", " \n ");
  expect(conversationDrafts.read("user-a", "c1")).toBe("");
});

test("malformed and expired drafts are discarded", () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
  conversationDrafts.write("u", "c", "Hết hạn sau một ngày");
  clock.mockReturnValue(1_800_000_000_000 + 25 * 60 * 60 * 1000);
  expect(conversationDrafts.read("u", "c")).toBe("");
  expect(sessionStorage.length).toBe(0);
  conversationDrafts.write("u", "c", "Bản mới");
  sessionStorage.setItem(sessionStorage.key(0)!, "{broken-json");
  expect(conversationDrafts.read("u", "c")).toBe("");
  expect(sessionStorage.length).toBe(0);
});

test("storage is bounded and clearing drafts preserves unrelated settings", () => {
  sessionStorage.setItem("unrelated-setting", "retained");
  let time = 1_800_000_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => time++);
  for (let index = 0; index < 25; index += 1)
    conversationDrafts.write("u", `c${index}`, "x".repeat(12_000));
  expect(sessionStorage.length).toBeLessThanOrEqual(21);
  expect(conversationDrafts.read("u", "c24")).toHaveLength(10_000);
  expect(conversationDrafts.read("u", "c0")).toBe("");
  conversationDrafts.clear();
  expect(sessionStorage.length).toBe(1);
  expect(sessionStorage.getItem("unrelated-setting")).toBe("retained");
});

test("unavailable browser storage never prevents typing or clearing", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("storage blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("storage full");
  });
  expect(() => conversationDrafts.write("u", "c", "Bản nháp")).not.toThrow();
  expect(conversationDrafts.read("u", "c")).toBe("");
  expect(() => conversationDrafts.clear()).not.toThrow();
});

test("ending or replacing a session clears drafts while reusing the same token retains them", () => {
  tokenStore.set("session-a");
  conversationDrafts.write("u", "c", "Câu hỏi riêng");
  tokenStore.set("session-a");
  expect(conversationDrafts.read("u", "c")).toBe("Câu hỏi riêng");
  tokenStore.set("session-b");
  expect(conversationDrafts.read("u", "c")).toBe("");
  conversationDrafts.write("u", "c", "Bản mới");
  tokenStore.clear();
  expect(conversationDrafts.read("u", "c")).toBe("");
});
