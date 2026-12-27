import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ChatStage } from "../api/chatStream";
import { ReplyProgress } from "./ReplyProgress";
import { ArrowDown, UserRound } from "lucide-react";
import { BrandLogo } from "./icons/BrandLogo";
import { CitationIcon, RerankIcon } from "./icons/TopicIcons";
import type { Message } from "../types/domain";
import { AnswerContent } from "./AnswerContent";
import { SourceList } from "./SourceList";
import { CopyAnswerButton } from "./CopyAnswerButton";
import { AnswerFeedback } from "./AnswerFeedback";
import { Button } from "./ui/Button";
import "./message-scroll.css";

const FOLLOW_DISTANCE_PX = 80;

function isNearBottom(container: HTMLDivElement): boolean {
  return (
    container.scrollHeight - container.clientHeight - container.scrollTop <=
    FOLLOW_DISTANCE_PX
  );
}

const EVIDENCE = ".answer-citation[data-chunk-id], .source-card[data-chunk-id]";

/** Light up a citation and its source card together (no scrolling, no state). */
function setEvidenceLink(target: EventTarget, linked: boolean) {
  if (!(target instanceof Element)) return;
  const origin = target.closest<HTMLElement>(EVIDENCE);
  const chunk = origin?.dataset.chunkId;
  const message = origin?.closest(".message");
  if (!chunk || !message) return;
  message
    .querySelectorAll<HTMLElement>(EVIDENCE)
    .forEach((element) =>
      element.classList.toggle(
        "is-evidence-linked",
        linked && element.dataset.chunkId === chunk,
      ),
    );
}
const linkEvidence = (event: { target: EventTarget }) =>
  setEvidenceLink(event.target, true);
const unlinkEvidence = (event: { target: EventTarget }) =>
  setEvidenceLink(event.target, false);

/** Follow new text only while the reader is at the end of the conversation. */
export function MessageList({
  messages,
  pendingQuestion,
  pendingSummary = false,
  pendingText = "",
  pendingStatus,
  pendingStage,
  pendingSourceCount,
  freshIds,
}: {
  messages: Message[];
  pendingQuestion: string;
  pendingSummary?: boolean;
  pendingText?: string;
  pendingStatus?: string;
  pendingStage?: ChatStage;
  pendingSourceCount?: number;
  freshIds?: ReadonlySet<string>;
}) {
  const list = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const listId = useId();
  const syncContent = useCallback(() => {
    const container = list.current;
    if (!container) return;
    if (following.current) {
      // Scroll the chat itself; scrolling a sentinel can also move the page.
      container.scrollTop = Math.max(
        0,
        container.scrollHeight - container.clientHeight,
      );
    }
    setShowJump(!isNearBottom(container));
  }, []);

  useLayoutEffect(syncContent, [
    messages,
    pendingQuestion,
    pendingText,
    pendingStatus,
    syncContent,
  ]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncContent);
    if (list.current) observer.observe(list.current);
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, [syncContent]);

  return (
    <div className="message-scroll-region">
      <div
        ref={list}
        id={listId}
        className="message-list"
        role="log"
        aria-label="Nội dung hội thoại"
        aria-live="polite"
        tabIndex={0}
        onScroll={(event) => {
          following.current = isNearBottom(event.currentTarget);
          setShowJump(!following.current);
        }}
        onWheel={(event) => {
          if (event.deltaY < 0) following.current = false;
        }}
        onTouchStart={() => {
          following.current = false;
        }}
        onKeyDown={(event) => {
          if (["ArrowUp", "PageUp", "Home"].includes(event.key)) {
            following.current = false;
          }
        }}
        onPointerOver={linkEvidence}
        onPointerOut={unlinkEvidence}
        onFocus={linkEvidence}
        onBlur={unlinkEvidence}
        onClickCapture={(event) => {
          // Inspecting or expanding evidence is a deliberate reading action.
          if (
            event.target instanceof Element &&
            event.target.closest("summary, button, a")
          ) {
            following.current = false;
          }
        }}
      >
        <div ref={content} className="message-list-content">
          {messages.map((message) => (
            <article
              key={message.id}
              className={`message message-${message.role.toLowerCase()}${freshIds?.has(message.id) ? " message-fresh" : ""}`}
            >
              <span
                className={`message-avatar ${message.role === "ASSISTANT" ? "assistant message-avatar-logo" : ""}`}
              >
                {message.role === "ASSISTANT" ? (
                  <BrandLogo size={30} />
                ) : (
                  <UserRound size={17} />
                )}
              </span>
              <div className="message-body">
                <p className="message-author">
                  {message.role === "ASSISTANT" ? "Smart Learning RAG" : "Bạn"}
                </p>
                <>
                  {message.role === "ASSISTANT" ? (
                    <AnswerContent
                      content={message.content}
                      sources={message.sources}
                    />
                  ) : (
                    <div className="message-text">{message.content}</div>
                  )}
                </>
                {message.role === "ASSISTANT" && (
                  <div className="answer-actions">
                    <CopyAnswerButton
                      content={message.content}
                      sources={message.sources}
                    />
                    <AnswerFeedback message={message} />
                  </div>
                )}
                {message.role === "ASSISTANT" && message.sources.length > 0 && (
                  <section
                    className="message-sources"
                    aria-label={
                      message.evidence_status === "CITED"
                        ? "Nguồn được trích dẫn"
                        : "Tài liệu được truy xuất"
                    }
                  >
                    <h3 className="message-sources-title ti-host">
                      {message.evidence_status === "CITED" ? (
                        <CitationIcon size={16} />
                      ) : (
                        <RerankIcon size={16} />
                      )}
                      {message.evidence_status === "CITED"
                        ? "Nguồn được trích dẫn"
                        : "Tài liệu được truy xuất"}
                    </h3>
                    <p className="source-score-note">
                      {message.evidence_status === "CITED"
                        ? "Câu trả lời có trích dẫn các nguồn này; trích dẫn không tự xác nhận tính đúng đắn của nội dung. Hãy mở nguồn để kiểm chứng."
                        : "Các đoạn tài liệu được truy xuất làm ngữ cảnh; chưa xác nhận câu trả lời trích dẫn trực tiếp các nguồn này."}
                    </p>
                    <SourceList sources={message.sources} />
                  </section>
                )}
              </div>
            </article>
          ))}
          {pendingQuestion && (
            <>
              <article className="message message-user">
                <span className="message-avatar">
                  <UserRound size={17} />
                </span>
                <div className="message-body">
                  <p className="message-author">Bạn</p>
                  <div className="message-text">{pendingQuestion}</div>
                </div>
              </article>
              <div className="message">
                <span className="message-avatar assistant message-avatar-logo">
                  <BrandLogo size={30} live />
                </span>
                <div className="message-body">
                  {!pendingSummary && (
                    <ReplyProgress
                      stage={pendingStage}
                      sourceCount={pendingSourceCount}
                    />
                  )}
                  <p
                    className="muted text-sm pt-1.5 flex items-center gap-2"
                    role="status"
                  >
                    <span className="streaming-pulse-dot" aria-hidden="true" />
                    <span>
                      {pendingStatus ??
                        (pendingSummary
                          ? "Đang tổng hợp nội dung tài liệu trong phạm vi hội thoại…"
                          : "Đang gửi câu hỏi và chờ câu trả lời…")}
                    </span>
                  </p>
                  {pendingText && (
                    <>
                      <p className="muted text-xs mt-2">
                        Bản tạm · Chưa hoàn tất kiểm tra trích dẫn và lưu hội
                        thoại.
                      </p>
                      <div className="message-text streaming-draft mt-2">
                        {pendingText}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      {showJump && (
        <Button
          variant="outline"
          className="message-jump-latest"
          aria-controls={listId}
          onClick={() => {
            following.current = true;
            syncContent();
            list.current?.focus({ preventScroll: true });
          }}
        >
          <ArrowDown size={16} aria-hidden="true" />
          Xuống tin mới
        </Button>
      )}
    </div>
  );
}
