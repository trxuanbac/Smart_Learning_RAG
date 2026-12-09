import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { WordDocumentViewer } from "./WordDocumentViewer";
vi.mock("../api/documentApi", () => ({
  documentApi: {
    preview: vi.fn(async () => {
      throw new Error("Native layout unavailable in this synthetic test");
    }),
    download: vi.fn(async () => new Blob(["synthetic-docx"])),
    content: vi.fn(),
  },
}));
vi.mock("../utils/renderWordPreview", () => ({
  renderWordPreview: vi.fn(
    async () =>
      "<!doctype html><body><section class='word-document'><p>Trí tuệ nhân tạo</p></section></body>",
  ),
}));
afterEach(() => vi.restoreAllMocks());

test("clearing an approximate Word query removes all old marks while preserving original DOM text", async () => {
  render(
    <WordDocumentViewer
      documentId="fixture-docx"
      documentName="Fixture.docx"
    />,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Xem bản văn bản gần đúng" }),
  );
  const frame = await screen.findByTitle<HTMLIFrameElement>(
    "Bản xem Word — Fixture.docx",
  );
  const doc = frame.contentDocument!;
  doc.body.innerHTML =
    "<section class='word-document'><p>Trí <strong>tuệ</strong> nhân tạo</p></section>";
  fireEvent.load(frame);
  await userEvent.click(
    screen.getByRole("button", { name: "Tìm trong tài liệu" }),
  );
  await userEvent.type(screen.getByRole("searchbox"), "trí tuệ");
  await waitFor(() =>
    expect(doc.querySelectorAll("mark").length).toBeGreaterThan(0),
  );
  await userEvent.clear(screen.getByRole("searchbox"));
  await waitFor(() => expect(doc.querySelectorAll("mark")).toHaveLength(0));
  expect(doc.querySelector("strong")?.textContent).toBe("tuệ");
  expect(doc.querySelector("p")?.textContent).toBe("Trí tuệ nhân tạo");
});
