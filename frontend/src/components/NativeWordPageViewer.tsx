import {
  BookmarkCheck,
  MoveHorizontal,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNativeWordPreview } from "../hooks/useNativeWordPreview";
import { useNativeWordPage } from "../hooks/useNativeWordPage";
import type { NativeWordPage, NativeWordPreview } from "../types/domain";
import { Button } from "./ui/Button";
import { WordPreviewInformation } from "./WordPreviewInformation";
import { DocumentViewerToolbar } from "./document-viewer/DocumentViewerToolbar";
import { DocumentSearchPanel } from "./document-viewer/DocumentSearchPanel";
import { useDocumentSearch } from "../hooks/useDocumentSearch";
import { useViewerShortcuts } from "../hooks/useViewerShortcuts";
import { useWordSegmentSearch } from "../hooks/useWordSegmentSearch";
import { useReadingProgress } from "../hooks/useReadingProgress";
import { ReadingProgressPanel } from "./document-viewer/ReadingProgressPanel";
import "./native-word-page-viewer.css";

const layoutNote =
  "Các trang được dựng bằng LibreOffice. Số trang và bố cục có thể khác Microsoft Word; chưa xác minh khớp bản gốc trong Microsoft Word. Tệp Word tải lên được giữ nguyên.";

type Props = {
  documentId: string;
  documentName: string;
  expanded?: boolean;
  toolbarActions?: ReactNode;
  toolbarContainer?: HTMLElement | null;
  onApproximate: () => void;
  readerUserId?: string;
};

/** Display fixed native Word page images; metadata uses CSS pixels at 96 DPI. */
export function NativeWordPageViewer({
  documentId,
  documentName,
  expanded = false,
  toolbarActions,
  toolbarContainer,
  onApproximate,
  readerUserId,
}: Props) {
  const preview = useNativeWordPreview(documentId, documentName);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fitWidth, setFitWidth] = useState(false);
  const [current, setCurrent] = useState(1);
  const viewerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<(HTMLDivElement | null)[]>([]);
  const fitActive = useRef(false);
  const anchor = useRef<{ page: number; offset: number; zoom: number } | null>(
    null,
  );
  const manifest = preview.preview;
  const ready = !!manifest;
  const searchDocument = useWordSegmentSearch(
    documentId,
    manifest?.preview_id ?? "loading",
  );
  const search = useDocumentSearch(
    `${documentId}:${manifest?.preview_id ?? "loading"}`,
    searchDocument,
    () => {},
  );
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

  const captureAnchor = useCallback(() => {
    const scroller = scrollRef.current;
    const page = pagesRef.current[current - 1];
    if (scroller && page)
      anchor.current = {
        page: current,
        offset: scroller.scrollTop - page.offsetTop,
        zoom,
      };
  }, [current, zoom]);
  function changeZoom(value: number) {
    memory.interact();
    captureAnchor();
    fitActive.current = false;
    setFitWidth(false);
    setZoom(value);
  }
  useLayoutEffect(() => {
    if (!expanded) return;
    captureAnchor();
    fitActive.current = false;
    setFitWidth(false);
    setZoom(1);
    // Expansion resets the scale once; zoom changes must not trigger another reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);
  useLayoutEffect(() => {
    const saved = anchor.current;
    const scroller = scrollRef.current;
    const page = saved && pagesRef.current[saved.page - 1];
    if (saved && scroller && page)
      scroller.scrollTop = page.offsetTop + (saved.offset * zoom) / saved.zoom;
    anchor.current = null;
  }, [zoom]);
  useEffect(() => {
    setCurrent(1);
  }, [manifest?.preview_id, documentId]);

  const fit = useCallback(() => {
    const scroller = scrollRef.current;
    if (!fitActive.current || !scroller || !manifest) return;
    const widest = Math.max(...manifest.pages.map((page) => page.width));
    const available = scroller.clientWidth - 32;
    if (available > 0) {
      captureAnchor();
      setZoom(Math.max(0.1, Math.min(2, available / widest)));
    }
  }, [manifest, captureAnchor]);
  useEffect(() => {
    if (!fitWidth || !scrollRef.current) return;
    fit();
    if (typeof ResizeObserver === "undefined") return;
    let observing = true;
    const observer = new ResizeObserver(() => {
      if (observing) fit();
    });
    observer.observe(scrollRef.current);
    return () => {
      observing = false;
      observer.disconnect();
    };
  }, [fitWidth, fit]);

  function goToPage(value: number) {
    if (!manifest || !Number.isFinite(value)) return;
    const number = Math.max(
      1,
      Math.min(manifest.page_count, Math.trunc(value)),
    );
    memory.interact();
    setCurrent(number);
    const page = pagesRef.current[number - 1];
    if (scrollRef.current && page)
      scrollRef.current.scrollTop = Math.max(0, page.offsetTop - 16);
  }
  function readingPage() {
    const scroller = scrollRef.current;
    if (!scroller || !manifest) return;
    const line = scroller.scrollTop + Math.min(96, scroller.clientHeight / 4);
    const index = pagesRef.current.findIndex(
      (page) => page && page.offsetTop + page.offsetHeight > line,
    );
    if (index >= 0) setCurrent(index + 1);
    memory.record(captureReadingPosition());
  }

  const captureReadingPosition = () => {
    const scroller = scrollRef.current;
    const page = pagesRef.current[current - 1];
    if (!scroller || !page?.offsetHeight) return null;
    return {
      page: current,
      fraction: (scroller.scrollTop - page.offsetTop) / page.offsetHeight,
      leftFraction: page.offsetWidth
        ? scroller.scrollLeft / page.offsetWidth
        : 0,
      zoom,
    };
  };
  const memory = useReadingProgress(
    readerUserId && manifest
      ? {
          userId: readerUserId,
          documentId,
          fileVersion: manifest.preview_id,
          kind: "WORD_NATIVE",
        }
      : null,
    manifest?.page_count ?? 0,
    captureReadingPosition,
    (position) => {
      goToPage(position.page);
      changeZoom(position.zoom);
      const page = pagesRef.current[position.page - 1];
      if (page) {
        anchor.current = {
          page: position.page,
          offset: position.fraction * page.offsetHeight,
          zoom,
        };
        if (scrollRef.current) {
          scrollRef.current.scrollTop =
            page.offsetTop + position.fraction * page.offsetHeight;
          scrollRef.current.scrollLeft =
            position.leftFraction * page.offsetWidth;
        }
      }
    },
    false,
  );
  useEffect(() => {
    memory.record(captureReadingPosition());
  }, [current, zoom]);
  const toolbar = (
    <DocumentViewerToolbar
      label="Điều khiển Word"
      container={toolbarContainer}
      pagination={{
        page: current,
        total: manifest?.page_count ?? null,
        onChange: goToPage,
        inputLabel: "Trang Word",
        previousLabel: "Trang Word trước",
        nextLabel: "Trang Word tiếp theo",
        disabled: !ready,
        previousDisabled: !ready || current <= 1,
        nextDisabled: !ready || current >= (manifest?.page_count ?? 1),
      }}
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
          onClick: () => {
            setMemoryOpen(false);
            search.setOpen(true);
          },
          pressed: search.open,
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
          label: "Kích thước gốc Word",
          icon: RotateCcw,
          disabled: !ready,
          pressed: !fitWidth && zoom === 1,
          onClick: () => changeZoom(1),
        },
        {
          label: "Vừa chiều ngang Word",
          icon: MoveHorizontal,
          disabled: !ready,
          pressed: fitWidth,
          onClick: () => {
            memory.interact();
            fitActive.current = true;
            setFitWidth(true);
            fit();
          },
        },
      ]}
      extras={<WordPreviewInformation note={layoutNote} />}
      trailingActions={toolbarActions}
    />
  );

  return (
    <div
      ref={viewerRef}
      className="word-document-viewer native-word-viewer"
      aria-busy={preview.pending}
    >
      {toolbar}
      <ReadingProgressPanel
        open={memoryOpen}
        onClose={() => setMemoryOpen(false)}
        memory={memory}
        locatorLabel="Trang dựng bằng LibreOffice"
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
        showSnippets
      />
      {preview.pending && (
        <p className="word-document-state" role="status">
          Đang dựng các trang Word…
        </p>
      )}
      {preview.error && (
        <div className="word-document-state word-document-error">
          <h3>Không xem được tài liệu Word</h3>
          <p role="alert">{preview.error}</p>
          <div className="native-word-recovery">
            <Button variant="outline" onClick={preview.retry}>
              <RefreshCw size={16} aria-hidden="true" />
              Thử xem lại Word
            </Button>
            <Button variant="ghost" onClick={onApproximate}>
              Xem bản văn bản gần đúng
            </Button>
          </div>
          <p>Bạn vẫn có thể chọn Tải tệp gốc để mở bằng ứng dụng Word.</p>
        </div>
      )}
      {manifest && (
        <div
          ref={scrollRef}
          className="native-word-scroll"
          role="region"
          aria-label={`Các trang Word — ${documentName}`}
          tabIndex={0}
          onScroll={readingPage}
          onWheel={memory.interact}
          onTouchStart={memory.interact}
          onPointerDown={memory.interact}
          onKeyDown={memory.interact}
        >
          <div className="native-word-sheets">
            {manifest.pages.map((page) => (
              <div
                key={`${manifest.preview_id}:${page.page_number}`}
                ref={(element) => {
                  pagesRef.current[page.page_number - 1] = element;
                }}
                className="native-word-sheet"
                data-word-page={page.page_number}
                style={{ width: page.width * zoom, height: page.height * zoom }}
              >
                <NativePageImage
                  manifest={manifest}
                  page={page}
                  active={Math.abs(page.page_number - current) <= 1}
                  onApproximate={onApproximate}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function NativePageImage({
  manifest,
  page,
  active,
  onApproximate,
}: {
  manifest: NativeWordPreview;
  page: NativeWordPage;
  active: boolean;
  onApproximate: () => void;
}) {
  const image = useNativeWordPage(
    manifest.document_id,
    manifest.preview_id,
    page.page_number,
    active,
  );
  if (!active) return null;
  if (image.error)
    return (
      <div className="native-word-page-state native-word-page-error">
        <p role="alert">{image.error}</p>
        <Button
          variant="outline"
          aria-label={`Thử tải lại trang Word ${page.page_number}`}
          onClick={image.retry}
        >
          Thử tải lại trang
        </Button>
        <Button variant="ghost" onClick={onApproximate}>
          Xem bản văn bản gần đúng
        </Button>
      </div>
    );
  return image.url ? (
    <img
      className="native-word-page-image"
      src={image.url}
      alt={`Trang Word ${page.page_number} / ${manifest.page_count}`}
      draggable={false}
      onError={image.imageFailed}
      onLoad={(event) => {
        const imageElement = event.currentTarget;
        if (
          imageElement.naturalWidth !== page.pixel_width ||
          imageElement.naturalHeight !== page.pixel_height
        )
          image.imageFailed();
      }}
    />
  ) : (
    <p className="native-word-page-state" role="status">
      Đang tải trang {page.page_number}…
    </p>
  );
}
