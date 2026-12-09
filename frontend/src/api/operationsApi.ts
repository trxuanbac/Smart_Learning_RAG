import { apiRequest } from "./http";

export interface UsageAllowance {
  used: number;
  limit: number | null;
  remaining: number | null;
}
export interface AccountUsage {
  enabled: boolean;
  window_date: string;
  resets_at: string;
  chats: UsageAllowance;
  summaries: UsageAllowance;
  documents: UsageAllowance;
  storage_bytes: UsageAllowance;
  counting_policy: string;
}
export interface RouteMeasurement {
  method: string;
  route: string;
  requests: number;
  aborted: number;
  statuses: Record<string, number>;
  latency_sample_count: number;
  p50_latency_ms: number | null;
  p95_latency_ms: number | null;
}
export interface OperationsMetrics {
  started_at: string;
  uptime_seconds: number;
  active_requests: number;
  completed_requests: number;
  aborted_requests: number;
  sample_limit_per_route: number;
  routes: RouteMeasurement[];
}
export const operationsApi = {
  usage: (signal?: AbortSignal) =>
    apiRequest<AccountUsage>("/auth/usage", { signal }),
  metrics: () => apiRequest<OperationsMetrics>("/operations/metrics"),
};
