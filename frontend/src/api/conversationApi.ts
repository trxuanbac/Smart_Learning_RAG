import { ApiError, apiRequest, collection } from "./http";
import { collectionPage, type PageOptions } from "./page";
import {
  chatResponse,
  ChatStreamError,
  readChatStream,
  type ChatStreamOptions,
} from "./chatStream";
import type {
  Conversation,
  ConversationCreate,
  ConversationDetail,
  ChatResponse,
  ConversationScope,
  AnswerLanguage,
  AnswerFeedbackInput,
  Message,
} from "../types/domain";
export const conversationApi = {
  list: () => collection<Conversation>("/conversations"),
  listPage: (options: PageOptions & { scope?: ConversationScope } = {}) =>
    collectionPage<Conversation>("/conversations", { ...options }),
  rename: (id: string, title: string) =>
    apiRequest<Conversation>(`/conversations/${id}`, {
      method: "PATCH",
      body: { title },
    }),
  updateSources: (id: string, selectedDocumentIds: string[] | null) =>
    apiRequest<Conversation>(`/conversations/${id}`, {
      method: "PATCH",
      body: { selected_document_ids: selectedDocumentIds },
    }),
  create: (data: ConversationCreate) =>
    apiRequest<Conversation>("/conversations", { method: "POST", body: data }),
  get: (id: string) => apiRequest<ConversationDetail>(`/conversations/${id}`),
  delete: (id: string) =>
    apiRequest<void>(`/conversations/${id}`, { method: "DELETE" }),
  saveFeedback: (
    conversationId: string,
    messageId: string,
    data: AnswerFeedbackInput,
  ) =>
    apiRequest<Message>(
      `/conversations/${conversationId}/messages/${messageId}/feedback`,
      {
        method: "PUT",
        body: data,
      },
    ),
  deleteFeedback: (conversationId: string, messageId: string) =>
    apiRequest<void>(
      `/conversations/${conversationId}/messages/${messageId}/feedback`,
      {
        method: "DELETE",
      },
    ),
  send: (id: string, content: string, answerLanguage: AnswerLanguage = "vi") =>
    apiRequest<ChatResponse>(`/conversations/${id}/messages`, {
      method: "POST",
      body: {
        content,
        ...(answerLanguage === "en" ? { answer_language: answerLanguage } : {}),
      },
    }),
  async sendStream(
    id: string,
    content: string,
    options: ChatStreamOptions = {},
  ): Promise<ChatResponse> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) controller.abort();
    const timer = window.setTimeout(abort, 180_000);
    try {
      const response = await apiRequest<Response>(
        `/conversations/${id}/messages`,
        {
          method: "POST",
          body: {
            content,
            ...(options.answerLanguage === "en"
              ? { answer_language: options.answerLanguage }
              : {}),
          },
          headers: { Accept: "text/event-stream" },
          signal: controller.signal,
          responseType: "response",
        },
      );
      if (controller.signal.aborted)
        throw new DOMException("Đã dừng trả lời.", "AbortError");
      if (
        response.headers
          .get("Content-Type")
          ?.split(";", 1)[0]
          .trim()
          .toLowerCase() === "text/event-stream"
      ) {
        options.onMode?.("stream");
        return await readChatStream(response.body, id, {
          ...options,
          signal: controller.signal,
        });
      }
      options.onMode?.("json");
      const value: unknown = await response.json();
      if (controller.signal.aborted)
        throw new DOMException("Đã dừng trả lời.", "AbortError");
      return chatResponse(value, id);
    } catch (failure) {
      if (options.signal?.aborted)
        throw new DOMException("Đã dừng trả lời.", "AbortError");
      if (controller.signal.aborted)
        throw new ChatStreamError(
          "Yêu cầu mất quá nhiều thời gian. Hãy kiểm tra hội thoại trước khi gửi lại.",
        );
      if (failure instanceof ApiError || failure instanceof ChatStreamError)
        throw failure;
      throw new ChatStreamError();
    } finally {
      window.clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
    }
  },
};
