import { beforeEach, expect, test } from "vitest";
import {
  readReadingProgress,
  setReadingMemoryEnabled,
  writeReadingProgress,
  clearReadingProgress,
  type ReaderIdentity,
} from "./readingProgress";
const identity: ReaderIdentity = {
  userId: "user-a",
  documentId: "document-a",
  fileVersion: "version-a",
  kind: "PDF",
};
const position = { page: 3, fraction: 0.4, leftFraction: 0.1, zoom: 1.25 };
beforeEach(() => localStorage.clear());
test("reading positions are opt-in and isolated by authenticated user, document, file version and locator kind", () => {
  expect(writeReadingProgress(identity, position)).toBe(false);
  expect(localStorage.length).toBe(0);
  expect(setReadingMemoryEnabled(identity.userId, true)).toBe(true);
  expect(writeReadingProgress(identity, position)).toBe(true);
  expect(readReadingProgress(identity).saved?.position).toEqual(position);
  expect(
    readReadingProgress({ ...identity, userId: "user-b" }).saved,
  ).toBeNull();
  expect(
    readReadingProgress({ ...identity, documentId: "document-b" }).saved,
  ).toBeNull();
  expect(
    readReadingProgress({ ...identity, fileVersion: "version-b" }).saved,
  ).toBeNull();
  expect(
    readReadingProgress({ ...identity, kind: "SEGMENT" }).saved,
  ).toBeNull();
});
test("opting out clears only that user's reader data, preserving unrelated browser storage", () => {
  localStorage.setItem("unrelated", "keep");
  setReadingMemoryEnabled(identity.userId, true);
  writeReadingProgress(identity, position);
  setReadingMemoryEnabled("user-b", true);
  writeReadingProgress({ ...identity, userId: "user-b" }, position);
  setReadingMemoryEnabled(identity.userId, false);
  expect(readReadingProgress(identity)).toMatchObject({
    enabled: false,
    saved: null,
  });
  expect(
    readReadingProgress({ ...identity, userId: "user-b" }).saved,
  ).not.toBeNull();
  expect(localStorage.getItem("unrelated")).toBe("keep");
});
test("malformed or non-finite positions are never restored and clearing a document preserves its opt-in", () => {
  setReadingMemoryEnabled(identity.userId, true);
  expect(
    writeReadingProgress(identity, { ...position, fraction: Infinity }),
  ).toBe(false);
  expect(writeReadingProgress(identity, { ...position, page: -1 })).toBe(false);
  writeReadingProgress(identity, position);
  clearReadingProgress(identity);
  expect(readReadingProgress(identity)).toMatchObject({
    enabled: true,
    saved: null,
  });
});
