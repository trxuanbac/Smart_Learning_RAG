import * as Popover from "@radix-ui/react-popover";
import { Info, X } from "lucide-react";
import { Button } from "./ui/Button";

/** Keep preview limits available without taking a permanent row from the document. */
export function WordPreviewInformation({ note }: { note: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          aria-label="Thông tin bản xem Word"
          title="Thông tin bản xem Word"
        >
          <Info size={16} aria-hidden="true" />
          <span className="document-viewer-menu-label">
            Thông tin bản xem Word
          </span>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="word-document-info-content"
          aria-label="Thông tin bản xem Word"
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={16}
        >
          <div className="word-document-info-heading">
            <strong>Thông tin bản xem Word</strong>
            <Popover.Close asChild>
              <button
                type="button"
                className="icon-button"
                aria-label="Đóng thông tin bản xem Word"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </Popover.Close>
          </div>
          <p>{note}</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
