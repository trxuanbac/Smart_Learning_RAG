import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ChevronLeft,
  GraduationCap,
  Pin,
  Plus,
} from "lucide-react";
import { conversationApi } from "../api/conversationApi";
import { CitationIcon } from "../components/icons/TopicIcons";
import { useAuth } from "../contexts/AuthContext";
import { useWorkspaceAnswerLanguage } from "../contexts/AnswerLanguageContext";
import { useAsync } from "../hooks/useAsync";
import { useChatReply } from "../hooks/useChatReply";
import { useConversationDraft } from "../hooks/useConversationDraft";
import { roleHome } from "../utils/roles";
import { scopeLabel } from "../components/DocumentStatus";
import {
  MessageComposer,
  DOCUMENT_SUMMARY_QUESTION,
} from "../components/MessageComposer";
import { MessageList } from "../components/MessageList";
import { Button } from "../components/ui/Button";
import { ErrorNotice, Loading } from "../components/ui/Feedback";
import { ChatEvidenceWorkspace } from "../components/ChatEvidenceWorkspace";
import { ConversationActions } from "../components/ConversationActions";
import { NotebookProvider } from "../components/learning/NotebookContext";
import { teachingApi } from "../api/learningApi";
import { StudyQuizStudio } from "../components/StudyQuizStudio";
import type { MessageSource } from "../types/domain";
import "../components/chat-interface.css";
import "../components/chat-notebook.css";
import { PaperSelect } from "../components/ui/PaperSelect";
export function ChatPage() {
  const { conversationId } = useParams();
  return conversationId ? (
    <ChatWorkspace key={conversationId} conversationId={conversationId} />
  ) : null;
}
function ChatWorkspace({ conversationId }: { conversationId: string }) {
  const { currentUser } = useAuth();
  const base = roleHome[currentUser!.role];
  const navigate = useNavigate();
  const draft = useConversationDraft(currentUser!.id, conversationId);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const { answerLanguage, setLanguageLocked } = useWorkspaceAnswerLanguage();
  const [quizOpen, setQuizOpen] = useState(false);
  const quizLabel = quizOpen ? "Quay lại hỏi đáp" : "Trắc nghiệm & Thẻ nhớ";
  const [quizSources, setQuizSources] = useState<MessageSource[]>([]);
  const conversation = useAsync(
    () => conversationApi.get(conversationId),
    [conversationId],
  );
  const list = useAsync(() => conversationApi.list());
  const subjectId = conversation.data?.subject_id ?? null;
  // Questions the subject's lecturer pinned lead the starter suggestions.
  const pinned = useAsync(
    () =>
      subjectId
        ? teachingApi.pinned(subjectId).catch(() => [])
        : Promise.resolve([]),
    [subjectId],
  );
  const pinnedQuestions = (pinned.data ?? []).map((row) => row.text);
  const reply = useChatReply(
    conversationId,
    conversation.data?.messages,
    list.reload,
    answerLanguage,
  );
  const {
    messages,
    pendingQuestion,
    pendingText,
    pendingStatus,
    pendingStage,
    freshMessageIds,
    error,
  } = reply;
  useEffect(() => {
    setLanguageLocked(reply.pending);
    return () => setLanguageLocked(false);
  }, [reply.pending, setLanguageLocked]);
  const quickSources = useMemo(() => {
    const pool =
      quizOpen && quizSources.length
        ? quizSources
        : ([...messages]
            .reverse()
            .find((m) => m.role === "ASSISTANT" && m.sources.length > 0)
            ?.sources ?? []);
    const seen = new Set<string>();
    return pool.filter((item) => {
      const key = `${item.document_id}:${item.page_number}:${item.chunk_id ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [messages, quizOpen, quizSources]);
  const sourcedMessageIds = useMemo(
    () =>
      messages
        .filter((m) => m.role === "ASSISTANT" && m.sources.length > 0)
        .map((m) => m.id),
    [messages],
  );
  return (
    <NotebookProvider messageIds={sourcedMessageIds}>
      <ChatEvidenceWorkspace quickSources={quickSources}>
        <section className="chat-workspace">
          <aside className="conversation-sidebar">
            <div className="conversation-sidebar-header">
              <Link
                to={`${base}/conversations`}
                className="text-sm font-semibold flex gap-2 items-center"
              >
                <ChevronLeft size={16} />
                Hội thoại
              </Link>
              <Link
                to={`${base}/ask`}
                className="icon-button"
                aria-label="Hội thoại mới"
              >
                <Plus size={17} />
              </Link>
            </div>
            {list.loading ? (
              <Loading />
            ) : list.error ? (
              <ErrorNotice message={list.error} retry={list.reload} />
            ) : list.data?.length ? (
              <nav aria-label="Danh sách hội thoại">
                {list.data?.map((item) => (
                  <NavLink
                    key={item.id}
                    to={`${base}/conversations/${item.id}`}
                    className={({ isActive }) =>
                      `conversation-nav ${isActive ? "active" : ""}`
                    }
                  >
                    <p>{item.title}</p>
                    <span>{scopeLabel[item.scope]}</span>
                  </NavLink>
                ))}
              </nav>
            ) : (
              <p className="muted text-xs p-4">
                Hội thoại đã lưu sẽ xuất hiện tại đây. Chọn dấu + để bắt đầu hội
                thoại mới.
              </p>
            )}
          </aside>
          <div className="chat-main">
            {conversation.loading ? (
              <Loading />
            ) : conversation.error ? (
              <ErrorNotice
                message={conversation.error}
                retry={conversation.reload}
              />
            ) : (
              conversation.data && (
                <>
                  <header className="chat-header">
                    <Link
                      to={`${base}/conversations`}
                      className="icon-button chat-mobile-action"
                      aria-label="Xem lịch sử hội thoại"
                    >
                      <ChevronLeft size={18} />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <h1 title={conversation.data.title}>
                        {conversation.data.title}
                      </h1>
                      <p className="muted text-xs mt-1">
                        {scopeLabel[conversation.data.scope]} ·{" "}
                        {answerLanguage === "en"
                          ? "Trả lời bằng tiếng Anh (English)"
                          : "Trả lời bằng tiếng Việt"}
                      </p>
                    </div>
                    <Button
                      variant={quizOpen ? "primary" : "outline"}
                      className="chat-quiz-toggle"
                      disabled={reply.pending}
                      aria-label={quizLabel}
                      aria-pressed={quizOpen}
                      onClick={() => setQuizOpen((open) => !open)}
                    >
                      <GraduationCap size={14} aria-hidden="true" />
                      <span className="chat-quiz-label">{quizLabel}</span>
                    </Button>
                    {!reply.pending && (
                      <ConversationActions
                        conversation={conversation.data}
                        onRenamed={() => {
                          conversation.reload();
                          list.reload();
                        }}
                      />
                    )}
                    {messages.some(
                      (message) =>
                        message.role === "ASSISTANT" &&
                        message.sources.length > 0,
                    ) && (
                      <span className="badge chat-source-badge ti-host">
                        <CitationIcon size={14} />
                        <span>Có nguồn đối chiếu</span>
                      </span>
                    )}
                    <Link
                      to={`${base}/ask`}
                      className="icon-button chat-mobile-action"
                      aria-label="Hội thoại mới"
                    >
                      <Plus size={18} />
                    </Link>
                  </header>
                  <div className="mobile-conversation-toolbar">
                    <label className="mobile-conversations">
                      Chuyển hội thoại
                      <PaperSelect
                        value={conversationId}
                        disabled={list.loading || !!list.error}
                        onChange={(event) =>
                          navigate(
                            `${base}/conversations/${event.target.value}`,
                          )
                        }
                      >
                        {!list.data?.some(
                          (item) => item.id === conversationId,
                        ) && (
                          <option value={conversationId}>
                            {conversation.data.title}
                          </option>
                        )}
                        {list.data?.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.title}
                          </option>
                        ))}
                      </PaperSelect>
                    </label>
                    {list.error && (
                      <ErrorNotice message={list.error} retry={list.reload} />
                    )}
                  </div>
                  {quizOpen ? (
                    <StudyQuizStudio
                      conversationId={conversationId}
                      answerLanguage={answerLanguage}
                      onClose={() => setQuizOpen(false)}
                      onSourcesGenerated={setQuizSources}
                      subjectId={conversation.data?.subject_id}
                      role={currentUser!.role}
                    />
                  ) : (
                    <>
                      {messages.length || pendingQuestion ? (
                        <MessageList
                          messages={messages}
                          pendingQuestion={pendingQuestion}
                          pendingSummary={
                            pendingQuestion === DOCUMENT_SUMMARY_QUESTION ||
                            /^Tóm tắt nội dung chính của tài liệu từ trang \d+ đến trang \d+\.$/u.test(
                              pendingQuestion,
                            ) ||
                            /^Tóm tắt tài liệu từ vị trí \d+ đến vị trí \d+\.$/u.test(
                              pendingQuestion,
                            )
                          }
                          pendingText={pendingText}
                          pendingStatus={pendingStatus}
                          pendingStage={pendingStage}
                          freshIds={freshMessageIds}
                        />
                      ) : (
                        <div className="chat-empty">
                          <div className="chat-empty-content">
                            <div className="chat-empty-intro">
                              <h2>Bạn muốn tìm hiểu điều gì?</h2>
                              <p>
                                Hỏi về tài liệu đã chọn và mở trích dẫn để kiểm
                                chứng câu trả lời.
                              </p>
                            </div>
                            {pinnedQuestions.length > 0 && (
                              <p className="pinned-caption">
                                <Pin size={13} aria-hidden="true" />
                                Giảng viên gợi ý cho môn này
                              </p>
                            )}
                            <div className="question-suggestions">
                              {(pinnedQuestions.length
                                ? pinnedQuestions
                                : [
                                    "Giải thích các khái niệm quan trọng.",
                                    "So sánh hai khái niệm trong phạm vi đã chọn.",
                                    "Lập dàn ý ôn tập từ nội dung đã chọn.",
                                  ]
                              ).map((question) => (
                                <Button
                                  variant="outline"
                                  key={question}
                                  data-pinned={
                                    pinnedQuestions.length ? true : undefined
                                  }
                                  disabled={reply.pending}
                                  onClick={() => {
                                    const current = draft.value.trimEnd();
                                    if (!current.endsWith(question)) {
                                      draft.setValue(
                                        current
                                          ? `${current}\n\n${question}`
                                          : question,
                                      );
                                    }
                                    composerInput.current?.focus();
                                  }}
                                >
                                  <span>{question}</span>
                                  <ArrowDownLeft size={15} aria-hidden="true" />
                                </Button>
                              ))}
                            </div>
                            <p className="chat-suggestion-note">
                              Chọn gợi ý để sửa trong ô nhập trước khi gửi.
                            </p>
                          </div>
                        </div>
                      )}
                      {error && (
                        <div className="px-5 pb-3">
                          <ErrorNotice
                            message={error}
                            retry={
                              reply.needsHistory && !reply.checkingHistory
                                ? () => void reply.retryHistory()
                                : undefined
                            }
                          />
                        </div>
                      )}
                      {reply.checkingHistory && !pendingQuestion && (
                        <p className="muted text-sm px-5 pb-3" role="status">
                          Đang kiểm tra hội thoại đã lưu…
                        </p>
                      )}
                      <MessageComposer
                        pending={reply.pending}
                        onSend={reply.send}
                        onStop={reply.canStop ? reply.stop : undefined}
                        retryQuestion={reply.retryQuestion}
                        value={draft.value}
                        onChange={draft.setValue}
                        inputRef={composerInput}
                        scopeLabel={scopeLabel[conversation.data.scope]}
                      />
                    </>
                  )}
                </>
              )
            )}
          </div>
        </section>
      </ChatEvidenceWorkspace>
    </NotebookProvider>
  );
}
