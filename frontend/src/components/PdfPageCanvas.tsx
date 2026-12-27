import { pdfPageGeometry } from "../utils/pdfPageGeometry";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { cachedPdfText, type PdfSearchHit } from "../utils/pdfSearch";
import {
  matchEvidenceText,
  type EvidenceTextMatch,
} from "../utils/pdfEvidence";

export type PdfDimensions = { width: number; height: number };
export type PdfFitMode = "actual" | "width" | "page";
export type PdfPageState = {
  rendering: boolean;
  failed: boolean;
  match: EvidenceTextMatch["status"];
};
type Highlight = { left: number; top: number; width: number; height: number };
/** One disposable raster. The PDF document stays shared across navigation and zoom. */
export function PdfPageCanvas({
  pdf,
  pageNumber,
  initialPage,
  excerpt,
  available,
  fit,
  zoom,
  onDimensions,
  onState,
  searchHits,
  currentSearchHitId,
  searchNavigationVersion,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  initialPage: number;
  excerpt: string;
  available: PdfDimensions;
  fit: PdfFitMode;
  zoom: number;
  onDimensions: (page: number, dimensions: PdfDimensions) => void;
  onState: (page: number, state: PdfPageState) => void;
  searchHits?: PdfSearchHit[];
  currentSearchHitId?: string;
  searchNavigationVersion?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const firstHighlightRef = useRef<HTMLSpanElement>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  useLayoutEffect(() => {
    if (
      pageNumber === initialPage &&
      highlights.length > 0 &&
      (fit !== "page" || zoom > 1)
    ) {
      firstHighlightRef.current?.scrollIntoView?.({
        block: "center",
        inline: "nearest",
      });
    }
  }, [highlights, pageNumber, initialPage, fit, zoom]);
  const { width: viewportWidth, height: viewportHeight } = available;
  useEffect(() => {
    let active = true;
    let renderTask:
      | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
      | undefined;
    const canvas = canvasRef.current;
    setHighlights([]);
    onState(pageNumber, {
      rendering: true,
      failed: false,
      match: "unavailable",
    });
    void pdf
      .getPage(pageNumber)
      .then(async (page) => {
        if (!active || !canvas) return;
        const native = page.getViewport({ scale: 1 });
        onDimensions(pageNumber, {
          width: native.width,
          height: native.height,
        });
        const geometry = pdfPageGeometry(
          native,
          { width: viewportWidth, height: viewportHeight },
          fit,
          zoom,
        );
        const viewport = page.getViewport({ scale: geometry.scale });
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");
        canvas.width = Math.max(1, Math.floor(viewport.width * geometry.ratio));
        canvas.height = Math.max(
          1,
          Math.floor(viewport.height * geometry.ratio),
        );
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        renderTask = page.render({
          canvas,
          canvasContext: context,
          viewport,
          transform: [geometry.ratio, 0, 0, geometry.ratio, 0, 0],
        });
        await renderTask.promise;
        if (!active) return;
        let match: EvidenceTextMatch["status"] = "unavailable";
        if (pageNumber === initialPage && excerpt) {
          try {
            const text = await cachedPdfText(pdf, pageNumber);
            if (!active) return;
            const items = text.items;
            const result = matchEvidenceText(items, excerpt);
            const rectangles: Highlight[] = result.itemIndexes.flatMap(
              (index) => {
                const item = items[index];
                if (
                  Math.abs(item.transform[1]) > 0.001 ||
                  Math.abs(item.transform[2]) > 0.001
                )
                  return [];
                const [x, y] = [item.transform[4], item.transform[5]];
                const [x1, y1] = viewport
                  .convertToViewportPoint(x, y - item.height * 0.15)
                  .map(Number);
                const [x2, y2] = viewport
                  .convertToViewportPoint(x + item.width, y + item.height)
                  .map(Number);
                if (![x1, y1, x2, y2].every(Number.isFinite)) return [];
                return [
                  {
                    left: Math.min(x1, x2),
                    top: Math.min(y1, y2),
                    width: Math.abs(x2 - x1),
                    height: Math.abs(y2 - y1),
                  },
                ];
              },
            );
            setHighlights(rectangles);
            match =
              result.status === "matched" && !rectangles.length
                ? "unavailable"
                : result.status;
          } catch {
            match = "unavailable";
          }
        }
        if (active)
          onState(pageNumber, { rendering: false, failed: false, match });
      })
      .catch((error: unknown) => {
        if (
          active &&
          !(
            error instanceof Error &&
            error.name === "RenderingCancelledException"
          )
        ) {
          onState(pageNumber, {
            rendering: false,
            failed: true,
            match: "unavailable",
          });
        }
      });
    return () => {
      active = false;
      renderTask?.cancel();
      const release = () => {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
      if (renderTask) void renderTask.promise.then(release, release);
      else release();
    };
  }, [
    pdf,
    pageNumber,
    initialPage,
    excerpt,
    viewportWidth,
    viewportHeight,
    fit,
    zoom,
    onDimensions,
    onState,
  ]);

  return (
    <div className="pdf-page-canvas">
      <canvas
        key={`${initialPage}:${excerpt}:${viewportWidth}:${viewportHeight}:${fit}:${zoom}`}
        ref={canvasRef}
        aria-label={`Nội dung PDF trang ${pageNumber}`}
      />
      {!!searchHits?.length && (
        <PdfSearchHighlights
          pdf={pdf}
          pageNumber={pageNumber}
          available={available}
          fit={fit}
          zoom={zoom}
          hits={searchHits}
          currentId={currentSearchHitId}
          navigationVersion={searchNavigationVersion}
        />
      )}
      {highlights.map((rectangle, index) => (
        <span
          key={index}
          ref={index === 0 ? firstHighlightRef : undefined}
          className="pdf-evidence-highlight"
          style={rectangle}
          data-testid="pdf-evidence-highlight"
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

/** Search boxes use the same real PDF text item geometry, without restarting canvas rendering. */
function PdfSearchHighlights({
  pdf,
  pageNumber,
  available,
  fit,
  zoom,
  hits,
  currentId,
  navigationVersion,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  available: PdfDimensions;
  fit: PdfFitMode;
  zoom: number;
  hits: PdfSearchHit[];
  currentId?: string;
  navigationVersion?: number;
}) {
  const [rectangles, setRectangles] = useState<(Highlight & { id: string })[]>(
    [],
  );
  const root = useRef<HTMLDivElement>(null);
  const scrolled = useRef<string | undefined>(undefined);
  const { width: viewportWidth, height: viewportHeight } = available;
  useEffect(() => {
    let active = true;
    void Promise.all([pdf.getPage(pageNumber), cachedPdfText(pdf, pageNumber)])
      .then(([page, text]) => {
        if (!active) return;
        const native = page.getViewport({ scale: 1 });
        const geometry = pdfPageGeometry(
          native,
          { width: viewportWidth, height: viewportHeight },
          fit,
          zoom,
        );
        const viewport = page.getViewport({ scale: geometry.scale });
        const boxes = hits.flatMap((hit) =>
          hit.itemIndexes.flatMap((index) => {
            const item = text.items[index];
            if (
              !item ||
              Math.abs(item.transform[1]) > 0.001 ||
              Math.abs(item.transform[2]) > 0.001
            )
              return [];
            const [x, y] = [item.transform[4], item.transform[5]];
            const [x1, y1] = viewport.convertToViewportPoint(
              x,
              y - item.height * 0.15,
            );
            const [x2, y2] = viewport.convertToViewportPoint(
              x + item.width,
              y + item.height,
            );
            if (![x1, y1, x2, y2].every(Number.isFinite)) return [];
            return [
              {
                id: hit.id,
                left: Math.min(x1, x2),
                top: Math.min(y1, y2),
                width: Math.abs(x2 - x1),
                height: Math.abs(y2 - y1),
              },
            ];
          }),
        );
        setRectangles(boxes);
      })
      .catch(() => {
        if (active) setRectangles([]);
      });
    return () => {
      active = false;
    };
  }, [pdf, pageNumber, viewportWidth, viewportHeight, fit, zoom, hits]);
  useLayoutEffect(() => {
    const requestKey = `${currentId}:${navigationVersion}`;
    if (!currentId || scrolled.current === requestKey) return;
    const selected = root.current?.querySelector<HTMLElement>(".is-current");
    const scroller = selected?.closest<HTMLElement>(".pdf-page-scroll");
    if (selected && scroller) {
      const target = selected.getBoundingClientRect();
      const frame = scroller.getBoundingClientRect();
      scroller.scrollTop += target.top - frame.top - scroller.clientHeight / 2;
      scrolled.current = requestKey;
    }
  }, [currentId, navigationVersion, rectangles]);
  return (
    <div ref={root}>
      {rectangles.map(({ id, ...rectangle }, index) => (
        <span
          key={`${id}:${index}`}
          className={`pdf-search-highlight${id === currentId ? " is-current" : ""}`}
          style={rectangle}
          data-testid="pdf-search-highlight"
          aria-hidden="true"
        />
      ))}
    </div>
  );
}
