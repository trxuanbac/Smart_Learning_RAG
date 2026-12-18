import { apiRequest } from "./http";
import type { AnswerLanguage, MessageSource } from "../types/domain";

export interface QuizQuestionItem {
  id: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  source: MessageSource;
  level?: QuestionLevel | null;
}

/** Recall a fact, explain it, or use it in a short case. */
export type QuestionLevel = "remember" | "understand" | "apply";

export interface QuizGenerateResponse {
  conversation_id: string;
  answer_language: AnswerLanguage;
  topic: string | null;
  items: QuizQuestionItem[];
}

export const studyQuizApi = {
  generate(
    conversationId: string,
    options: {
      questionCount?: number;
      answerLanguage?: AnswerLanguage;
      topic?: string;
    } = {},
  ): Promise<QuizGenerateResponse> {
    const trimmedTopic = options.topic?.trim();
    return apiRequest<QuizGenerateResponse>(
      `/conversations/${conversationId}/quiz`,
      {
        method: "POST",
        body: {
          question_count: options.questionCount ?? 5,
          answer_language: options.answerLanguage ?? "vi",
          ...(trimmedTopic ? { topic: trimmedTopic } : {}),
        },
      },
    );
  },
};
