/** Narrow adapter for the parsed section model in pinned docx-preview 0.4.1. */
interface SectionProperties {
  type?: string;
  pageSize?: { width?: string; height?: string; orientation?: string };
}

interface PreviewElement {
  type: string;
  break?: string;
  pageBreakBefore?: boolean;
  styleName?: string;
  sectionProps?: SectionProperties;
  children?: PreviewElement[];
}

interface ParsedWordDocument {
  documentPart: {
    body: { children: PreviewElement[]; props: SectionProperties };
  };
  stylesPart?: {
    styles: {
      id?: string;
      basedOn?: string;
      paragraphProps?: { pageBreakBefore?: boolean };
    }[];
  };
}

function isPageBreak(element: PreviewElement): boolean {
  return (
    element.type === "break" &&
    (element.break === "page" || element.break === "lastRenderedPageBreak")
  );
}

/** The renderer handles only the first break of a paragraph on its own. */
function splitParagraphBreaks(paragraph: PreviewElement): PreviewElement[] {
  if (
    paragraph.type !== "paragraph" ||
    !paragraph.children?.some(
      (run) => run.type === "run" && run.children?.some(isPageBreak),
    )
  )
    return [paragraph];
  const parts: PreviewElement[] = [];
  const newPart = (): PreviewElement => {
    const part = { ...paragraph, children: [] as PreviewElement[] };
    delete part.sectionProps;
    if (parts.length) {
      part.pageBreakBefore = false;
    }
    return part;
  };
  let current = newPart();
  for (const run of paragraph.children ?? []) {
    if (run.type !== "run" || !run.children) {
      current.children!.push(run);
      continue;
    }
    let children: PreviewElement[] = [];
    for (const element of run.children) {
      children.push(element);
      if (isPageBreak(element)) {
        current.children!.push({ ...run, children });
        parts.push(current);
        current = newPart();
        children = [];
      }
    }
    if (children.length) current.children!.push({ ...run, children });
  }
  if (current.children!.length || !parts.length) parts.push(current);
  // A section ends after all fragments of its final paragraph, not after the
  // first internal page break. Keep run/paragraph formatting on each fragment.
  if (paragraph.sectionProps)
    parts.at(-1)!.sectionProps = paragraph.sectionProps;
  return parts;
}

/**
 * Keep explicit section starts when saved page breaks are enabled. The renderer
 * otherwise merges next-page sections. Only its disposable parsed model changes;
 * no text, stored source bytes or RAG page/segment locators are changed.
 */
export function preserveWordSectionBreaks(document: ParsedWordDocument): void {
  const body = document.documentPart.body;
  const styles = document.stylesPart?.styles ?? [];
  const byId = new Map(styles.map((style) => [style.id, style]));
  // Materialize style page breaks on source paragraphs before splitting. A
  // continuation must retain its style/font without repeating that page break.
  for (const paragraph of body.children) {
    if (paragraph.type !== "paragraph") continue;
    let style = paragraph.styleName ? byId.get(paragraph.styleName) : undefined;
    const visited = new Set<string | undefined>();
    while (style && !visited.has(style.id)) {
      visited.add(style.id);
      const pageBreak = style.paragraphProps?.pageBreakBefore;
      if (pageBreak !== undefined) {
        paragraph.pageBreakBefore ||= pageBreak;
        break;
      }
      style = style.basedOn ? byId.get(style.basedOn) : undefined;
    }
  }
  for (const style of styles) {
    if (style.paragraphProps?.pageBreakBefore)
      style.paragraphProps.pageBreakBefore = false;
  }
  const children = body.children.flatMap(splitParagraphBreaks);
  body.children = children;
  const { props } = body;
  const boundaries = children.filter(
    (element) => element.type === "paragraph" && element.sectionProps,
  );
  for (let index = 0; index < boundaries.length; index++) {
    const paragraph = boundaries[index];
    // A section's properties describe how that section starts. The following
    // section's type therefore decides whether this boundary starts a new page.
    const previous = paragraph.sectionProps!;
    const next = boundaries[index + 1]?.sectionProps ?? props;
    const changesPaper =
      previous.pageSize &&
      next.pageSize &&
      (previous.pageSize.width !== next.pageSize.width ||
        previous.pageSize.height !== next.pageSize.height ||
        previous.pageSize.orientation !== next.pageSize.orientation);
    const startsPage = next.type !== "continuous" && next.type !== "nextColumn";
    const hasPageBreak = paragraph.children?.some((run) =>
      run.children?.some(isPageBreak),
    );
    if ((startsPage || changesPaper) && !hasPageBreak) {
      (paragraph.children ??= []).push({
        type: "run",
        children: [{ type: "break", break: "page" }],
      });
    }
  }
}
