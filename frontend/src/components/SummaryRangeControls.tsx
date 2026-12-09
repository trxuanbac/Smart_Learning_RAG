import { useId, useState } from "react";
import { Button } from "./ui/Button";

/** Positions are physical PDF pages or extracted Word text segments. */
export function SummaryRangeControls({
  pending,
  onSend,
}: {
  pending: boolean;
  onSend: (question: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("1");
  const [end, setEnd] = useState("5");
  const [error, setError] = useState("");
  const id = useId();
  async function summarize(): Promise<void> {
    const first = Number(start),
      last = Number(end);
    if (
      !Number.isSafeInteger(first) ||
      !Number.isSafeInteger(last) ||
      first < 1 ||
      last < 1
    ) {
      setError("Vị trí phải là số nguyên từ 1.");
      return;
    }
    if (last < first) {
      setError("Vị trí kết thúc phải lớn hơn hoặc bằng vị trí bắt đầu.");
      return;
    }
    setError("");
    try {
      await onSend(`Tóm tắt tài liệu từ vị trí ${first} đến vị trí ${last}.`);
    } catch {
      /* The chat owns the retryable provider/coverage error. */
    }
  }
  return (
    <div>
      <Button
        variant="ghost"
        disabled={pending}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        Chọn phạm vi để tóm tắt
      </Button>
      {open && (
        <div className="summary-range">
          <label htmlFor={`${id}-start`}>
            Từ vị trí{" "}
            <input
              id={`${id}-start`}
              type="number"
              min={1}
              step={1}
              value={start}
              disabled={pending}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label htmlFor={`${id}-end`}>
            Đến vị trí{" "}
            <input
              id={`${id}-end`}
              type="number"
              min={1}
              step={1}
              value={end}
              disabled={pending}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => void summarize()}
            aria-label="Tóm tắt các vị trí đã chọn"
          >
            Tóm tắt phạm vi
          </Button>
          <p className="muted text-xs">
            PDF dùng số trang; Word dùng số đoạn trong trình đọc nguồn. Phạm vi
            áp dụng cho từng tài liệu trong hội thoại.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
