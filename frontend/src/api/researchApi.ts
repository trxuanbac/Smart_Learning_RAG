import { apiRequest, queryString } from "./http";
import type { DocumentVisibility } from "../types/domain";

export interface ResearchDocument {
  id: string;
  file_name: string;
  subject_id: string | null;
  subject_name: string | null;
  visibility: DocumentVisibility;
  uploader_id: string;
  page_count: number;
  file_size: number;
}
export interface ExperimentConfig {
  experiment_id: string;
  chunk_size: number;
  chunk_overlap: number;
  top_k: number;
}
/** Raw official CSV cells: invalid imported values remain editable until server validation. */
export interface ResearchQuestion {
  question_id: string;
  question: string;
  reference_answer: string;
  expected_document_id: string | null;
  expected_document_name: string | null;
  expected_page_number: string | number | null;
  question_type: string;
  notes: string;
}
export interface ResearchValidation {
  valid: boolean;
  valid_rows: number;
  invalid_rows: number;
  question_type_counts: Record<string, number>;
  errors: {
    row: number | null;
    question_id: string | null;
    field: string | null;
    message: string;
  }[];
}
export interface ResearchDataset {
  id: string;
  name: string;
  document_ids: string[];
  revision: number;
  questions: ResearchQuestion[];
  validation: ResearchValidation;
  created_at: string;
  updated_at: string;
}
export type RunKind = "RETRIEVAL" | "GENERATION" | "OUT_OF_SCOPE";
export interface ResearchRun {
  id: string;
  dataset_id: string;
  dataset_revision: number;
  kind: RunKind;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
  experiment_ids: string[];
  experiment_id: string | null;
  source_run_id: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
  stage: string | null;
}
export interface StartResearchRun {
  dataset_id: string;
  kind: RunKind;
  experiment_ids?: string[];
  experiment_id?: string;
  source_run_id?: string;
  score_threshold?: number;
}
export interface RetrievalResult extends ExperimentConfig {
  total_questions: number;
  scored_questions?: number;
  hit_at_1: number | null;
  hit_at_3: number | null;
  hit_at_5: number | null;
  mrr: number | null;
  average_latency_ms: number;
}
export interface RankedResult extends RetrievalResult {
  rank: number | null;
  ranking_status: string;
}
export interface ResearchSource {
  document_id: string;
  document_name: string;
  page_number: number;
  chunk_id: string;
  chunk_index: number;
  text: string;
  score: number;
  rank: number;
}
export interface GenerationResult {
  question_id: string;
  question: string;
  question_type: string;
  reference_answer?: string;
  system_answer: string;
  experiment_id: string;
  sources: ResearchSource[];
  latency_ms: number | null;
  retrieval_latency_ms: number | null;
  llm_latency_ms: number | null;
}
export interface OutOfScopeResult extends GenerationResult {
  retrieved_count: number;
  max_similarity_score: number | null;
  rejected_correctly: boolean;
}
export type RubricScore = 0 | 1 | 2 | null;
export interface ManualScoreRow {
  question_id: string;
  question_type: string;
  reference_answer: string;
  system_answer: string;
  correctness_score: RubricScore;
  faithfulness_score: RubricScore;
  citation_score: RubricScore;
  notes: string;
}
export interface ScoreInput extends Pick<
  ManualScoreRow,
  "correctness_score" | "faithfulness_score" | "citation_score" | "notes"
> {
  expected_revision: number;
}
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type Summary = { [key: string]: JsonValue };
export type ResearchModelInformation = Summary & {
  retrieval_mode?: "vector" | "hybrid-bm25-vector-rrf" | null;
  hybrid_enabled?: boolean | null;
  lexical_max_chunks?: number | null;
  ocr_enabled?: boolean | null;
};
export interface ResearchResults {
  run: ResearchRun;
  retrieval: RetrievalResult[];
  ranking: RankedResult[];
  generation: GenerationResult[];
  out_of_scope_results: OutOfScopeResult[];
  manual_scores: {
    revision: number;
    rows: ManualScoreRow[];
    summary: Summary;
  } | null;
  citation: Summary | null;
  out_of_scope: Summary | null;
  performance: Summary | null;
  artifacts: string[];
  model_information: ResearchModelInformation | null;
}
const root = "/research";
const path = (id: string) => encodeURIComponent(id);
export const researchApi = {
  documents: () => apiRequest<ResearchDocument[]>(`${root}/documents`),
  configs: () => apiRequest<ExperimentConfig[]>(`${root}/configs`),
  datasets: () => apiRequest<ResearchDataset[]>(`${root}/datasets`),
  dataset: (id: string) =>
    apiRequest<ResearchDataset>(`${root}/datasets/${path(id)}`),
  createDataset: (input: { name: string; document_ids: string[] }) =>
    apiRequest<ResearchDataset>(`${root}/datasets`, {
      method: "POST",
      body: input,
    }),
  saveQuestions: (
    id: string,
    questions: ResearchQuestion[],
    expected_revision: number,
  ) =>
    apiRequest<ResearchDataset>(`${root}/datasets/${path(id)}/questions`, {
      method: "PUT",
      body: { questions, expected_revision },
    }),
  importQuestions: (id: string, file: File, expected_revision: number) => {
    const body = new FormData();
    body.set("file", file);
    body.set("expected_revision", String(expected_revision));
    return apiRequest<ResearchDataset>(
      `${root}/datasets/${path(id)}/questions/import`,
      { method: "POST", body },
    );
  },
  validate: (id: string) =>
    apiRequest<ResearchDataset>(`${root}/datasets/${path(id)}/validate`, {
      method: "POST",
    }),
  questionsCsv: (id: string) =>
    apiRequest<Blob>(`${root}/datasets/${path(id)}/questions.csv`, {
      responseType: "blob",
    }),
  questionsXlsx: (id: string) =>
    apiRequest<Blob>(`${root}/datasets/${path(id)}/questions.xlsx`, {
      responseType: "blob",
    }),
  runs: (dataset_id: string) =>
    apiRequest<ResearchRun[]>(`${root}/runs${queryString({ dataset_id })}`),
  startRun: (input: StartResearchRun) =>
    apiRequest<ResearchRun>(`${root}/runs`, { method: "POST", body: input }),
  run: (id: string, signal?: AbortSignal) =>
    apiRequest<ResearchRun>(`${root}/runs/${path(id)}`, { signal }),
  results: (id: string, signal?: AbortSignal) =>
    apiRequest<ResearchResults>(`${root}/runs/${path(id)}/results`, { signal }),
  saveScore: (runId: string, questionId: string, input: ScoreInput) =>
    apiRequest<ResearchResults>(
      `${root}/runs/${path(runId)}/scores/${path(questionId)}`,
      { method: "PUT", body: input },
    ),
  artifact: (runId: string, name: string) =>
    apiRequest<Blob>(`${root}/runs/${path(runId)}/artifacts/${path(name)}`, {
      responseType: "blob",
    }),
  sourcePdf: (runId: string, documentId: string) =>
    apiRequest<Blob>(
      `${root}/runs/${path(runId)}/documents/${path(documentId)}/file`,
      { responseType: "blob" },
    ),
};
