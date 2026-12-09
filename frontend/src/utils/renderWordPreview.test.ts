import { expect, test } from "vitest";
import fixture from "../test/fixtures/word-preview-docx.json";
import pagination from "../test/fixtures/word-pagination-docx.json";
import { renderWordPreview } from "./renderWordPreview";

/** jsdom's Blob lacks arrayBuffer; preserve its FileReader-compatible image blobs. */
function originalDocx(base64 = fixture.base64) {
  const bytes = Uint8Array.from(atob(base64), (character) =>
    character.charCodeAt(0),
  );
  const blob = new Blob([new Uint8Array(bytes)], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  Object.defineProperty(blob, "arrayBuffer", {
    value: async () => Uint8Array.from(bytes).buffer,
  });
  return blob;
}

test("renders genuine DOCX Unicode, table and embedded image while leaving active and remote content inert", async () => {
  const original = originalDocx();
  const before = await original.arrayBuffer();
  const html = await renderWordPreview(original);
  expect(await original.arrayBuffer()).toEqual(before);
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(doc.body.textContent).toContain("Mạng máy tính — Computer networks");
  expect(doc.body.textContent).toContain(
    "Trí tuệ nhân tạo hỗ trợ học tập. A network connects devices.",
  );
  expect(doc.body.textContent).toContain(
    '<img src="https://word-preview-untrusted.example.test/literal" onerror="alert(1)">',
  );
  expect(doc.querySelector("table")?.textContent).toContain("NL-DB-01");
  expect(doc.querySelector("table")?.textContent).toContain("192.0.2.10");
  expect(doc.querySelector("img")?.getAttribute("src")).toMatch(
    /^data:image\/png;base64,/,
  );
  expect(
    doc.querySelector(
      "a[href], [onclick], [onerror], script, iframe, object, embed, form",
    ),
  ).toBeNull();
  const csp = doc
    .querySelector('meta[http-equiv="Content-Security-Policy"]')!
    .getAttribute("content");
  expect(csp).toContain("script-src 'none'");
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("img-src data:");
  expect(doc.querySelector("style")?.textContent).toContain("word-document");
});

test("honors a saved Word page break inside a run without duplicating or losing text", async () => {
  const original = originalDocx(pagination.savedBreaks);
  const before = await original.arrayBuffer();
  const doc = new DOMParser().parseFromString(
    await renderWordPreview(original),
    "text/html",
  );
  const sheets = [...doc.querySelectorAll("section.word-document")];
  expect(sheets).toHaveLength(2);
  expect(sheets[0].querySelector("article")?.textContent).toBe(
    "Trang đầu — First sheetTrước ngắt đã lưu",
  );
  expect(sheets[1].querySelector("article")?.textContent).toBe(
    "Sau ngắt đã lưuKết thúc nguyên vẹn — Intact ending",
  );
  for (const sheet of sheets) {
    expect(sheet.querySelector("header")?.textContent).toBe(
      "Tiêu đề đầu trang — Header",
    );
    expect(sheet.querySelector("footer")?.textContent).toBe(
      "Chân trang — Footer",
    );
    expect((sheet as HTMLElement).style.width).toBe("595.3pt");
    expect((sheet as HTMLElement).style.paddingLeft).toBe("70.85pt");
    expect((sheet as HTMLElement).style.paddingRight).toBe("56.7pt");
  }
  expect(await original.arrayBuffer()).toEqual(before);
});

test("a continuous section stays on the same sheet", async () => {
  const doc = new DOMParser().parseFromString(
    await renderWordPreview(originalDocx(pagination.continuousSections)),
    "text/html",
  );
  expect(doc.querySelectorAll("section.word-document")).toHaveLength(1);
  expect(doc.querySelectorAll("section.word-document > article")).toHaveLength(
    2,
  );
  expect(doc.querySelector("article")?.textContent).toContain(
    "Kết thúc section một",
  );
  expect(doc.querySelectorAll("article")[1].textContent).toContain(
    "Section hai — Second section",
  );
});

test("multiple saved breaks inside one run retain each text fragment once and in order", async () => {
  const doc = new DOMParser().parseFromString(
    await renderWordPreview(originalDocx(pagination.multipleSavedBreaks)),
    "text/html",
  );
  const articles = [...doc.querySelectorAll("section.word-document > article")];
  expect(articles.map((article) => article.textContent)).toEqual([
    "Trang đầu — First sheetTrước ngắt đã lưu",
    "Giữa hai ngắt đã lưu",
    "Sau ngắt thứ haiKết thúc nguyên vẹn — Intact ending",
  ]);
});

test("an internal saved break cannot swallow a later next-page section boundary", async () => {
  const doc = new DOMParser().parseFromString(
    await renderWordPreview(originalDocx(pagination.breakInsideSection)),
    "text/html",
  );
  const articles = [...doc.querySelectorAll("section.word-document > article")];
  expect(articles.map((article) => article.textContent)).toEqual([
    "Trang đầu — First sheetTrước ngắt trong section",
    "Sau ngắt trong section",
    "Section hai — Second sectionKết thúc nguyên vẹn — Intact ending",
  ]);
});

test("a styled page-break-before applies once rather than adding blank continuation sheets", async () => {
  const doc = new DOMParser().parseFromString(
    await renderWordPreview(originalDocx(pagination.styledSavedBreaks)),
    "text/html",
  );
  const articles = [...doc.querySelectorAll("section.word-document > article")];
  expect(articles.map((article) => article.textContent)).toEqual([
    "Trang đầu — First sheet",
    "Trước ngắt đã lưu",
    "Giữa hai ngắt đã lưu",
    "Sau ngắt thứ haiKết thúc nguyên vẹn — Intact ending",
  ]);
});

for (const scenario of [
  "nextPageSections",
  "defaultSections",
  "landscapeSections",
] as const) {
  test(`${scenario} retains its section boundary and each sheet's native geometry`, async () => {
    const doc = new DOMParser().parseFromString(
      await renderWordPreview(originalDocx(pagination[scenario])),
      "text/html",
    );
    const sheets = [
      ...doc.querySelectorAll<HTMLElement>("section.word-document"),
    ];
    expect(sheets).toHaveLength(2);
    expect(sheets[0].textContent).toContain("Trang đầu — First sheet");
    expect(sheets[0].textContent).not.toContain("Section hai — Second section");
    expect(sheets[1].textContent).toContain("Section hai — Second section");
    expect(sheets[1].textContent).toContain(
      "Kết thúc nguyên vẹn — Intact ending",
    );
    expect(sheets[0].style.width).toBe("595.3pt");
    expect(sheets[1].style.width).toBe(
      scenario === "landscapeSections" ? "841.9pt" : "595.3pt",
    );
  });
}
