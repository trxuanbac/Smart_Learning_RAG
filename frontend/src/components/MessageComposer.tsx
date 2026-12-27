import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { FormEvent, KeyboardEvent, RefObject } from "react";
import { ArrowUp, Square } from "lucide-react";
import { Button } from "./ui/Button";
export const DOCUMENT_SUMMARY_QUESTION = "Tóm tắt nội dung chính của tài liệu.";

export function MessageComposer({
  pending,
  scopeLabel,
  onSend,
  onStop,
  retryQuestion,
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
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const setTextareaRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      textareaRef.current = node;
      if (inputRef) {
        inputRef.current = node;
      }
    },
    [inputRef],
  );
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
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    const maxHeight = 180;
    const nextHeight = Math.min(Math.max(el.scrollHeight, 36), maxHeight);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [question]);
  const questionId = useId();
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
      <form
        className="composer"
        aria-busy={pending}
        onSubmit={(event) => void submit(event)}
      >
        <label className="sr-only" htmlFor={questionId}>
          Câu hỏi của bạn
        </label>
        <textarea
          ref={setTextareaRef}
          id={questionId}
          aria-describedby={hintId}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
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
        {scopeLabel && <span>Phạm vi: {scopeLabel} · </span>}
        Enter để gửi · Shift + Enter để xuống dòng · Kiểm chứng câu trả lời qua
        nguồn tham khảo
      </p>
    </div>
  );
}
