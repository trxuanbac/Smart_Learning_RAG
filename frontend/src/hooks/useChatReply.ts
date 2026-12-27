import { useEffect, useRef, useState } from "react";
import { conversationApi } from "../api/conversationApi";
import type { ChatStage, ChatStageMeta } from "../api/chatStream";
import type { AnswerLanguage, Message } from "../types/domain";

function formatStageStatus(stage: ChatStage, sourceCount?: number): string {
  const prefix =
    sourceCount !== undefined && sourceCount > 0
      ? `Đã chọn ${sourceCount} đoạn trích · `
      : "";
  const labels: Record<ChatStage, string> = {
    retrieving: "Đang truy hồi tài liệu…",
    generating: `${prefix}Đang sinh câu trả lời…`,
    validating: `${prefix}Đang kiểm chứng trích dẫn…`,
    saving: "Đang lưu hội thoại…",
  };
  return labels[stage];
}

/** Owns reply cancellation, provisional output and recovery against saved history. */
export function useChatReply(
  conversationId: string,
  initialMessages: Message[] | undefined,
  onComplete: () => void,
  answerLanguage: AnswerLanguage = "vi",
) {
  const [appended, setAppended] = useState<Message[]>([]);
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [pendingText, setPendingText] = useState("");
  const [pendingStatus, setPendingStatus] = useState<string>();
  // The last pipeline stage the server actually reported (drives the stepper).
  const [pendingStage, setPendingStage] = useState<ChatStage>();
  const [pendingSourceCount, setPendingSourceCount] = useState<number>();
  const sourceCountRef = useRef<number | undefined>(undefined);
  const [retryQuestion, setRetryQuestion] = useState("");
  const [reconciledMessages, setReconciledMessages] = useState<Message[]>();
  const [checkingHistory, setCheckingHistory] = useState(false);
  const [needsHistory, setNeedsHistory] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      request.current?.abort();
    };
  }, []);
  async function reconcileHistory() {
    setCheckingHistory(true);
    try {
      const saved = await conversationApi.get(conversationId);
      if (active.current) {
        setReconciledMessages(saved.messages);
        setAppended([]);
        setNeedsHistory(false);
      }
    } catch (failure) {
      if (active.current) setNeedsHistory(true);
      throw failure;
    } finally {
      if (active.current) setCheckingHistory(false);
    }
  }
  async function retryHistory() {
    setError("");
    try {
      await reconcileHistory();
    } catch {
      if (active.current)
        setError(
          "Chưa tải lại được hội thoại. Hãy thử tải lại trước khi gửi câu hỏi.",
        );
    }
  }
  async function send(question: string) {
    if (request.current || needsHistory || checkingHistory)
      throw new Error("Hãy chờ kiểm tra hội thoại trước khi gửi câu hỏi.");
    const controller = new AbortController();
    // Capture the selection for this request, including its history recovery.
    const requestedLanguage = answerLanguage;
    request.current = controller;
    setPendingQuestion(question);
    setPendingText("");
    setPendingStatus(undefined);
    setPendingStage(undefined);
    setPendingSourceCount(undefined);
    sourceCountRef.current = undefined;
    setRetryQuestion("");
    setError("");
    try {
      const response = await conversationApi.sendStream(
        conversationId,
        question,
        {
          answerLanguage: requestedLanguage,
          signal: controller.signal,
          onMode: (mode) => {
            if (active.current && mode === "json")
              setPendingStatus("Đang tạo câu trả lời…");
          },
          onStatus: (stage: ChatStage, meta?: ChatStageMeta) => {
            if (meta?.sourceCount !== undefined) {
              sourceCountRef.current = meta.sourceCount;
            }
            if (active.current) {
              if (meta?.sourceCount !== undefined) {
                setPendingSourceCount(meta.sourceCount);
              }
              setPendingStatus(
                formatStageStatus(stage, sourceCountRef.current),
              );
              setPendingStage(stage);
            }
          },
          onDelta: (text) => {
            if (active.current) {
              setPendingText((previous) => previous + text);
              setPendingStatus(
                formatStageStatus("generating", sourceCountRef.current),
              );
              setPendingStage("generating");
            }
          },
        },
      );
      if (!active.current || controller.signal.aborted)
        throw new DOMException("Đã dừng trả lời.", "AbortError");
      setAppended((previous) => [
        ...previous,
        response.user_message,
        response.assistant_message,
      ]);
      onComplete();
    } catch (failure) {
      if (!active.current) throw failure;
      setRetryQuestion(question);
      setPendingText("");
      setPendingStatus("Đang kiểm tra hội thoại đã lưu…");
      let message = controller.signal.aborted
        ? "Đã dừng trả lời. Câu hỏi được giữ lại; hãy kiểm tra hội thoại trước khi gửi lại."
        : failure instanceof Error
          ? failure.message
          : "Không gửi được câu hỏi.";
      // A connection can fail after the server commits. Reload once instead of
      // adding provisional messages or automatically resubmitting the POST.
      try {
        await reconcileHistory();
      } catch {
        message +=
          " Chưa tải lại được hội thoại. Hãy thử tải lại trước khi gửi câu hỏi.";
      }
      if (active.current) setError(message);
      throw failure;
    } finally {
      if (active.current) {
        setPendingQuestion("");
        setPendingText("");
        setPendingStage(undefined);
        setPendingSourceCount(undefined);
      }
      sourceCountRef.current = undefined;
      request.current = null;
    }
  }
  const messages = Array.from(
    new Map(
      [...(reconciledMessages ?? initialMessages ?? []), ...appended].map(
        (message) => [message.id, message],
      ),
    ).values(),
  );
  return {
    messages,
    // Messages sent in this session (not loaded history) may animate in.
    freshMessageIds: new Set(appended.map((message) => message.id)),
    pendingQuestion,
    pendingText,
    pendingStatus,
    pendingStage,
    pendingSourceCount,
    retryQuestion,
    checkingHistory,
    needsHistory,
    error,
    pending: !!pendingQuestion || checkingHistory || needsHistory,
    canStop: !!pendingQuestion && !checkingHistory,
    send,
    stop: () => request.current?.abort(),
    retryHistory,
  };
}
