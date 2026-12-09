import { apiRequest } from "./http";

export interface ComparisonStrategySummary {
  hit_at_1: number | null;
  hit_at_3: number | null;
  hit_at_5: number | null;
  mrr: number | null;
  average_latency_ms: number;
  latency_p50_ms: number;
  latency_p95_ms: number;
  out_of_scope_candidate_false_positives: number;
  out_of_scope_candidate_false_positive_rate: number | null;
}
export interface InspectedComparison {
  verification_status: "IMPORTED_UNVERIFIED";
  manifest: {
    created_at_utc: string;
    dataset_sha256: string;
    configuration_sha256: string;
    embedding_model: string;
    configuration: {
      chunk_size: number;
      chunk_overlap: number;
      top_k: number;
      score_threshold: number | null;
      lexical_max_chunks: number;
    };
    documents: Record<
      string,
      {
        document_name: string;
        sha256: string;
        page_count: number;
        chunk_count: number;
      }
    >;
  };
  summary: {
    total_questions: number;
    scored_questions: number;
    out_of_scope_questions: number;
    latency_question_count: number;
    strategies: Record<"vector" | "hybrid", ComparisonStrategySummary>;
    paired_differences: {
      hit_at_1: number | null;
      hit_at_3: number | null;
      hit_at_5: number | null;
      mrr: number | null;
      average_latency_ms: number;
      reciprocal_rank_improved: number;
      reciprocal_rank_worsened: number;
      reciprocal_rank_tied: number;
    };
  };
  paired_results: {
    question_id: string;
    question: string;
    question_type: string;
    vector_reciprocal_rank: number | null;
    hybrid_reciprocal_rank: number | null;
    hybrid_minus_vector_latency_ms: number;
  }[];
}
export const retrievalComparisonApi = {
  inspect(file: File, signal?: AbortSignal): Promise<InspectedComparison> {
    const body = new FormData();
    body.set("file", file);
    return apiRequest("/research/retrieval-comparisons/inspect", {
      method: "POST",
      body,
      signal,
    });
  },
};
