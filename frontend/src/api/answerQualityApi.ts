import { apiRequest } from "./http";
import type { ResearchSource } from "./researchApi";

export type QualityScore = 0 | 1 | 2 | null;
export type AnswerBehavior = "ANSWERED" | "REFUSAL" | "PARTIAL_ANSWER";
export type ClaimSupport =
  | "SUPPORTED"
  | "PARTIALLY_SUPPORTED"
  | "CONTRADICTED"
  | "NOT_SUPPORTED"
  | "NOT_VERIFIABLE";
export type ReviewDecision = "DRAFT" | "APPROVED" | "NEEDS_REVISION";
export interface QualityCriteria {
  correctness: QualityScore;
  faithfulness: QualityScore;
  relevance: QualityScore;
  completeness: QualityScore;
  refusal: QualityScore;
}
export interface EvidenceQuote {
  chunk_id: string;
  quote: string;
}
export interface ClaimCitation {
  chunk_id: string;
  supports_claim: boolean | null;
  reason: string;
  quote?: string | null;
}
export interface ClaimAssessment {
  claim_id: string;
  claim: string;
  answer_quote: string;
  answer_start?: number | null;
  answer_end?: number | null;
  evidence_ids: string[];
  reason: string;
  support_status: ClaimSupport;
  evidence_quotes: EvidenceQuote[];
  citations: ClaimCitation[];
  requires_citation: boolean;
  citation_reviewed: boolean;
}
export interface QualityAssessment {
  criteria: QualityCriteria;
  behavior: AnswerBehavior | null;
  claims: ClaimAssessment[];
  claims_complete: boolean;
  notes?: string;
}
export interface QualityMetric {
  value: number | null;
  numerator: number | null;
  denominator: number;
  sample_count?: number;
}
export type QualityMetrics = Record<string, QualityMetric>;
export interface QualityReview {
  reviewer_id: string;
  reviewer_name: string;
  reviewed_at: string;
  decision: ReviewDecision;
  notes: string;
  verified_against_sources?: boolean;
  assessment: QualityAssessment;
}
export interface JudgeProvenance {
  provider?: string;
  provider_name?: string;
  model?: string;
  model_name?: string;
  prompt_version?: string;
  latency_ms?: number;
  generated_at?: string;
  prompt_sha256?: string;
  input_sha256?: string;
  attempts?: number;
  timeout_policy?: string;
}
export interface QualityJudgeAttempt {
  id: string;
  created_at: string;
  status: "PROCESSING" | "COMPLETED" | "FAILED";
  error_type?: string;
  result?: {
    assessment: QualityAssessment;
    metrics: QualityMetrics;
    provenance: JudgeProvenance;
    origin: "AI_ASSISTED_UNVERIFIED";
    human_approved: false;
  };
}
export interface QualityQuestion {
  question_id: string;
  question: string;
  reference_answer: string;
  system_answer: string;
  question_type: string;
  expected_behavior?: AnswerBehavior | null;
  sources: ResearchSource[];
  reviews: QualityReview[];
  ai_assessments: QualityJudgeAttempt[];
}
export interface QualityAgreement {
  reviewer_a?: string;
  reviewer_b?: string;
  criterion?: string;
  value?: number | null;
  paired_count?: number;
}
export interface QualityEvent {
  revision: number;
  question_id?: string;
  reviewer_id?: string;
  reviewer_name?: string;
  created_at?: string;
  reviewed_at?: string;
  decision?: ReviewDecision;
  kind?: "HUMAN_REVIEW" | "AI_JUDGE";
  status?: "COMPLETED" | "FAILED";
  assessment?: QualityAssessment;
  notes?: string;
}
export interface AnswerQualityState {
  run_id: string;
  revision: number;
  input_fingerprint: string;
  current_reviewer_id: string;
  judge_enabled: boolean;
  judge_model: { provider: string; model: string; prompt_version: string };
  questions: QualityQuestion[];
  summary: { human: QualityMetrics; ai: QualityMetrics };
  agreement: QualityAgreement[];
  events: QualityEvent[];
}
export interface QualityReviewInput {
  expected_revision: number;
  assessment: QualityAssessment;
  decision: ReviewDecision;
  verified_against_sources: boolean;
  notes: string;
}

const base = (runId: string) =>
  `/research/runs/${encodeURIComponent(runId)}/quality`;
export const answerQualityApi = {
  get: (runId: string, signal?: AbortSignal) =>
    apiRequest<AnswerQualityState>(base(runId), { signal }),
  review: (runId: string, questionId: string, input: QualityReviewInput) =>
    apiRequest<AnswerQualityState>(
      `${base(runId)}/reviews/${encodeURIComponent(questionId)}`,
      { method: "PUT", body: input },
    ),
  judge: (runId: string, questionId: string, expectedRevision: number) =>
    apiRequest<AnswerQualityState>(
      `${base(runId)}/judge/${encodeURIComponent(questionId)}`,
      {
        method: "POST",
        body: {
          expected_revision: expectedRevision,
          allow_external_processing: true,
        },
      },
    ),
  export: (runId: string, format: "csv" | "json") =>
    apiRequest<Blob>(`${base(runId)}/export.${format}`, {
      responseType: "blob",
    }),
};
