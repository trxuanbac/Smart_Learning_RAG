import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, RefObject } from "react";
import { ArrowUp, Sparkles, Square } from "lucide-react";
import { Button } from "./ui/Button";
import { SummaryRangeControls } from "./SummaryRangeControls";
export const DOCUMENT_SUMMARY_QUESTION = "Tóm tắt nội dung chính của tài liệu.";

export function MessageComposer({
  pending,
  onSend,
  onStop,
  retryQuestion,
  scopeLabel = "Hội thoại hiện tại",
  value,
  onChange,
  inputRef,
}: {
  pending: boolean;
  scopeLabel?: string;
  onSend: (question: string) => Promise<void>;
  onStop?: () => void;
  retryQuestion?: string;
  value?: string;
  onChange?: (question: string) => void;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const [localQuestion, setLocalQuestion] = useState("");
  const question = value ?? localQuestion;
  const latestQuestion = useRef(question);
  latestQuestion.current = question;
  const mounted = useRef(true);
  const setQuestion = useCallback(
    (next: string) => {
      setLocalQuestion(next);
      onChange?.(next);
    },
    [onChange],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (retryQuestion && !latestQuestion.current.trim())
      setQuestion(retryQuestion);
  }, [retryQuestion, setQuestion]);
  const questionId = useId();
  const scopeId = useId();
  const hintId = useId();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || pending) return;
    try {
      await onSend(question.trim());
      if (mounted.current) setQuestion("");
    } catch {
      /* Keep the question so the user can retry; parent displays the error. */
    }
  }
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }
  return (
    <div className="composer-wrap">
      <div className="composer-summary">
        <div className="composer-toolbar-row">
          <div className="composer-toolbar-left">
            <Button
              variant="ghost"
              disabled={pending}
              aria-describedby={scopeId}
              onClick={() =>
                void onSend(DOCUMENT_SUMMARY_QUESTION).catch(() => undefined)
              }
            >
              <Sparkles size={13} aria-hidden="true" />
              Tóm tắt tài liệu
            </Button>
            <SummaryRangeControls pending={pending} onSend={onSend} />
          </div>
        </div>
        <p id={scopeId} className="composer-scope-caption">
          Phạm vi: {scopeLabel}. Tóm tắt chỉ bao gồm văn bản đã được lập chỉ
          mục. Nội dung ảnh chưa nhận dạng có thể còn thiếu.
        </p>
      </div>
      <form
        className="composer"
        aria-busy={pending}
        onSubmit={(event) => void submit(event)}
      >
        <label className="sr-only" htmlFor={questionId}>
          Câu hỏi của bạn
        </label>
        <textarea
          ref={inputRef}
          id={questionId}
          aria-describedby={`${scopeId} ${hintId}`}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          maxLength={10000}
          placeholder="Đặt câu hỏi cụ thể về nội dung tài liệu…"
          disabled={pending}
        />
        {pending && onStop ? (
          <Button variant="outline" className="composer-stop" onClick={onStop}>
            <Square size={11} aria-hidden="true" />
            Dừng trả lời
          </Button>
        ) : (
          <Button
            type="submit"
            disabled={pending || !question.trim()}
            aria-label="Gửi câu hỏi"
          >
            <ArrowUp size={18} />
          </Button>
        )}
      </form>
      <p id={hintId} className="composer-note">
        Enter để gửi · Shift + Enter để xuống dòng · Kiểm chứng câu trả lời qua
        nguồn tham khảo
      </p>
    </div>
  );
}

