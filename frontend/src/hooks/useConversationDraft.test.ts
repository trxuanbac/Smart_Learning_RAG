import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useConversationDraft } from "./useConversationDraft";
import { conversationDrafts } from "../utils/conversationDrafts";
import { tokenStore } from "../utils/tokenStore";

test("an unmounted writer cannot recreate a cleared draft in the same session", () => {
  tokenStore.set("draft-session");
  const view = renderHook(() => useConversationDraft("u", "c"));
  const oldWriter = view.result.current.setValue;
  act(() => oldWriter("Bản nháp cũ"));
  view.unmount();
  conversationDrafts.clear();
  act(() => oldWriter("Phản hồi muộn"));
  expect(conversationDrafts.read("u", "c")).toBe("");
});

test("an old writer cannot restore private text after session replacement", () => {
  tokenStore.set("first-session");
  const view = renderHook(() => useConversationDraft("user-a", "c"));
  const oldWriter = view.result.current.setValue;
  act(() => oldWriter("Nội dung của A"));
  tokenStore.clear();
  tokenStore.set("second-session");
  conversationDrafts.write("user-b", "c", "Nội dung của B");
  act(() => oldWriter("Phản hồi muộn của A"));
  expect(conversationDrafts.read("user-a", "c")).toBe("");
  expect(conversationDrafts.read("user-b", "c")).toBe("Nội dung của B");
});

test("changing conversation scope restores only that conversation's draft", () => {
  tokenStore.set("draft-session");
  const view = renderHook(
    ({ conversationId }) => useConversationDraft("u", conversationId),
    { initialProps: { conversationId: "c1" } },
  );
  act(() => view.result.current.setValue("Hội thoại một"));
  view.rerender({ conversationId: "c2" });
  expect(view.result.current.value).toBe("");
  act(() => view.result.current.setValue("Hội thoại hai"));
  view.rerender({ conversationId: "c1" });
  expect(view.result.current.value).toBe("Hội thoại một");
});
