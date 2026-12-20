import * as Popover from "@radix-ui/react-popover";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { conversationApi } from "../api/conversationApi";
import type {
  AnswerFeedbackInput,
  AnswerFeedbackReason,
  Message,
} from "../types/domain";
import { Button } from "./ui/Button";
import "./answer-feedback.css";
import { PaperSelect } from "./ui/PaperSelect";

const reasons: { value: AnswerFeedbackReason; label: string }[] = [
  { value: "INCORRECT", label: "Nội dung chưa chính xác" },
  { value: "MISSING_CONTEXT", label: "Thiếu thông tin cần thiết" },
  { value: "WRONG_SOURCES", label: "Nguồn trích dẫn chưa phù hợp" },
  { value: "UNCLEAR", label: "Diễn đạt khó hiểu" },
  { value: "OTHER", label: "Vấn đề khác" },
];

/** One private owner opinion per saved answer; nothing is submitted before confirmation. */
export function AnswerFeedback({ message }: { message: Message }) {
  const [saved, setSaved] = useState(message);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<AnswerFeedbackReason | "">("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const id = useId();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    setSaved(message);
    // A refreshed message is authoritative; unrelated list rerenders keep the local save.
  }, [
    message.id,
    message.feedback_rating,
    message.feedback_reason,
    message.feedback_note,
    message.feedback_updated_at,
  ]);

  const rating = saved.feedback_rating;
  function changeOpen(value: boolean) {
    if (pending) return;
    if (value) {
      setReason(saved.feedback_reason ?? "");
      setNote(saved.feedback_note ?? "");
      setError("");
    }
    setOpen(value);
  }

  async function submit(data: AnswerFeedbackInput | null) {
    if (pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = data
        ? await conversationApi.saveFeedback(
            message.conversation_id,
            message.id,
            data,
          )
        : await conversationApi.deleteFeedback(
            message.conversation_id,
            message.id,
          );
      if (!mounted.current) return;
      setSaved(
        result ?? {
          ...message,
          feedback_rating: null,
          feedback_reason: null,
          feedback_note: null,
          feedback_updated_at: null,
        },
      );
      setNotice(data ? "Đã lưu phản hồi." : "Đã gỡ phản hồi.");
      setOpen(false);
    } catch (failure) {
      if (mounted.current)
        setError(
          failure instanceof Error
            ? failure.message
            : "Không thể lưu phản hồi. Vui lòng thử lại.",
        );
    } finally {
      if (mounted.current) setPending(false);
    }
  }

  function negative(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit({
      rating: "UNHELPFUL",
      ...(reason ? { reason } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  }

  return (
    <div
      className="answer-feedback"
      role="group"
      aria-label="Phản hồi câu trả lời"
      aria-busy={pending}
    >
      <Button
        variant="ghost"
        className="answer-feedback-icon"
        aria-label="Câu trả lời hữu ích"
        title={
          rating === "HELPFUL" ? "Gỡ phản hồi hữu ích" : "Câu trả lời hữu ích"
        }
        aria-pressed={rating === "HELPFUL"}
        disabled={pending}
        onClick={() =>
          void submit(rating === "HELPFUL" ? null : { rating: "HELPFUL" })
        }
      >
        <ThumbsUp size={16} aria-hidden="true" />
      </Button>
      <Popover.Root open={open} onOpenChange={changeOpen}>
        <Popover.Trigger asChild>
          <Button
            variant="ghost"
            className="answer-feedback-icon"
            aria-label="Câu trả lời chưa hữu ích"
            title={
              rating === "UNHELPFUL"
                ? "Chỉnh sửa phản hồi"
                : "Câu trả lời chưa hữu ích"
            }
            aria-pressed={rating === "UNHELPFUL"}
            disabled={pending}
          >
            <ThumbsDown size={16} aria-hidden="true" />
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="answer-feedback-panel"
            side="top"
            align="start"
            sideOffset={8}
            collisionPadding={16}
            aria-label="Góp ý câu trả lời"
            onEscapeKeyDown={(event) => {
              if (pending) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (pending) event.preventDefault();
            }}
          >
            <form onSubmit={negative}>
              <h3>Điều gì cần cải thiện?</h3>
              <p className="answer-feedback-hint">
                Bạn có thể thêm chi tiết hoặc chỉ gửi phản hồi.
              </p>
              <label htmlFor={`${id}-reason`}>Điểm cần cải thiện</label>
              <PaperSelect
                id={`${id}-reason`}
                value={reason}
                disabled={pending}
                onChange={(event) =>
                  setReason(event.target.value as AnswerFeedbackReason | "")
                }
              >
                <option value="">Chọn lý do (không bắt buộc)</option>
                {reasons.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </PaperSelect>
              <label htmlFor={`${id}-note`}>Góp ý thêm (không bắt buộc)</label>
              <textarea
                id={`${id}-note`}
                rows={3}
                maxLength={1000}
                value={note}
                disabled={pending}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Chia sẻ điều bạn muốn cải thiện…"
              />
              <span className="answer-feedback-count">
                {note.length} / 1000
              </span>
              {error && (
                <p role="alert" className="answer-feedback-error">
                  {error}
                </p>
              )}
              <div className="answer-feedback-footer">
                {rating && (
                  <Button
                    variant="ghost"
                    disabled={pending}
                    onClick={() => void submit(null)}
                  >
                    Gỡ phản hồi
                  </Button>
                )}
                <div>
                  <Button
                    variant="ghost"
                    disabled={pending}
                    onClick={() => changeOpen(false)}
                  >
                    Hủy
                  </Button>
                  <Button type="submit" disabled={pending}>
                    {pending
                      ? "Đang lưu…"
                      : rating === "UNHELPFUL"
                        ? "Lưu thay đổi"
                        : "Gửi phản hồi"}
                  </Button>
                </div>
              </div>
            </form>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {(pending || notice) && (
        <span className="sr-only" role="status">
          {pending ? "Đang lưu phản hồi…" : notice}
        </span>
      )}
      {!open && error && (
        <p role="alert" className="answer-feedback-error">
          {error}
        </p>
      )}
    </div>
  );
}
