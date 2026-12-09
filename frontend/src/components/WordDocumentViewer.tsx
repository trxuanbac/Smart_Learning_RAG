import { MoveHorizontal, RefreshCw, RotateCcw, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useWordDocumentPreview } from "../hooks/useWordDocumentPreview";
import { Button } from "./ui/Button";
import { NativeWordPageViewer } from "./NativeWordPageViewer";
import { WordPreviewInformation } from "./WordPreviewInformation";
import { DocumentViewerToolbar } from "./document-viewer/DocumentViewerToolbar";
import { DocumentSearchPanel } from "./document-viewer/DocumentSearchPanel";
import { SearchHighlightedText } from "./document-viewer/SearchHighlightedText";
import { useDocumentSearch } from "../hooks/useDocumentSearch";
import { useViewerShortcuts } from "../hooks/useViewerShortcuts";
import { highlightDocumentText } from "../utils/documentSearch";
import { searchWordSegments } from "../utils/wordSearch";
import "./word-document-viewer.css";

type WordDocumentViewerProps = {
  documentId: string;
  documentName: string;
  fileSize?: number;
  expanded?: boolean;
  toolbarActions?: ReactNode;
  toolbarContainer?: HTMLElement | null;
  readerUserId?: string;
};

/** Native Word pages first; an approximate renderer requires explicit user choice. */
export function WordDocumentViewer(props: WordDocumentViewerProps) {
  return (
    <WordPreviewMode
      key={JSON.stringify([
        props.documentId,
        props.documentName,
        props.fileSize,
      ])}
      {...props}
    />
  );
}

function WordPreviewMode(props: WordDocumentViewerProps) {
  const [approximate, setApproximate] = useState(false);
  return approximate ? (
    <ApproximateWordDocumentViewer {...props} />
  ) : (
    <NativeWordPageViewer
      {...props}
      onApproximate={() => setApproximate(true)}
    />
  );
}

/** Approximate sections are never physical-page locators. */
function ApproximateWordDocumentViewer({
  documentId,
  documentName,
  fileSize,
  expanded = false,
  toolbarActions,
  toolbarContainer,
}: WordDocumentViewerProps) {
  const preview = useWordDocumentPreview(documentId, documentName, fileSize);
  const [zoom, setZoom] = useState(1);
  const [fitWidth, setFitWidth] = useState(false);
  const fitActive = useRef(false);
  const viewerRef = useRef<HTMLDivElement>(null);
  const textScrollerRef = useRef<HTMLDivElement>(null);
  const marks = useRef<ReturnType<typeof highlightDocumentText> | null>(null);
  const searchQuery = useRef("");
  const searchOpen = useRef(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const releaseFrame = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    if (expanded) {
      fitActive.current = false;
      setZoom(1);
      setFitWidth(false);
    }
  }, [expanded]);
  useEffect(
    () => () => {
      releaseFrame.current?.();
      releaseFrame.current = null;
    },
    [preview.html],
  );

  const fit = useCallback(() => {
    if (!fitActive.current) return;
    const frame = frameRef.current;
    const pages = frame?.contentDocument?.querySelectorAll<HTMLElement>(
      "section.word-document",
    );
    if (!frame || !pages?.length) return;
    const width = Math.max(...Array.from(pages, (page) => page.offsetWidth));
    if (width)
      setZoom(Math.max(0.25, Math.min(2, frame.clientWidth / (width + 32))));
  }, []);
  useEffect(() => {
    if (!fitWidth || !frameRef.current) return;
    fit();
    if (typeof ResizeObserver === "undefined") return;
    let observing = true;
    const observer = new ResizeObserver(() => {
      if (observing) fit();
    });
    observer.observe(frameRef.current);
    return () => {
      observing = false;
      observer.disconnect();
    };
  }, [fitWidth, fit, preview.html]);

  function applyZoom() {
    const doc = frameRef.current?.contentDocument;
    if (!doc?.body) return;
    const previous = Number(doc.body.dataset.previewZoom || 1);
    const scroller = doc.scrollingElement;
    const top = scroller?.scrollTop || 0;
    const left = scroller?.scrollLeft || 0;
    doc.body.style.zoom = String(zoom);
    doc.body.dataset.previewZoom = String(zoom);
    if (scroller) {
      scroller.scrollTop = (top * zoom) / previous;
      scroller.scrollLeft = (left * zoom) / previous;
    }
  }
  useEffect(applyZoom, [zoom, preview.html]);

  function frameLoaded() {
    releaseFrame.current?.();
    applyZoom();
    const doc = frameRef.current?.contentDocument;
    if (!doc) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        event.stopPropagation();
        search.setOpen(true);
        return;
      }
      if (event.key === "Escape" && searchOpen.current) {
        event.preventDefault();
        event.stopPropagation();
        search.setOpen(false);
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      // Keyboard events inside a frame do not bubble to the surrounding Radix dialog.
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    doc.addEventListener("keydown", onKeyDown);
    releaseFrame.current = () => doc.removeEventListener("keydown", onKeyDown);
    if (fitWidth) fit();
  }
  function changeZoom(value: number) {
    fitActive.current = false;
    setFitWidth(false);
    setZoom(value);
  }
  type PreviewHit = {
    id: string;
    label: string;
    snippet: string;
    start: number;
    end: number;
    segment?: number;
  };
  const searchDocument = useCallback(
    async (query: string, signal: AbortSignal) => {
      if (signal.aborted)
        throw new DOMException("Search cancelled", "AbortError");
      searchQuery.current = query;
      if (preview.content) return searchWordSegments(preview.content, query);
      const body = frameRef.current?.contentDocument?.body;
      if (!body) throw new Error("Chưa đọc được văn bản Word trong khung xem.");
      marks.current?.clear();
      const highlighted = highlightDocumentText(body, query);
      marks.current = highlighted;
      return {
        results: highlighted.matches.map((hit, index) => ({
          ...hit,
          id: `dom:${hit.start}:${hit.end}`,
          label: `Vị trí văn bản ${index + 1}`,
          snippet: highlighted.text.slice(
            Math.max(0, hit.start - 50),
            Math.min(highlighted.text.length, hit.end + 100),
          ),
        })),
        warnings: highlighted.limited
          ? [
              "Đã đạt giới hạn tìm kiếm an toàn; chưa bảo đảm bao gồm toàn bộ bản xem Word.",
            ]
          : [],
      };
    },
    [preview.content, preview.html],
  );
  const search = useDocumentSearch<PreviewHit>(
    `${documentId}:${documentName}:${fileSize}`,
    searchDocument,
    (hit) => {
      const body = frameRef.current?.contentDocument?.body;
      if (preview.content || !body) return;
      const index =
        marks.current?.matches.findIndex(
          (match) => match.start === hit.start && match.end === hit.end,
        ) ?? 0;
      marks.current?.clear();
      marks.current = highlightDocumentText(
        body,
        searchQuery.current,
        Math.max(0, index),
      );
      marks.current.activeElement?.scrollIntoView?.({
        block: "center",
        inline: "nearest",
      });
    },
  );
  searchOpen.current = search.open;
  useViewerShortcuts(
    viewerRef,
    search.open,
    () => search.setOpen(true),
    () => search.setOpen(false),
  );
  useEffect(() => {
    if (!search.open || !search.query.trim()) {
      marks.current?.clear();
      marks.current = null;
    }
    return () => {
      marks.current?.clear();
      marks.current = null;
    };
  }, [search.open, search.query, preview.html]);
  useLayoutEffect(() => {
    if (search.open && preview.content)
      textScrollerRef.current
        ?.querySelector<HTMLElement>("mark.is-current")
        ?.scrollIntoView?.({ block: "nearest" });
  }, [search.current, search.results, search.open, preview.content]);
  const ready = !!preview.html || !!preview.content;
  const note = preview.legacy
    ? "Văn bản trích xuất từ DOC; vị trí đoạn không phải số trang Word. Bảng, ảnh và bố cục có thể không hiển thị đầy đủ."
    : "Bố cục xem trước có thể khác ứng dụng Word. Số trang vật lý chưa được xác minh.";
  const toolbar = (
    <DocumentViewerToolbar
      label="Điều khiển Word"
      container={toolbarContainer}
      zoom={{
        percent: Math.round(zoom * 100),
        label: "Tỷ lệ Word",
        outLabel: "Thu nhỏ Word",
        inLabel: "Phóng to Word",
        onZoomOut: () => changeZoom(Math.max(0.25, zoom - 0.25)),
        onZoomIn: () => changeZoom(Math.min(2, zoom + 0.25)),
        outDisabled: !ready || zoom <= 0.25,
        inDisabled: !ready || zoom >= 2,
      }}
      actions={[
        {
          label: "Tìm trong tài liệu",
          icon: Search,
          onClick: () => search.setOpen(true),
          pressed: search.open,
          disabled: !ready,
          closeMenu: true,
        },
        {
          label: "Kích thước gốc Word",
          icon: RotateCcw,
          disabled: !ready,
          pressed: !fitWidth && zoom === 1,
          onClick: () => changeZoom(1),
        },
        ...(!preview.legacy
          ? [
              {
                label: "Vừa chiều ngang Word",
                icon: MoveHorizontal,
                disabled: !ready,
                pressed: fitWidth,
                onClick: () => {
                  fitActive.current = true;
                  setFitWidth(true);
                  fit();
                },
              },
            ]
          : []),
      ]}
      extras={<WordPreviewInformation note={note} />}
      trailingActions={toolbarActions}
    />
  );

  return (
    <div
      className="word-document-viewer"
      ref={viewerRef}
      aria-busy={preview.pending}
    >
      {toolbar}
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
      {preview.pending && (
        <p className="word-document-state" role="status">
          {preview.legacy ? "Đang tải văn bản DOC…" : "Đang tải tệp Word gốc…"}
        </p>
      )}
      {preview.error && (
        <div className="word-document-state word-document-error">
          <h3>Không xem được tài liệu Word</h3>
          <p role="alert">{preview.error}</p>
          <Button variant="outline" onClick={preview.retry}>
            <RefreshCw size={16} aria-hidden="true" />
            Thử xem lại Word
          </Button>
          <p>Bạn vẫn có thể chọn Tải tệp gốc để mở bằng ứng dụng Word.</p>
        </div>
      )}
      {preview.html && (
        <iframe
          ref={frameRef}
          className="word-document-frame"
          title={`Bản xem Word — ${documentName}`}
          sandbox="allow-same-origin"
          referrerPolicy="no-referrer"
          srcDoc={preview.html}
          onLoad={frameLoaded}
        />
      )}
      {preview.content && (
        <div
          className="word-document-text-scroll"
          ref={textScrollerRef}
          role="region"
          aria-label="Văn bản DOC trích xuất"
          tabIndex={0}
        >
          <article className="word-document-text" style={{ zoom }}>
            {preview.content.segments.map((segment) => (
              <section
                key={segment.segment_number}
                data-document-segment={segment.segment_number}
              >
                <h3>Đoạn trích {segment.segment_number}</h3>
                <p>
                  <SearchHighlightedText
                    text={segment.text}
                    query={search.open ? search.query : ""}
                    currentStart={
                      search.results[search.current]?.segment ===
                      segment.segment_number
                        ? search.results[search.current]?.start
                        : undefined
                    }
                  />
                </p>
              </section>
            ))}
          </article>
        </div>
      )}
    </div>
  );
}
