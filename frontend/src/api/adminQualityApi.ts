import { apiRequest } from "./http";

export interface LatencySummary {
  sample_count: number;
  average_ms: number | null;
  p95_ms: number | null;
}
export interface QualityDaily {
  date: string;
  answers: number;
  rated: number;
  unhelpful: number;
  provider_requests: number;
  provider_failures: number;
}
export interface AdminQualitySnapshot {
  window: {
    start: string;
    end: string;
    timezone: string;
    end_exclusive: boolean;
  };
  system: { users: number; documents: number; scope: string };
  questions: number;
  answers: {
    total: number;
    rated: number;
    helpful: number;
    unhelpful: number;
    answers_with_sources: number;
    source_links: number;
    cited_answers: number;
    citation_sample_count: number;
    helpful_rate: number | null;
    feedback_reasons: Record<string, number>;
  };
  latency: LatencySummary;
  tokens: {
    input_tokens: number | null;
    output_tokens: number | null;
    input_sample_count: number;
    output_sample_count: number;
    estimated_cost_usd: number | null;
    cost_status: string;
  };
  quality: {
    faithfulness: number | null;
    correctness: number | null;
    sample_count: number;
    status: string;
  };
  sources: { failed_documents: number; scope: string };
  monitoring: {
    request_count: number;
    success_count: number;
    failure_count: number;
    error_rate: number | null;
    errors: Record<string, number>;
    latency: LatencySummary;
    providers: {
      provider: string;
      model: string;
      request_count: number;
      failure_count: number;
      latency: LatencySummary;
    }[];
    retention: {
      record_limit: number;
      retained_records: number | null;
      dropped_records: number | null;
      available?: boolean;
      status?: string;
    };
    coverage_status?: string;
    legacy_metadata_rows?: number;
    dropped_requests?: number;
    truncated_generations?: number;
    counting_policy: string;
  };
  daily: QualityDaily[];
  policies: string[];
}

export const adminQualityApi = {
  snapshot: (start: string, end: string) =>
    apiRequest<AdminQualitySnapshot>(
      `/admin/quality?${new URLSearchParams({ start, end })}`,
    ),
};
