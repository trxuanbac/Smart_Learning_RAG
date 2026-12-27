import type {
  AnswerLanguage,
  ChatResponse,
  Message,
  MessageSource,
} from "../types/domain";
import { chatErrorDetail } from "../utils/chatErrors";

export type ChatStage = "retrieving" | "generating" | "validating" | "saving";
export interface ChatStageMeta {
  sourceCount?: number;
}
export interface ChatStreamOptions {
  answerLanguage?: AnswerLanguage;
  signal?: AbortSignal;
  onMode?: (mode: "stream" | "json") => void;
  onStatus?: (stage: ChatStage, meta?: ChatStageMeta) => void;
  onDelta?: (text: string) => void;
}
export class ChatStreamError extends Error {
  constructor(
    message = "Câu trả lời chưa hoàn tất. Hãy kiểm tra hội thoại trước khi gửi lại.",
  ) {
    super(message);
    this.name = "ChatStreamError";
  }
}
const stages: readonly string[] = [
  "retrieving",
  "generating",
  "validating",
  "saving",
];
const MAX_FRAME_LENGTH = 2_000_000;
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function nullableString(value: unknown) {
  return value === null || typeof value === "string";
}
function source(value: unknown): value is MessageSource {
  return (
    object(value) &&
    typeof value.id === "string" &&
    typeof value.document_id === "string" &&
    typeof value.document_name === "string" &&
    nullableString(value.document_chunk_id) &&
    nullableString(value.chunk_id) &&
    typeof value.page_number === "number" &&
    Number.isInteger(value.page_number) &&
    value.page_number > 0 &&
    typeof value.score === "number" &&
    Number.isFinite(value.score) &&
    typeof value.rank === "number" &&
    Number.isInteger(value.rank) &&
    value.rank > 0 &&
    (value.text === undefined || nullableString(value.text))
  );
}
function message(
  value: unknown,
  role: Message["role"],
  conversationId: string,
): value is Message {
  return (
    object(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    value.conversation_id === conversationId &&
    value.role === role &&
    typeof value.content === "string" &&
    typeof value.created_at === "string" &&
    Array.isArray(value.sources) &&
    value.sources.every(source) &&
    (value.evidence_status === undefined ||
      value.evidence_status === "CITED" ||
      value.evidence_status === "RETRIEVED_ONLY" ||
      value.evidence_status === "NO_SOURCES")
  );
}
/** Only a complete exchange with persisted identities may reach the message list. */
export function chatResponse(
  value: unknown,
  conversationId: string,
): ChatResponse {
  if (
    !object(value) ||
    !message(value.user_message, "USER", conversationId) ||
    !message(value.assistant_message, "ASSISTANT", conversationId) ||
    value.user_message.id === value.assistant_message.id
  ) {
    throw new ChatStreamError();
  }
  return {
    user_message: value.user_message,
    assistant_message: value.assistant_message,
  };
}
function aborted() {
  return new DOMException("Đã dừng trả lời.", "AbortError");
}

/** Incremental SSE framing: UTF-8 bytes, CR/LF boundaries and multiline data stay intact. */
export async function readChatStream(
  body: ReadableStream<Uint8Array> | null,
  conversationId: string,
  options: ChatStreamOptions,
): Promise<ChatResponse> {
  if (!body) throw new ChatStreamError();
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  let event = "";
  let data: string[] = [];
  let frameSize = 0;
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  options.signal?.addEventListener("abort", cancel, { once: true });
  function line(
    text: string,
    separatorLength: number,
  ): ChatResponse | undefined {
    // Include field names, comments, empty values and the original CR/LF bytes
    // in the frame budget before retaining or ignoring any parsed line.
    frameSize += text.length + separatorLength;
    if (frameSize > MAX_FRAME_LENGTH) throw new ChatStreamError();
    if (text === "") {
      const kind = event;
      const payload = data.join("\n");
      const hasData = data.length > 0;
      event = "";
      data = [];
      frameSize = 0;
      if (!hasData || !["status", "delta", "complete", "error"].includes(kind))
        return;
      let value: unknown;
      try {
        value = JSON.parse(payload);
      } catch {
        throw new ChatStreamError();
      }
      if (!object(value)) throw new ChatStreamError();
      if (kind === "complete") return chatResponse(value, conversationId);
      if (kind === "error") {
        throw new ChatStreamError(chatErrorDetail(value.message));
      }
      if (kind === "delta") {
        if (typeof value.text !== "string") throw new ChatStreamError();
        options.onDelta?.(value.text);
      } else if (
        typeof value.stage === "string" &&
        stages.includes(value.stage)
      ) {
        const sourceCount =
          typeof value.source_count === "number" &&
          Number.isInteger(value.source_count) &&
          value.source_count >= 0
            ? value.source_count
            : undefined;
        if (sourceCount !== undefined) {
          options.onStatus?.(value.stage as ChatStage, { sourceCount });
        } else {
          options.onStatus?.(value.stage as ChatStage);
        }
      }
      return;
    }
    if (text.startsWith(":")) return;
    const colon = text.indexOf(":");
    const field = colon === -1 ? text : text.slice(0, colon);
    let value = colon === -1 ? "" : text.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    if (field === "data") {
      data.push(value);
    }
  }
  try {
    while (true) {
      if (options.signal?.aborted) throw aborted();
      const { value, done } = await reader.read();
      if (options.signal?.aborted) throw aborted();
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      let start = 0;
      for (let index = 0; index < buffer.length; index += 1) {
        const character = buffer[index];
        if (character !== "\n" && character !== "\r") continue;
        // A trailing CR can be the first half of CRLF in the next byte chunk.
        if (character === "\r" && index === buffer.length - 1 && !done) break;
        const separatorLength =
          character === "\r" && buffer[index + 1] === "\n" ? 2 : 1;
        const result = line(buffer.slice(start, index), separatorLength);
        if (options.signal?.aborted) throw aborted();
        if (result) return result;
        index += separatorLength - 1;
        start = index + 1;
      }
      buffer = buffer.slice(start);
      if (frameSize + buffer.length > MAX_FRAME_LENGTH || done)
        throw new ChatStreamError();
    }
  } finally {
    options.signal?.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}
