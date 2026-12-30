/** Role features: study sets, practice progress, the citation notebook,
 * pinned questions, lecturer class insights, admin usage and the audit log. */
import { apiRequest, queryString } from "./http";
import { collectionPage, type PageOptions } from "./page";
import type { QuestionLevel, QuizQuestionItem } from "./studyQuizApi";

export type { QuestionLevel };

export interface StudySourceRef {
  document_id: string;
  document_name: string;
  page_number: number;
  chunk_id?: string | null;
  text?: string | null;
}
export interface StudyItem {
  id: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  source: StudySourceRef;
  level?: QuestionLevel | null;
}
/** Class group, exam time limit and due date; all optional. */
export interface StudySetTiming {
  opens_at?: string | null;
  attempt_limit?: number | null;
  shuffle_questions?: boolean;
  class_group_id?: string | null;
  time_limit_minutes?: number | null;
  due_at?: string | null;
}
export interface StudySet {
  opens_at?: string | null;
  attempt_limit?: number | null;
  shuffle_questions?: boolean;
  id: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  title: string;
  description: string | null;
  published: boolean;
  item_count: number;
  created_by: string | null;
  created_by_name: string | null;
  can_manage: boolean;
  created_at: string;
  updated_at: string;
  class_group_id: string | null;
  class_group_name: string | null;
  time_limit_minutes: number | null;
  due_at: string | null;
  /** Students who took the set; only sent to managers of the subject. */
  taker_count?: number | null;
  /** The caller's own finished quiz rounds and best score; list only. */
  my_attempt_count?: number | null;
  my_best_percent?: number | null;
  items?: StudyItem[] | null;
}
export interface StudySetInput extends StudySetTiming {
  subject_id: string;
  title: string;
  description?: string | null;
  items: StudyItem[];
  published?: boolean;
}
export interface StudySetDraftInput {
  subject_id: string;
  document_ids?: string[];
  topic?: string;
  page_from?: number;
  page_to?: number;
  question_count?: number;
  answer_language?: "vi" | "en";
  avoid_questions?: string[];
  used_chunk_ids?: string[];
  level?: QuestionLevel | "mixed";
}
export interface StudySetDraft {
  subject_id: string;
  answer_language: "vi" | "en";
  topic: string | null;
  items: QuizQuestionItem[];
}
export interface StudySetPatch extends StudySetTiming {
  title?: string;
  description?: string | null;
  items?: StudyItem[];
  published?: boolean;
}
export interface StudyAttempt {
  id: string;
  study_set_id: string | null;
  conversation_id: string | null;
  subject_id: string | null;
  mode: "quiz" | "flashcards" | "review";
  title: string;
  correct_count: number;
  total_count: number;
  review_count: number;
  duration_seconds?: number | null;
  late?: boolean;
  created_at: string;
}
/** One answered item; ``chosen`` is null when time ran out first. The server
 * recomputes ``correct`` for items of a study set. */
export interface StudyAnswer {
  study_set_id?: string | null;
  item_id: string;
  question: string;
  chosen: number | null;
  correct: boolean;
}
export interface StudyAttemptInput {
  study_set_id?: string;
  conversation_id?: string;
  mode?: "quiz" | "flashcards" | "review";
  title: string;
  correct_count: number;
  total_count: number;
  review_items?: StudyItem[];
  answers?: StudyAnswer[];
  duration_seconds?: number;
}
/** A missed question waiting in the spaced review schedule. */
export interface ReviewEntry {
  item: StudyItem;
  study_set_id: string | null;
  box: number;
  due_at: string;
}
export interface StudyProgress {
  attempt_count: number;
  average_percent: number | null;
  best_percent: number | null;
  recent: StudyAttempt[];
  review_items: StudyItem[];
  review_queue?: ReviewEntry[];
  upcoming_count?: number;
  next_review_at?: string | null;
  mastered_count?: number;
}
export interface ItemAnalysis {
  item_id: string;
  position: number;
  question: string;
  options: string[];
  correct_index: number;
  level: QuestionLevel | null;
  source: StudySourceRef;
  answered: number;
  correct: number;
  correct_percent: number | null;
  /** Picks of A, B, C, D, then the unanswered count. */
  choices: number[];
}
export interface StudySetAnalysis {
  study_set_id: string;
  class_group_id: string | null;
  attempt_count: number;
  student_count: number;
  average_percent: number | null;
  late_count: number;
  average_duration_seconds: number | null;
  items: ItemAnalysis[];
}
export interface ClassGroupMember {
  id: string;
  full_name: string;
  email: string;
}
export interface ClassGroup {
  id: string;
  subject_id: string;
  name: string;
  member_count: number;
  study_set_count: number;
  members: ClassGroupMember[];
  created_at: string;
}
export interface SavedCitation {
  id: string;
  message_id: string;
  message_source_id: string;
  conversation_id: string;
  document_id: string;
  document_name: string;
  page_number: number;
  chunk_id: string | null;
  question: string;
  excerpt: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}
export interface PinnedQuestion {
  id: string;
  subject_id: string;
  text: string;
  position: number;
}
export interface TeachingSubject {
  subject_id: string;
  subject_code: string;
  subject_name: string;
  is_assigned: boolean;
  restricted: boolean;
  student_count: number;
  document_count: number;
  ready_count: number;
  processing_count: number;
  failed_count: number;
  question_count_7d: number;
  study_set_count: number;
  pinned_count: number;
}
export interface SubjectInsights {
  subject_id: string;
  subject_code: string;
  subject_name: string;
  days: number;
  question_count: number;
  learner_count: number;
  answer_count: number;
  sourced_answer_count: number;
  helpful_count: number;
  unhelpful_count: number;
  daily_questions: { day: string; count: number }[];
  top_pages: {
    document_id: string;
    document_name: string;
    page_number: number;
    count: number;
  }[];
  keywords: { term: string; count: number }[];
  recent_questions: { text: string; asked_at: string }[];
  unhelpful_questions: { text: string; asked_at: string }[];
  privacy_floor: number;
}
export interface SubjectUsage {
  subject_id: string;
  subject_code: string;
  subject_name: string;
  document_count: number;
  failed_count: number;
  conversation_count: number;
  question_count: number;
  answer_count: number;
  sourced_answer_count: number;
  helpful_count: number;
  unhelpful_count: number;
  study_set_count: number;
}
export interface AuditEvent {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string | null;
  summary: string;
  created_at: string;
}

export const studySetApi = {
  list: (subject_id?: string) =>
    apiRequest<StudySet[]>(`/study-sets${queryString({ subject_id })}`),
  assign: (id: string, group_ids: string[]) =>
    apiRequest<StudySet[]>(`/study-sets/${id}/assign`, {
      method: "POST",
      body: { group_ids },
    }),
  get: (id: string) => apiRequest<StudySet>(`/study-sets/${id}`),
  /** Candidate items from the subject's shared documents; nothing is saved. */
  draft: (data: StudySetDraftInput) =>
    apiRequest<StudySetDraft>("/study-sets/draft", {
      method: "POST",
      body: data,
    }),
  create: (data: StudySetInput) =>
    apiRequest<StudySet>("/study-sets", { method: "POST", body: data }),
  update: (id: string, data: StudySetPatch) =>
    apiRequest<StudySet>(`/study-sets/${id}`, { method: "PATCH", body: data }),
  remove: (id: string) =>
    apiRequest<void>(`/study-sets/${id}`, { method: "DELETE" }),
  analysis: (id: string, classGroupId?: string) =>
    apiRequest<StudySetAnalysis>(
      `/study-sets/${id}/analysis${queryString({ class_group_id: classGroupId })}`,
    ),
  /** Anonymous per-question statistics exported as an Excel (.xlsx) sheet. */
  analysisExcel: (id: string, classGroupId?: string) =>
    apiRequest<Blob>(
      `/study-sets/${id}/analysis.xlsx${queryString({ class_group_id: classGroupId })}`,
      { responseType: "blob" },
    ),
  /** The set as a Word file: a student copy, or with answers. */
  exportWord: (id: string, answers: boolean) =>
    apiRequest<Blob>(
      `/study-sets/${id}/export${queryString({ answers: answers ? "true" : undefined })}`,
      { responseType: "blob" },
    ),
  recordAttempt: (data: StudyAttemptInput) =>
    apiRequest<StudyAttempt>("/study-attempts", { method: "POST", body: data }),
  progress: () => apiRequest<StudyProgress>("/study-attempts/progress"),
};

export const notebookApi = {
  page: (options: PageOptions = {}) =>
    collectionPage<SavedCitation>("/notebook", { ...options }),
  saved: (messageIds: string[]) => {
    if (messageIds.length === 0)
      return Promise.resolve({} as Record<string, string>);
    const query = new URLSearchParams();
    messageIds.forEach((id) => query.append("message_ids", id));
    return apiRequest<Record<string, string>>(`/notebook/saved?${query}`);
  },
  save: (message_source_id: string, note?: string) =>
    apiRequest<SavedCitation>("/notebook", {
      method: "POST",
      body: { message_source_id, ...(note ? { note } : {}) },
    }),
  update: (id: string, note: string | null) =>
    apiRequest<SavedCitation>(`/notebook/${id}`, {
      method: "PATCH",
      body: { note },
    }),
  remove: (id: string) =>
    apiRequest<void>(`/notebook/${id}`, { method: "DELETE" }),
};

export const teachingApi = {
  subjects: () => apiRequest<TeachingSubject[]>("/subjects/teaching"),
  insights: (subjectId: string, days = 30) =>
    apiRequest<SubjectInsights>(
      `/subjects/${subjectId}/insights${queryString({ days })}`,
    ),
  pinned: (subjectId: string) =>
    apiRequest<PinnedQuestion[]>(`/subjects/${subjectId}/pinned-questions`),
  setPinned: (subjectId: string, questions: string[]) =>
    apiRequest<PinnedQuestion[]>(`/subjects/${subjectId}/pinned-questions`, {
      method: "PUT",
      body: { questions },
    }),
};

export const classGroupApi = {
  list: (subjectId: string) =>
    apiRequest<ClassGroup[]>(`/subjects/${subjectId}/class-groups`),
  candidates: (subjectId: string, q?: string) =>
    apiRequest<ClassGroupMember[]>(
      `/subjects/${subjectId}/class-group-candidates${queryString({ q })}`,
    ),
  create: (subjectId: string, name: string) =>
    apiRequest<ClassGroup>(`/subjects/${subjectId}/class-groups`, {
      method: "POST",
      body: { name },
    }),
  rename: (id: string, name: string) =>
    apiRequest<ClassGroup>(`/class-groups/${id}`, {
      method: "PATCH",
      body: { name },
    }),
  setMembers: (id: string, userIds: string[]) =>
    apiRequest<ClassGroup>(`/class-groups/${id}/members`, {
      method: "PUT",
      body: { user_ids: userIds },
    }),
  remove: (id: string) =>
    apiRequest<void>(`/class-groups/${id}`, { method: "DELETE" }),
};

export const adminInsightsApi = {
  usage: () => apiRequest<SubjectUsage[]>("/admin/subject-usage"),
  audit: (options: PageOptions & { action?: string } = {}) =>
    collectionPage<AuditEvent>("/audit-events", { ...options }),
};

/** Whole-number percentage, or null when there is nothing to divide. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part * 100) / whole) : null;
}

/** Quiz items as stored in a study set: the source keeps only what a learner
 * needs to reopen the page, never the chat that produced it. */
export function toStudyItems(items: QuizQuestionItem[]): StudyItem[] {
  return items.map((item) => ({
    id: item.id,
    question: item.question,
    options: item.options,
    correct_index: item.correct_index,
    explanation: item.explanation,
    level: item.level ?? null,
    source: {
      document_id: item.source.document_id,
      document_name: item.source.document_name,
      page_number: item.source.page_number,
      chunk_id: item.source.chunk_id,
      text: item.source.text ?? null,
    },
  }));
}
