/** Print a self-contained local thesis with Chromium, without HTTP resources. */
import { readFile, realpath, mkdir, stat, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repository = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

async function inside(root, value, label, mustExist = true) {
  const candidate = path.resolve(root, value);
  let resolved;
  if (mustExist) {
    resolved = await realpath(candidate);
  } else {
    // A final symlink can point outside the project even when its parent stays
    // inside. lstat also catches dangling symlinks before the writer follows it.
    try {
      if ((await lstat(candidate)).isSymbolicLink()) {
        throw new Error(`${label} symlinks are not allowed`);
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    // Resolve the closest existing parent to catch an escaping symlink even
    // when the destination itself has not been created yet.
    let parent = path.dirname(candidate);
    const tail = [path.basename(candidate)];
    while (true) {
      try {
        resolved = path.join(await realpath(parent), ...tail);
        break;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        tail.unshift(path.basename(parent));
        const next = path.dirname(parent);
        if (next === parent) throw error;
        parent = next;
      }
    }
  }
  const relative = path.relative(root, resolved);
  if (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(`${label} must stay within the project`);
  }
  return resolved;
}

async function main() {
  const arguments_ = process.argv.slice(2);
  const options = {};
  for (let index = 0; index < arguments_.length; index += 2) {
    const key = arguments_[index];
    if (
      !["--project-root", "--html", "--output"].includes(key) ||
      !arguments_[index + 1]
    ) {
      throw new Error(
        "Usage: node render_graduation_pdf.mjs --project-root ROOT --html INPUT.html --output OUTPUT.pdf",
      );
    }
    options[key] = arguments_[index + 1];
  }
  if (!options["--html"] || !options["--output"])
    throw new Error("--html and --output are required");
  const root = await realpath(options["--project-root"] || repository);
  const html = await inside(root, options["--html"], "HTML input");
  const output = await inside(root, options["--output"], "PDF output", false);
  if (!html.endsWith(".html") || !output.endsWith(".pdf") || html === output) {
    throw new Error("Expected distinct .html input and .pdf output paths");
  }
  const content = await readFile(html, "utf8");
  if (
    /<(?:img|script|iframe|audio|video|source|object|embed)\b[^>]*\b(?:src|srcset|poster|data)\s*=\s*["']\s*(?:https?:|\/\/|file:)/i.test(
      content,
    ) ||
    /<link\b[^>]*\bhref\s*=\s*["']\s*(?:https?:|\/\/|file:)/i.test(content) ||
    /(?:url\(|@import\s*)\s*["']?\s*(?:https?:|\/\/|file:)/i.test(content)
  ) {
    throw new Error(
      "External resource rejected: PDF input must embed all images and styles",
    );
  }
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH) {
    try {
      if (
        (
          await stat(path.join(repository, "backend/data/playwright"))
        ).isDirectory()
      ) {
        process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(
          repository,
          "backend/data/playwright",
        );
      }
    } catch {
      /* Use Playwright's normal cache if no project browser exists. */
    }
  }
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new Error(
      "PDF requires frontend Playwright dependencies: run npm ci in frontend",
    );
  }
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: "block",
    });
    const blocked = [];
    const allowed = pathToFileURL(html).href;
    await context.route("**/*", async (route) => {
      const requested = route.request().url();
      if (requested === allowed || requested.startsWith("data:"))
        await route.continue();
      else {
        blocked.push(requested);
        await route.abort("blockedbyclient");
      }
    });
    const page = await context.newPage();
    await page.goto(allowed, { waitUntil: "load" });
    await page.emulateMedia({ media: "print" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.images).map((image) => image.decode()),
      );
    });
    if (blocked.length)
      throw new Error(
        "External resource rejected: PDF input must be self-contained",
      );
    const missingImages = await page.evaluate(
      () =>
        Array.from(document.images).filter(
          (image) => !image.complete || image.naturalWidth === 0,
        ).length,
    );
    if (missingImages)
      throw new Error(
        `PDF input contains ${missingImages} unreadable image(s)`,
      );
    await mkdir(path.dirname(output), { recursive: true });
    await page.pdf({
      path: output,
      format: "A4",
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="width:100%;font-family:Times New Roman,serif;font-size:10pt;text-align:center;"><span class="pageNumber"></span></div>',
      margin: { top: "25mm", bottom: "25mm", left: "30mm", right: "20mm" },
      tagged: true,
      outline: true,
    });
    process.stdout.write(`PDF: ${output}\n`);
  } finally {
    if (browser) await browser.close();
  }
}

main().catch((error) => {
  process.stderr.write(`Error: ${error.message}\n`);
  process.exitCode = 1;
});
