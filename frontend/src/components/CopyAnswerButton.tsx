import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "./ui/Button";
import { sourceLocation } from "../utils/documentFormat";

type SourceLabel = { document_name: string; page_number: number };

/** Copy a saved answer with readable, server-provided document/page labels. */
export function CopyAnswerButton({
  content,
  sources,
}: {
  content: string;
  sources: readonly SourceLabel[];
}) {
  const [state, setState] = useState<"idle" | "pending" | "copied" | "error">(
    "idle",
  );
  async function copy(): Promise<void> {
    setState("pending");
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Clipboard unavailable");
      const labels = [
        ...new Set(
          sources.map(
            (source) =>
              `${source.document_name} — ${sourceLocation(source.document_name, source.page_number)}`,
          ),
        ),
      ];
      const text =
        content +
        (labels.length
          ? `\n\nNguồn tham khảo:\n${labels.map((label) => `- ${label}`).join("\n")}`
          : "");
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("error");
    }
  }
  return (
    <div className="answer-copy">
      <Button
        variant="ghost"
        disabled={state === "pending"}
        aria-label="Sao chép câu trả lời"
        onClick={() => void copy()}
      >
        {state === "copied" ? <Check size={14} /> : <Copy size={14} />}
        <span role={state === "copied" ? "status" : undefined}>
          {state === "copied" ? "Đã sao chép" : "Sao chép"}
        </span>
      </Button>
      {state === "error" && (
        <p role="alert" className="text-xs text-destructive">
          Không thể sao chép. Hãy chọn văn bản và sao chép thủ công.
        </p>
      )}
    </div>
  );
}
