import DOMPurify from "dompurify";
import { preserveWordSectionBreaks } from "./preserveWordSectionBreaks";

const PREVIEW_POLICY =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; " +
  "img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; " +
  "object-src 'none'; base-uri 'none'; form-action 'none'";

/** Render a disposable copy locally; never replace the stored Word original. */
export async function renderWordPreview(original: Blob): Promise<string> {
  const { parseAsync, renderDocument, defaultOptions } =
    await import("docx-preview");
  const inert = document.implementation.createHTMLDocument("");
  const options: Partial<typeof defaultOptions> = {
    className: "word-document",
    inWrapper: true,
    breakPages: true,
    ignoreLastRenderedPageBreak: false,
    useBase64URL: true,
    renderAltChunks: false,
    renderChanges: false,
    renderComments: false,
    experimental: false,
    // Keep generated images/resources inert until the restricted frame owns them.
    h: (element) => inert.adoptNode(defaultOptions.h(element)),
  };
  const parsed = await parseAsync(await original.arrayBuffer(), options);
  preserveWordSectionBreaks(parsed);
  for (const node of await renderDocument(parsed, options)) {
    (node.nodeName === "STYLE" ? inert.head : inert.body).appendChild(node);
  }
  if (!inert.body.querySelector("section.word-document"))
    throw new Error("Tệp DOCX không có nội dung có thể hiển thị.");

  const safe = DOMPurify.sanitize(
    `<div>${inert.head.innerHTML}${inert.body.innerHTML}</div>`,
    {
      ADD_TAGS: ["style"],
      FORBID_TAGS: [
        "script",
        "iframe",
        "object",
        "embed",
        "form",
        "input",
        "button",
        "textarea",
        "select",
        "meta",
        "link",
        "base",
        "audio",
        "video",
      ],
      FORBID_ATTR: ["srcdoc", "srcset", "target", "download", "formaction"],
      SANITIZE_NAMED_PROPS: true,
    },
  );
  const content = inert.createElement("div");
  content.innerHTML = safe;
  for (const link of content.querySelectorAll("a")) {
    link.removeAttribute("href");
    link.removeAttribute("xlink:href");
    link.removeAttribute("tabindex");
  }
  for (const image of content.querySelectorAll("img, image")) {
    for (const attribute of ["src", "href", "xlink:href"]) {
      const value = image.getAttribute(attribute);
      if (value && !/^data:image\//i.test(value))
        image.removeAttribute(attribute);
    }
  }
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${PREVIEW_POLICY}">
<meta name="referrer" content="no-referrer"><title>Bản xem Word</title>
</head><body>${content.innerHTML}<style>
html { background:#f0f4f3; }
body { margin:0; }
.word-document-wrapper { background:#f0f4f3; padding:16px; width:max-content; min-width:100%; box-sizing:border-box; }
.word-document-wrapper > section.word-document { margin:0 auto 16px; box-shadow:none; outline:1px solid #dfe6e3; }
a { color:inherit; text-decoration:inherit; cursor:text; }
</style></body></html>`;
}
