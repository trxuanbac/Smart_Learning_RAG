import { useOptionalAuth } from "../contexts/AuthContext";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { PdfIcon } from "./icons/TopicIcons";
import type { MessageSource } from "../types/domain";
import { EvidencePreviewContext } from "../contexts/EvidencePreviewContext";
import { useSourcePreview } from "../hooks/useSourcePreview";
import { SourcePreview } from "./SourcePreview";
import "./chat-upgrades.css";
import { isWordDocument, sourceLocation } from "../utils/documentFormat";
import { WordSourceViewer } from "./WordSourceViewer";
import { DocumentViewerHeader } from "./document-viewer/DocumentViewerHeader";

const PdfDocumentViewer = lazy(() =>
  import("./PdfDocumentViewer").then((module) => ({
    default: module.PdfDocumentViewer,
  })),
);

const DEFAULT_PANEL_WIDTH = 46;
const MIN_PANEL_WIDTH = 32;
const MAX_PANEL_WIDTH = 62;

function clampWidth(value: number): number {
  return Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, value));
}

/** One evidence surface per conversation: side panel on wide screens, modal on mobile. */
export function ChatEvidenceWorkspace({
  children,
  readerUserId,
  quickSources,
}: {
  children: ReactNode;
  readerUserId?: string;
  quickSources?: MessageSource[];
}) {
  const optionalAuth = useOptionalAuth();
  const effectiveReaderUserId = readerUserId ?? optionalAuth?.currentUser?.id;
  const preview = useSourcePreview();
  const layoutRef = useRef<HTMLDivElement>(null);
  const [panelWidth, setPanelWidth] = useState(DEFAULT_PANEL_WIDTH);
  const [dragging, setDragging] = useState(false);
  const [wide, setWide] = useState(
    () =>
      typeof matchMedia !== "undefined" &&
      matchMedia("(min-width: 1100px)").matches,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const [toolbarContainer, setToolbarContainer] =
    useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const media = matchMedia("(min-width: 1100px)");
    const update = () => setWide(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const dismissPreview = useEffectEvent(() => {
    preview.close();
    preview.restoreFocus();
  });
  useEffect(() => {
    if (
      !wide ||
      !preview.source ||
      (!preview.url && !isWordDocument(preview.source.document_name))
    )
      return;
    heading.current?.focus({ preventScroll: true });
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        dismissPreview();
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [wide, preview.url, preview.source]);
  const opened =
    wide &&
    !!preview.source &&
    (!!preview.url || isWordDocument(preview.source.document_name));

  const startResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const container = layoutRef.current;
      if (!container) return;
      event.preventDefault();
      setDragging(true);

      function onMove(moveEvent: PointerEvent) {
        if (!container) return;
        const rect = container.getBoundingClientRect();
        if (rect.width <= 0) return;
        const rightPercent =
          ((rect.right - moveEvent.clientX) / rect.width) * 100;
        setPanelWidth(clampWidth(rightPercent));
      }
      function onUp() {
        setDragging(false);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [],
  );

  function onSeparatorKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setPanelWidth((w) => clampWidth(w + 3));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setPanelWidth((w) => clampWidth(w - 3));
    } else if (event.key === "Home") {
      event.preventDefault();
      setPanelWidth(MIN_PANEL_WIDTH);
    } else if (event.key === "End") {
      event.preventDefault();
      setPanelWidth(MAX_PANEL_WIDTH);
    }
  }

  return (
    <EvidencePreviewContext.Provider value={preview}>
      <div
        ref={layoutRef}
        className={`chat-evidence-layout${opened ? " has-evidence" : ""}${dragging ? " is-resizing" : ""}`}
        style={
          opened
            ? ({
                "--evidence-panel-width": `${panelWidth}%`,
              } as CSSProperties)
            : undefined
        }
      >
        <div className="chat-evidence-conversation">{children}</div>
        {opened && preview.source && (
          <>
            <div
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label="Kéo để thay đổi kích thước khung đối chiếu"
              aria-valuemin={MIN_PANEL_WIDTH}
              aria-valuemax={MAX_PANEL_WIDTH}
              aria-valuenow={Math.round(panelWidth)}
              title="Kéo để co giãn · Nhấp đúp để đặt lại"
              className="evidence-split-resizer"
              onPointerDown={startResize}
              onDoubleClick={() => setPanelWidth(DEFAULT_PANEL_WIDTH)}
              onKeyDown={onSeparatorKeyDown}
            >
              <span className="evidence-split-grip" aria-hidden="true" />
            </div>
            <aside
              className="pdf-evidence-panel"
              aria-label={
                isWordDocument(preview.source.document_name)
                  ? "Đối chiếu nguồn Word"
                  : "Đối chiếu nguồn PDF"
              }
            >
              <DocumentViewerHeader
                documentName={preview.source.document_name}
                title={
                  <h2
                    ref={heading}
                    tabIndex={-1}
                    title={preview.source.document_name}
                  >
                    {preview.source.document_name}
                  </h2>
                }
                toolbarRef={setToolbarContainer}
                onDownload={() =>
                  preview.source && void preview.open(preview.source, true)
                }
                downloadPending={preview.pending}
                downloadLabel={
                  isWordDocument(preview.source.document_name)
                    ? "Tải tệp gốc"
                    : "Tải PDF đang đối chiếu"
                }
                onClose={() => {
                  preview.close();
                  preview.restoreFocus();
                }}
                closeLabel="Đóng khung đối chiếu"
              />
              {quickSources && quickSources.length > 1 && (
                <div
                  className="evidence-quick-switcher"
                  role="navigation"
                  aria-label="Chuyển nhanh giữa các nguồn trích dẫn"
                >
                  {quickSources.map((item, idx) => {
                    const active =
                      preview.source?.document_id === item.document_id &&
                      preview.source?.page_number === item.page_number &&
                      (preview.source?.chunk_id ?? "") ===
                        (item.chunk_id ?? "");
                    return (
                      <button
                        key={`${item.document_id}-${item.page_number}-${item.chunk_id ?? idx}`}
                        type="button"
                        className={`evidence-quick-chip${active ? " active" : ""}`}
                        disabled={preview.pending}
                        onClick={() => void preview.open(item)}
                        title={`${item.document_name} · ${sourceLocation(item.document_name, item.page_number)}`}
                      >
                        <PdfIcon size={13} />
                        <span>
                          Nguồn {idx + 1} ·{" "}
                          {sourceLocation(item.document_name, item.page_number)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="sr-only">
                {sourceLocation(
                  preview.source.document_name,
                  preview.source.page_number,
                )}{" "}
                nguồn
              </p>
              {isWordDocument(preview.source.document_name) && (
                <WordSourceViewer
                  documentId={preview.source.document_id}
                  documentName={preview.source.document_name}
                  content={preview.content}
                  initialSegment={preview.source.page_number}
                  excerpt={preview.source.text ?? ""}
                  onDownload={() =>
                    preview.source && void preview.open(preview.source, true)
                  }
                  pending={preview.pending}
                  error={preview.error}
                  onLoadContent={() => void preview.loadContent()}
                  contentPending={preview.contentPending}
                  contentError={preview.contentError}
                  toolbarContainer={toolbarContainer}
                />
              )}
              {preview.url && !isWordDocument(preview.source.document_name) && (
                <Suspense
                  fallback={
                    <p role="status" className="p-4 muted text-sm">
                      Đang tải trình đọc PDF…
                    </p>
                  }
                >
                  <PdfDocumentViewer
                    url={preview.url}
                    initialPage={preview.source.page_number}
                    documentId={preview.source.document_id}
                    readerUserId={effectiveReaderUserId}
                    readingIntent="CITATION"
                    excerpt={preview.source.text ?? ""}
                    toolbarContainer={toolbarContainer}
                  />
                </Suspense>
              )}
              {preview.source.text && (
                <details className="pdf-source-excerpt" open>
                  <summary>
                    {isWordDocument(preview.source.document_name)
                      ? "Đoạn trích tham chiếu"
                      : "Đoạn tham chiếu"}
                  </summary>
                  <p>{preview.source.text}</p>
                </details>
              )}
            </aside>
          </>
        )}
      </div>
      {preview.pending && (
        <p role="status" className="muted text-xs p-3">
          Đang mở nguồn…
        </p>
      )}
      {preview.error &&
        !isWordDocument(preview.source?.document_name ?? "") && (
          <div className="source-open-error" role="alert">
            <span>{preview.error}</span>
            <button
              type="button"
              className="text-link"
              disabled={preview.pending}
              onClick={() => void preview.retry()}
            >
              Thử lại nguồn
            </button>
          </div>
        )}
      {!wide && preview.source && (
        <SourcePreview
          source={preview.source}
          readerUserId={effectiveReaderUserId}
          url={preview.url}
          content={preview.content}
          onDownload={() =>
            preview.source && void preview.open(preview.source, true)
          }
          pending={preview.pending}
          error={preview.error}
          onLoadContent={() => void preview.loadContent()}
          contentPending={preview.contentPending}
          contentError={preview.contentError}
          onClose={preview.close}
          onReturnFocus={preview.restoreFocus}
          enhanced
        />
      )}
    </EvidencePreviewContext.Provider>
  );
}
