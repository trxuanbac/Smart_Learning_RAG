import { expect, test, vi } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { indexPdfText, searchPdfIndex } from "./pdfSearch";
function pdfFixture(texts: string[]) {
  const textsRead = texts.map((str) =>
    vi.fn(async () => ({
      items: str
        ? [
            {
              str,
              width: str.length * 6,
              height: 12,
              transform: [1, 0, 0, 1, 0, 20],
            },
          ]
        : [],
    })),
  );
  const pdf = {
    numPages: texts.length,
    getPage: vi.fn(async (page: number) => ({
      getTextContent: textsRead[page - 1],
    })),
  } as unknown as PDFDocumentProxy;
  return { pdf, textsRead };
}
test("PDF text search covers all pages, reports scan gaps, and reuses cached text across queries", async () => {
  const { pdf, textsRead } = pdfFixture([
    "Máy chủ",
    "",
    "MÁY CHỦ PostgreSQL",
    "PostgreSQL",
  ]);
  const index = await indexPdfText(pdf, new AbortController().signal);
  expect(index.indexedPages).toBe(4);
  expect(index.pagesWithoutText).toEqual([2]);
  expect(searchPdfIndex(index, "máy chủ").map((hit) => hit.page)).toEqual([
    1, 3,
  ]);
  expect(searchPdfIndex(index, "PostgreSQL").map((hit) => hit.page)).toEqual([
    3, 4,
  ]);
  await indexPdfText(pdf, new AbortController().signal);
  expect(textsRead.map((read) => read.mock.calls.length)).toEqual([1, 1, 1, 1]);
});
test("cancelled indexing stops scheduling pages and cannot report a complete result", async () => {
  const controller = new AbortController();
  const { pdf } = pdfFixture([
    "page one",
    "page two",
    "page three",
    "page four",
  ]);
  await expect(
    indexPdfText(pdf, controller.signal, () => controller.abort()),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(pdf.getPage).toHaveBeenCalledTimes(2);
});
