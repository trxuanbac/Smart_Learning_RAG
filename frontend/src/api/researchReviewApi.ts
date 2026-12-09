import { apiRequest } from "./http";

export type ReviewDecision = "ACCEPTED" | "NEEDS_REVISION";
export interface QuestionReview {
  question_id: string;
  decision: ReviewDecision | null;
  verified_against_sources: boolean;
  notes: string;
  reviewer_id: string | null;
  reviewer_name: string | null;
  reviewed_at: string | null;
}
export interface ResearchReview {
  dataset_id: string;
  dataset_revision: number;
  dataset_sha256: string;
  source_fingerprint: string;
  revision: number;
  status:
    "UNREVIEWED" | "IN_REVIEW" | "NEEDS_REVISION" | "APPROVED" | "BLOCKED";
  total_questions: number;
  accepted_questions: number;
  reviewed_questions: number;
  validation_valid: boolean;
  validation_errors: { message: string }[];
  sources: {
    document_id: string;
    document_name: string;
    page_count: number;
    sha256: string;
  }[];
  questions: QuestionReview[];
}
export interface ResearchReviewUpdate {
  expected_dataset_revision: number;
  dataset_sha256: string;
  source_fingerprint: string;
  expected_review_revision: number;
  question_id: string;
  decision: ReviewDecision;
  verified_against_sources: boolean;
  notes: string;
}

const path = (id: string) =>
  `/research/datasets/${encodeURIComponent(id)}/review`;
export const researchReviewApi = {
  get: (id: string, signal?: AbortSignal) =>
    apiRequest<ResearchReview>(path(id), { signal }),
  update: (id: string, input: ResearchReviewUpdate) =>
    apiRequest<ResearchReview>(path(id), { method: "PUT", body: input }),
};
