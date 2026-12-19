import { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Download, Printer } from "lucide-react";
import { studySetApi, type StudySet } from "../../api/learningApi";
import { Button } from "../ui/Button";
import { ErrorNotice } from "../ui/Feedback";
import { saveBlob } from "../../utils/format";

/** Word files for the class and printable (PDF) pages, with or without answers. */
export function StudySetExportMenu({
  set,
  compact = false,
}: {
  set: StudySet;
  /** Icon-only trigger, for rows that already hold several actions. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function word(answers: boolean) {
    setPending(true);
    setError("");
    try {
      const blob = await studySetApi.exportWord(set.id, answers);
      saveBlob(blob, `${set.title}${answers ? " - đáp án" : ""}.docx`);
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không tải được tệp Word.",
      );
    } finally {
      setPending(false);
    }
  }

  function print(answers: boolean) {
    window.open(
      `/lecturer/study-sets/${set.id}/print${answers ? "?answers=1" : ""}`,
      "_blank",
      "noopener",
    );
    setOpen(false);
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => !pending && setOpen(value)}
    >
      <Popover.Trigger asChild>
        {compact ? (
          <button
            type="button"
            className="icon-button"
            aria-label={`Xuất ${set.title}`}
            title="Xuất Word hoặc in"
          >
            <Download size={15} aria-hidden="true" />
          </button>
        ) : (
          <Button variant="ghost" aria-label={`Xuất ${set.title}`}>
            <Download size={14} aria-hidden="true" /> Xuất
          </Button>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="z-50 w-64 max-w-[calc(100vw-2rem)] rounded-md border border-border bg-background p-2 shadow-lg"
          aria-label="Xuất bộ ôn tập"
        >
          <div className="flex flex-col gap-1">
            <Button
              variant="ghost"
              className="justify-start"
              disabled={pending}
              onClick={() => void word(false)}
            >
              <Download size={15} /> Word · đề cho học viên
            </Button>
            <Button
              variant="ghost"
              className="justify-start"
              disabled={pending}
              onClick={() => void word(true)}
            >
              <Download size={15} /> Word · có đáp án
            </Button>
            <Button
              variant="ghost"
              className="justify-start"
              disabled={pending}
              onClick={() => print(false)}
            >
              <Printer size={15} /> In / PDF · đề
            </Button>
            <Button
              variant="ghost"
              className="justify-start"
              disabled={pending}
              onClick={() => print(true)}
            >
              <Printer size={15} /> In / PDF · có đáp án
            </Button>
          </div>
          {pending && (
            <p className="muted text-xs p-2" role="status">
              Đang tạo tệp Word…
            </p>
          )}
          {error && <ErrorNotice message={error} />}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
