import * as Popover from "@radix-ui/react-popover";
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  MoreHorizontal,
  Plus,
  X,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./document-viewer.css";

type Pagination = {
  page: number;
  total: number | null;
  onChange: (page: number) => void;
  inputLabel: string;
  previousLabel: string;
  nextLabel: string;
  disabled?: boolean;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
};
type Zoom = {
  percent: number;
  label: string;
  outLabel: string;
  inLabel: string;
  onZoomOut: () => void;
  onZoomIn: () => void;
  outDisabled?: boolean;
  inDisabled?: boolean;
};
type Action = {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  closeMenu?: boolean;
};
type Props = {
  label: string;
  container?: HTMLElement | null;
  pagination?: Pagination;
  zoom?: Zoom;
  actions?: Action[];
  extras?: ReactNode;
  trailingActions?: ReactNode;
};
type Layout = "desktop" | "tablet" | "mobile";
const layoutFor = (width: number): Layout =>
  width <= 600 ? "mobile" : width < 1000 ? "tablet" : "desktop";

/** Keep each reader's controller mounted while tools adapt to its actual container width. */
export function DocumentViewerToolbar({
  label,
  container,
  pagination,
  zoom,
  actions = [],
  extras,
  trailingActions,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout>(() =>
    layoutFor(window.innerWidth),
  );
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const element = root.current;
    const header = element?.closest<HTMLElement>(".document-viewer-header");
    const target = header ?? element?.parentElement;
    const measure = () => {
      const width = target?.getBoundingClientRect().width || window.innerWidth;
      setLayout(layoutFor(width));
    };
    measure();
    window.addEventListener("resize", measure);
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    if (target) observer?.observe(target);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [container]);
  useLayoutEffect(() => setOpen(false), [layout]);

  const primary = (
    <>
      {pagination && (
        <div className="document-viewer-tool-group document-viewer-pagination">
          <button
            type="button"
            className="document-viewer-icon"
            title={pagination.previousLabel}
            aria-label={pagination.previousLabel}
            disabled={
              pagination.disabled ||
              pagination.previousDisabled ||
              pagination.page <= 1
            }
            onClick={() => pagination.onChange(pagination.page - 1)}
          >
            <ChevronLeft size={17} aria-hidden="true" />
          </button>
          <label>
            <span className="sr-only">{pagination.inputLabel}</span>
            <input
              aria-label={pagination.inputLabel}
              title={pagination.inputLabel}
              type="number"
              min={1}
              max={pagination.total ?? 1}
              value={pagination.page}
              disabled={pagination.disabled}
              onChange={(event) => {
                if (event.currentTarget.value)
                  pagination.onChange(event.currentTarget.valueAsNumber);
              }}
            />
          </label>
          <span className="document-viewer-page-total">
            / {pagination.total ?? "—"}
          </span>
          <button
            type="button"
            className="document-viewer-icon"
            title={pagination.nextLabel}
            aria-label={pagination.nextLabel}
            disabled={
              pagination.disabled ||
              pagination.nextDisabled ||
              (pagination.total !== null && pagination.page >= pagination.total)
            }
            onClick={() => pagination.onChange(pagination.page + 1)}
          >
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>
      )}
      {zoom && (
        <div className="document-viewer-tool-group document-viewer-zoom">
          <button
            type="button"
            className="document-viewer-icon"
            title={zoom.outLabel}
            aria-label={zoom.outLabel}
            disabled={zoom.outDisabled}
            onClick={zoom.onZoomOut}
          >
            <Minus size={17} aria-hidden="true" />
          </button>
          <output aria-label={zoom.label} title={zoom.label}>
            {zoom.percent}%
          </output>
          <button
            type="button"
            className="document-viewer-icon"
            title={zoom.inLabel}
            aria-label={zoom.inLabel}
            disabled={zoom.inDisabled}
            onClick={zoom.onZoomIn}
          >
            <Plus size={17} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
  const secondary = (
    <div className="document-viewer-tool-group document-viewer-fit-tools">
      {actions.map(
        ({
          icon: Icon,
          label: actionLabel,
          onClick,
          pressed,
          disabled,
          closeMenu,
        }) => (
          <button
            key={actionLabel}
            type="button"
            className="document-viewer-icon"
            title={actionLabel}
            aria-label={actionLabel}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={() => {
              if (closeMenu) setOpen(false);
              onClick();
            }}
          >
            <Icon size={17} aria-hidden="true" />
            <span className="document-viewer-menu-label">{actionLabel}</span>
          </button>
        ),
      )}
      {extras}
    </div>
  );
  const overflow =
    layout === "mobile" ||
    (layout === "tablet" && (actions.length > 0 || !!extras));
  const toolbar = (
    <div
      className="document-viewer-toolbar"
      ref={root}
      role="toolbar"
      aria-label={label}
      data-layout={layout}
    >
      {layout !== "mobile" && primary}
      {layout === "desktop" && secondary}
      {layout !== "mobile" && trailingActions && (
        <div className="document-viewer-tool-group document-viewer-trailing">
          {trailingActions}
        </div>
      )}
      {overflow && (
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              className="document-viewer-icon document-viewer-more"
              title="Công cụ xem tài liệu"
              aria-label="Công cụ xem tài liệu"
            >
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              className="document-viewer-tools-menu"
              aria-label="Công cụ xem tài liệu"
              align="end"
              side="bottom"
              sideOffset={10}
              collisionPadding={12}
              onCloseAutoFocus={(event) => {
                const active = document.activeElement;
                const header = root.current?.closest(".document-viewer-header");
                // A reader action may receive focus before Radix finishes closing
                // More. Preserve deliberate header actions, never temporary focus
                // guards outside the reader while its parent focus trap resumes.
                if (
                  active instanceof HTMLElement &&
                  active.closest(
                    ".document-search-panel,.reader-progress-panel",
                  )
                ) {
                  event.preventDefault();
                  return;
                }
                if (
                  active instanceof HTMLElement &&
                  active.isConnected &&
                  header?.contains(active) &&
                  !active.hasAttribute("data-radix-focus-guard") &&
                  active !==
                    root.current?.querySelector(".document-viewer-more")
                ) {
                  event.preventDefault();
                }
              }}
            >
              <div className="document-viewer-menu-heading">
                <strong>Công cụ xem tài liệu</strong>
                <Popover.Close asChild>
                  <button
                    type="button"
                    className="document-viewer-icon"
                    aria-label="Đóng công cụ xem tài liệu"
                    title="Đóng công cụ xem tài liệu"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </Popover.Close>
              </div>
              {layout === "mobile" && (
                <div className="document-viewer-menu-primary">{primary}</div>
              )}
              {secondary}
              {layout === "mobile" && trailingActions && (
                <div className="document-viewer-menu-trailing">
                  {trailingActions}
                </div>
              )}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
  return container ? createPortal(toolbar, container) : toolbar;
}
