import * as Popover from "@radix-ui/react-popover";
import {
  Download,
  Info,
  MoreHorizontal,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import type { Document } from "../../types/domain";
import { Button } from "../ui/Button";

export interface AdminDocumentActions {
  onDetails: (document: Document, trigger?: HTMLElement) => void;
  onDownload: (document: Document) => void;
  onRetry: (document: Document, trigger?: HTMLElement) => void;
  onDelete: (document: Document, trigger?: HTMLElement) => void;
  pendingId?: string;
}

export function DocumentActionsMenu({
  document,
  actions,
}: {
  document: Document;
  actions: AdminDocumentActions;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const openingDetails = useRef(false);
  const pending = !!actions.pendingId;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          ref={trigger}
          type="button"
          className="icon-button admin-doc-menu-trigger"
          aria-label={`Thao tác tài liệu ${document.file_name}`}
        >
          <MoreHorizontal size={18} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="admin-doc-menu"
          align="end"
          sideOffset={6}
          aria-label={`Thao tác cho ${document.file_name}`}
          onCloseAutoFocus={(event) => {
            if (openingDetails.current) {
              event.preventDefault();
              openingDetails.current = false;
            }
          }}
        >
          <Button
            variant="ghost"
            className="admin-doc-menu-item"
            onClick={() => {
              openingDetails.current = true;
              setOpen(false);
              actions.onDetails(document, trigger.current ?? undefined);
            }}
          >
            <Info size={16} aria-hidden="true" />
            Xem chi tiết
          </Button>
          <Button
            variant="ghost"
            className="admin-doc-menu-item"
            disabled={pending}
            onClick={() => {
              setOpen(false);
              actions.onDownload(document);
            }}
          >
            <Download size={16} aria-hidden="true" />
            Tải tệp gốc
          </Button>
          {document.processing_status === "FAILED" && (
            <Button
              variant="ghost"
              className="admin-doc-menu-item"
              disabled={pending}
              onClick={() => {
                openingDetails.current = true;
                setOpen(false);
                actions.onRetry(document, trigger.current ?? undefined);
              }}
            >
              <RefreshCw size={16} aria-hidden="true" />
              Thử xử lý lại
            </Button>
          )}
          <Button
            variant="ghost"
            className="admin-doc-menu-item admin-doc-menu-item-danger"
            disabled={pending}
            onClick={() => {
              openingDetails.current = true;
              setOpen(false);
              actions.onDelete(document, trigger.current ?? undefined);
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
            Xóa tài liệu
          </Button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
