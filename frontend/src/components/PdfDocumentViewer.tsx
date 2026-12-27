import { pdfPageGeometry } from "../utils/pdfPageGeometry";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentProxy,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { BookmarkCheck, Columns2, Scan, Search } from "lucide-react";
import { DocumentViewerToolbar } from "./document-viewer/DocumentViewerToolbar";
import { DocumentSearchPanel } from "./document-viewer/DocumentSearchPanel";
import { useDocumentSearch } from "../hooks/useDocumentSearch";
import { useViewerShortcuts } from "../hooks/useViewerShortcuts";
import {
  indexPdfText,
  searchPdfIndex,
  type PdfSearchHit,
} from "../utils/pdfSearch";
import { MAX_SEARCH_RESULTS } from "../utils/documentSearch";
import { useReadingProgress } from "../hooks/useReadingProgress";
import { ReadingProgressPanel } from "./document-viewer/ReadingProgressPanel";
import {
  PdfPageCanvas,
  type PdfDimensions,
  type PdfFitMode,
  type PdfPageState,
} from "./PdfPageCanvas";

GlobalWorkerOptions.workerSrc = workerUrl;
const PAGE_PADDING = 10;
const PAGE_GAP = 16;
const DEFAULT_PAGE = { width: 612, height: 792 };
type PdfDocumentViewerProps = {
  url: string;
  initialPage: number;
  excerpt?: string;
  continuous?: boolean;
  expanded?: boolean;
  toolbarActions?: ReactNode;
  toolbarContainer?: HTMLElement | null;
  documentId?: string;
  readerUserId?: string;
  readingIntent?: "BROWSE" | "CITATION";
};

/** Changing a source disposes its renderers before loading the next authenticated blob. */
export function PdfDocumentViewer(props: PdfDocumentViewerProps) {
  return <PdfReaderSession key={props.url} {...props} />;
}

function PdfReaderSession({
  url,
  initialPage,
  excerpt = "",
  continuous = false,
  expanded = false,
  toolbarActions,
  toolbarContainer,
  documentId,
  readerUserId,
  readingIntent = "CITATION",
}: PdfDocumentViewerProps) {
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [sourceVersion, setSourceVersion] = useState<string | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(initialPage);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState<PdfFitMode>("page");
  const [available, setAvailable] = useState<PdfDimensions>({
    width: 620,
    height: 720,
  });
  const [dimensions, setDimensions] = useState<Record<number, PdfDimensions>>(
    {},
  );
  const [pageStates, setPageStates] = useState<Record<number, PdfPageState>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const viewerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef({ page: initialPage, fraction: 0, leftFraction: 0 });

  useEffect(() => {
    const controller = new AbortController();
    let destroyed = false;
    let task: ReturnType<typeof getDocument> | undefined;
    if (!url.startsWith("blob:")) {
      setLoadFailed(true);
      setLoading(false);
      return;
    }
    void fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("PDF unavailable");
        return response.arrayBuffer();
      })
      .then((data) => {
        if (destroyed) return;
        // PDF metadata IDs need not change after an edit; hash every original byte for device memory.
        if (globalThis.crypto?.subtle) {
          void crypto.subtle
            .digest("SHA-256", data)
            .then((digest) => {
              if (!destroyed)
                setSourceVersion(
                  Array.from(new Uint8Array(digest), (byte) =>
                    byte.toString(16).padStart(2, "0"),
                  ).join(""),
                );
            })
            .catch(() => {
              if (!destroyed) setSourceVersion(null);
            });
        }
        task = getDocument({
          data: new Uint8Array(data),
          enableXfa: false,
          stopAtErrors: true,
          useWasm: false,
          useSystemFonts: true,
        });
        return task.promise;
      })
      .then((document) => {
        if (document && !destroyed) setPdf(document);
      })
      .catch(() => {
        if (!destroyed) setLoadFailed(true);
      })
      .finally(() => {
        if (!destroyed) setLoading(false);
      });
    return () => {
      destroyed = true;
      controller.abort();
      void task?.destroy();
    };
  }, [url]);

  useEffect(() => {
    anchorRef.current = { page: initialPage, fraction: 0, leftFraction: 0 };
    setPageNumber(initialPage);
    setZoom(1);
    setFit("page");
  }, [initialPage]);

  // Expanding re-fits to the whole page, without replacing the PDF or reading anchor.
  useEffect(() => {
    if (!expanded) return;
    setFit("page");
    setZoom(1);
  }, [expanded]);

  const measureViewport = useCallback(() => {
    const element = scrollRef.current;
    if (!element || !element.clientWidth || !element.clientHeight) return;
    const next = {
      width: Math.max(1, element.clientWidth - PAGE_PADDING * 2),
      height: Math.max(1, element.clientHeight - PAGE_PADDING * 2),
    };
    setAvailable((previous) =>
      previous.width === next.width && previous.height === next.height
        ? previous
        : next,
    );
  }, []);

  useLayoutEffect(() => {
    if (!loading && pdf && !loadFailed) {
      measureViewport();
    }
  }, [loading, pdf, loadFailed, fit, expanded, measureViewport]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    measureViewport();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measureViewport);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measureViewport]);

  const onDimensions = useCallback((page: number, native: PdfDimensions) => {
    setDimensions((previous) =>
      previous[page]?.width === native.width &&
      previous[page]?.height === native.height
        ? previous
        : { ...previous, [page]: native },
    );
  }, []);
  const onState = useCallback((page: number, state: PdfPageState) => {
    setPageStates((previous) => ({ ...previous, [page]: state }));
  }, []);
  // Continuous layouts contain every page; selecting another page does not change their geometry.
  // Keeping this stable also prevents the parent anchor effect from undoing a child's search scroll.
  const singlePage = continuous ? null : pageNumber;
  const layouts = useMemo(() => {
    let top = PAGE_PADDING;
    const fallback = dimensions[initialPage] || DEFAULT_PAGE;
    const pageNumbers = continuous
      ? Array.from({ length: pdf?.numPages || 0 }, (_, index) => index + 1)
      : [singlePage!];
    return pageNumbers.map((page) => {
      const geometry = pdfPageGeometry(
        dimensions[page] || fallback,
        available,
        fit,
        zoom,
      );
      const layout = { page, top, ...geometry };
      top += geometry.height + PAGE_GAP;
      return layout;
    });
  }, [
    pdf,
    continuous,
    singlePage,
    initialPage,
    dimensions,
    available,
    fit,
    zoom,
  ]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    const anchor = anchorRef.current;
    const layout = layouts.find((item) => item.page === anchor.page);
    if (!element || !layout) return;
    element.scrollTop =
      (continuous ? layout.top - PAGE_PADDING : 0) +
      anchor.fraction * layout.height;
    element.scrollLeft = anchor.leftFraction * layout.width;
  }, [layouts, continuous]);

  const navigate = (next: number) => {
    if (!pdf) return;
    memory.interact();
    const page = Math.max(1, Math.min(pdf.numPages, Math.trunc(next) || 1));
    anchorRef.current = { page, fraction: 0, leftFraction: 0 };
    setPageNumber(page);
    const layout = layouts.find((item) => item.page === page);
    if (layout && scrollRef.current) {
      scrollRef.current.scrollTop = continuous ? layout.top - PAGE_PADDING : 0;
      scrollRef.current.scrollLeft = 0;
    }
  };
  const trackScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    let current = layouts.find((layout) => layout.page === pageNumber);
    if (continuous) {
      // A short landscape page remains current while its first lines are being read.
      const readingLine =
        element.scrollTop + Math.min(80, element.clientHeight / 4);
      const atEnd =
        element.scrollHeight > element.clientHeight &&
        element.scrollTop > 0 &&
        element.scrollTop + element.clientHeight >= element.scrollHeight - 1;
      current = atEnd
        ? layouts.at(-1)
        : layouts.find((layout) => layout.top + layout.height > readingLine) ||
          layouts.at(-1);
    }
    if (!current) return;
    anchorRef.current = {
      page: current.page,
      // Signed offsets preserve the view when the current page starts below the top.
      fraction:
        (element.scrollTop - (continuous ? current.top - PAGE_PADDING : 0)) /
        current.height,
      leftFraction: element.scrollLeft / current.width,
    };
    if (continuous) setPageNumber(current.page);
    memory.record({
      page: anchorRef.current.page,
      fraction: anchorRef.current.fraction,
      leftFraction: anchorRef.current.leftFraction,
      zoom,
      fit,
    });
  };
  const currentState = pageStates[pageNumber];
  // Geometry is still provisional until the current canvas reports its first state.
  const rendering =
    !!pdf && pageNumber >= 1 && pageNumber <= pdf.numPages && !currentState
      ? true
      : currentState?.rendering || false;
  const failed = loadFailed || currentState?.failed;
  const currentLayout = layouts.find((layout) => layout.page === pageNumber);
  const invalidPage = !!pdf && (pageNumber < 1 || pageNumber > pdf.numPages);
  const setFitMode = (mode: PdfFitMode) => {
    memory.interact();
    if (mode === "page") navigate(pageNumber);
    setFit(mode);
    setZoom(1);
  };

  const searchDocument = useCallback(
    async (
      query: string,
      signal: AbortSignal,
      onProgress: (label: string) => void,
    ) => {
      if (!pdf) return { results: [], warnings: [] };
      const index = await indexPdfText(pdf, signal, (done, total) =>
        onProgress(`Đang đọc văn bản ${done} / ${total} trang…`),
      );
      const hits = searchPdfIndex(index, query);
      const warnings: string[] = [];
      if (index.pagesWithoutText.length)
        warnings.push(
          `${index.pagesWithoutText.length} trang không có lớp văn bản. Kết quả chưa bao gồm nội dung ảnh; cần OCR để tìm trên những trang đó.`,
        );
      if (index.failedPages.length)
        warnings.push(
          `Không đọc được văn bản trên ${index.failedPages.length} trang. Chưa tìm kiếm đầy đủ tài liệu.`,
        );
      if (index.limited || hits.length >= MAX_SEARCH_RESULTS)
        warnings.push(
          "Đã đạt giới hạn tìm kiếm an toàn. Kết quả đang hiển thị chưa bảo đảm bao gồm mọi vị trí.",
        );
      return {
        results: hits.map((hit) => ({ ...hit, label: `Trang ${hit.page}` })),
        warnings,
      };
    },
    [pdf],
  );
  const search = useDocumentSearch(
    `${url}:${initialPage}`,
    searchDocument,
    (hit) => navigate(hit.page),
  );
  const fileVersion = sourceVersion;
  const memory = useReadingProgress(
    readerUserId && documentId && fileVersion
      ? { userId: readerUserId, documentId, fileVersion, kind: "PDF" }
      : null,
    pdf?.numPages ?? 0,
    () => ({ ...anchorRef.current, zoom, fit }),
    (position) => {
      navigate(position.page);
      anchorRef.current = {
        page: position.page,
        fraction: position.fraction,
        leftFraction: position.leftFraction,
      };
      setFit(position.fit ?? "page");
      setZoom(position.zoom);
      const layout = layouts.find((item) => item.page === position.page);
      if (layout && scrollRef.current) {
        scrollRef.current.scrollTop =
          (continuous ? layout.top - PAGE_PADDING : 0) +
          position.fraction * layout.height;
        scrollRef.current.scrollLeft = position.leftFraction * layout.width;
      }
    },
    readingIntent === "CITATION",
  );
  const recordPosition = useEffectEvent(memory.record);
  useEffect(() => {
    recordPosition(pdf ? { ...anchorRef.current, zoom, fit } : null);
  }, [pdf, zoom, fit]);
  useViewerShortcuts(
    viewerRef,
    search.open || memoryOpen,
    () => {
      setMemoryOpen(false);
      search.setOpen(true);
    },
    () => {
      setMemoryOpen(false);
      search.setOpen(false);
    },
  );
  const pageHits = useMemo(() => {
    const grouped = new Map<number, PdfSearchHit[]>();
    if (search.open)
      for (const hit of search.results) {
        const list = grouped.get(hit.page) ?? [];
        list.push(hit);
        grouped.set(hit.page, list);
      }
    return grouped;
  }, [search.open, search.results]);

  return (
    <div
      ref={viewerRef}
      className={`pdf-document-viewer${continuous ? " pdf-continuous" : ""}${fit === "page" ? " pdf-fit-page" : ""}`}
    >
      {pdf && (
        <DocumentViewerToolbar
          label="Công cụ xem PDF"
          container={toolbarContainer}
          pagination={{
            page: pageNumber,
            total: pdf.numPages,
            onChange: navigate,
            inputLabel: "Trang PDF",
            previousLabel: "Trang PDF trước",
            nextLabel: "Trang PDF tiếp",
            previousDisabled: pageNumber <= 1 || rendering,
            nextDisabled: pageNumber >= pdf.numPages || rendering,
          }}
          zoom={{
            percent: Math.round((currentLayout?.scale || 1) * 100),
            label: "Tỷ lệ PDF",
            outLabel: "Thu nhỏ PDF",
            inLabel: "Phóng to PDF",
            onZoomOut: () => {
              memory.interact();
              setZoom((value) => Math.max(0.75, value - 0.25));
            },
            onZoomIn: () => {
              memory.interact();
              setZoom((value) => Math.min(2, value + 0.25));
            },
            outDisabled: zoom <= 0.75 || rendering,
            inDisabled: zoom >= 2 || rendering,
          }}
          actions={[
            {
              label: "Tìm trong tài liệu",
              icon: Search,
              pressed: search.open,
              onClick: () => {
                setMemoryOpen(false);
                search.setOpen(true);
              },
              closeMenu: true,
            },
            {
              label: "Vị trí đọc trên thiết bị",
              icon: BookmarkCheck,
              disabled: !memory.available,
              pressed: memoryOpen,
              onClick: () => {
                search.setOpen(false);
                setMemoryOpen((value) => !value);
              },
              closeMenu: true,
            },
            {
              label: "Vừa trang PDF",
              icon: Scan,
              pressed: fit === "page" && zoom === 1,
              onClick: () => setFitMode("page"),
            },
            {
              label: "Vừa chiều ngang PDF",
              icon: Columns2,
              pressed: fit === "width" && zoom === 1,
              onClick: () => setFitMode("width"),
            },
          ]}
          trailingActions={toolbarActions}
        />
      )}
      <ReadingProgressPanel
        open={memoryOpen}
        onClose={() => setMemoryOpen(false)}
        memory={memory}
        locatorLabel="Trang PDF"
      />
      <DocumentSearchPanel
        open={search.open}
        query={search.query}
        onQuery={search.setQuery}
        onClose={() => search.setOpen(false)}
        pending={search.pending}
        results={search.results}
        current={search.current}
        onSelect={search.select}
        warnings={search.warnings}
        error={search.error}
        progress={search.progress}
      />
      {(loading || rendering) && (
        <p role="status" className="pdf-viewer-status muted text-xs">
          Đang đọc trang PDF…
        </p>
      )}
      {failed && (
        <p role="alert" className="text-sm text-destructive p-3">
          Không đọc được PDF trong khung xem. Bạn có thể tải nguồn để mở bằng
          trình đọc PDF.
        </p>
      )}
      {invalidPage && (
        <p role="alert">Trang tham chiếu nằm ngoài số trang của PDF.</p>
      )}
      <div
        className="pdf-page-scroll"
        ref={scrollRef}
        tabIndex={0}
        aria-label="Các trang PDF"
        onScroll={trackScroll}
        onWheel={memory.interact}
        onTouchStart={memory.interact}
        onPointerDown={memory.interact}
        onKeyDown={memory.interact}
        hidden={loading || loadFailed || !pdf || invalidPage}
      >
        {pdf && !invalidPage && (
          <div
            className="pdf-page-list"
            style={{
              width:
                fit === "page" && zoom <= 1
                  ? "100%"
                  : Math.max(
                      available.width,
                      ...layouts.map((layout) => layout.width),
                    ),
            }}
          >
            {layouts.map((layout) => (
              <div
                key={layout.page}
                className="pdf-page-slot"
                data-pdf-page={layout.page}
                style={{ width: layout.width, height: layout.height }}
              >
                {(!continuous || Math.abs(layout.page - pageNumber) <= 1) && (
                  <PdfPageCanvas
                    pdf={pdf}
                    pageNumber={layout.page}
                    initialPage={initialPage}
                    excerpt={excerpt}
                    available={available}
                    fit={fit}
                    zoom={zoom}
                    onDimensions={onDimensions}
                    onState={onState}
                    searchHits={pageHits.get(layout.page)}
                    searchNavigationVersion={search.navigationVersion}
                    currentSearchHitId={
                      search.open
                        ? search.results[search.current]?.id
                        : undefined
                    }
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {!loading && pdf && excerpt && (
        <p className="pdf-match-note muted text-xs" role="status">
          {currentState?.match === "matched"
            ? "Đã đánh dấu các dòng khớp đoạn tham chiếu trên trang PDF."
            : currentState?.match === "ambiguous"
              ? "Đoạn này xuất hiện nhiều lần; chưa đánh dấu để tránh nhầm vị trí."
              : "Chưa xác định được vị trí chính xác để đánh dấu. Hãy đối chiếu đoạn tham chiếu bên dưới."}
        </p>
      )}
    </div>
  );
}
