import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextContent, TextItem } from "pdfjs-dist/types/src/display/api";
import {
  findDocumentMatches,
  MAX_SEARCH_CHARACTERS,
  MAX_SEARCH_RESULTS,
} from "./documentSearch";
export type PdfTextPage = {
  page: number;
  text: string;
  items: TextItem[];
  spans: { start: number; end: number }[];
};
export type PdfSearchIndex = {
  pages: PdfTextPage[];
  indexedPages: number;
  totalPages: number;
  pagesWithoutText: number[];
  failedPages: number[];
  limited: boolean;
};
export type PdfSearchHit = {
  id: string;
  page: number;
  start: number;
  end: number;
  itemIndexes: number[];
  snippet: string;
};
const cache = new WeakMap<
  PDFDocumentProxy,
  Map<number, Promise<PdfTextPage>>
>();
const MAX_INDEX_PAGES = 1000;
function abort(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Search cancelled", "AbortError");
}
function textSeparator(previous: TextItem, next: TextItem): string {
  if (previous.hasEOL) return "\n";
  if (/\s$/.test(previous.str) || /^\s/.test(next.str)) return "";
  if (!previous.transform || !next.transform) return " ";
  if (
    Math.abs(previous.transform[5] - next.transform[5]) >
    Math.max(previous.height, next.height) * 0.5
  )
    return "\n";
  return next.transform[4] - previous.transform[4] - previous.width >
    Math.max(previous.height, next.height) * 0.15
    ? " "
    : "";
}
function pageText(page: number, content: TextContent): PdfTextPage {
  const items = content.items.filter(
    (item): item is TextItem => "str" in item && typeof item.str === "string",
  );
  let text = "";
  const spans = items.map((item, index) => {
    if (index) text += textSeparator(items[index - 1], item);
    const start = text.length;
    text += item.str;
    return { start, end: text.length };
  });
  return { page, text, items, spans };
}
/** A page's PDF.js text is shared by repeated search queries in this document session. */
export function cachedPdfText(
  pdf: PDFDocumentProxy,
  page: number,
): Promise<PdfTextPage> {
  let pages = cache.get(pdf);
  if (!pages) {
    pages = new Map();
    cache.set(pdf, pages);
  }
  let request = pages.get(page);
  if (!request) {
    request = pdf
      .getPage(page)
      .then((value) => value.getTextContent())
      .then((content) => pageText(page, content));
    pages.set(page, request);
    void request.catch(() => {
      if (pages?.get(page) === request) pages.delete(page);
    });
  }
  return request;
}
/** Read at most two pages concurrently and report every gap instead of claiming completeness. */
export async function indexPdfText(
  pdf: PDFDocumentProxy,
  signal: AbortSignal,
  onProgress?: (completed: number, total: number) => void,
): Promise<PdfSearchIndex> {
  abort(signal);
  const index: PdfSearchIndex = {
    pages: [],
    indexedPages: 0,
    totalPages: pdf.numPages,
    pagesWithoutText: [],
    failedPages: [],
    limited: pdf.numPages > MAX_INDEX_PAGES,
  };
  let nextPage = 1,
    totalCharacters = 0;
  async function worker() {
    while (
      nextPage <= Math.min(pdf.numPages, MAX_INDEX_PAGES) &&
      totalCharacters <= MAX_SEARCH_CHARACTERS
    ) {
      abort(signal);
      const number = nextPage++;
      try {
        const page = await cachedPdfText(pdf, number);
        abort(signal);
        if (totalCharacters + page.text.length > MAX_SEARCH_CHARACTERS) {
          index.limited = true;
          return;
        }
        totalCharacters += page.text.length;
        index.pages.push(page);
        if (!page.text.trim()) index.pagesWithoutText.push(number);
      } catch (error) {
        abort(signal);
        if (error instanceof DOMException && error.name === "AbortError")
          throw error;
        index.failedPages.push(number);
      }
      index.indexedPages += 1;
      onProgress?.(index.indexedPages, pdf.numPages);
    }
  }
  await Promise.all([worker(), worker()]);
  abort(signal);
  index.pages.sort((a, b) => a.page - b.page);
  index.pagesWithoutText.sort((a, b) => a - b);
  index.failedPages.sort((a, b) => a - b);
  return index;
}
export function searchPdfIndex(
  index: PdfSearchIndex,
  query: string,
): PdfSearchHit[] {
  const results: PdfSearchHit[] = [];
  for (const page of index.pages) {
    const matches = findDocumentMatches(
      page.text,
      query,
      MAX_SEARCH_RESULTS - results.length,
    );
    for (const match of matches)
      results.push({
        id: `${page.page}:${match.start}:${match.end}`,
        page: page.page,
        ...match,
        itemIndexes: page.spans.flatMap((span, item) =>
          span.start < match.end && span.end > match.start ? [item] : [],
        ),
        snippet: page.text.slice(
          Math.max(0, match.start - 50),
          Math.min(page.text.length, match.end + 80),
        ),
      });
    if (results.length >= MAX_SEARCH_RESULTS) break;
  }
  return results;
}
