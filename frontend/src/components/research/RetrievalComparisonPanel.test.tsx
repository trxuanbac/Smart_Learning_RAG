import { afterEach, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RetrievalComparisonPanel } from "./RetrievalComparisonPanel";

const fixture = {
  verification_status: "IMPORTED_UNVERIFIED",
  manifest: {
    dataset_sha256: "a".repeat(64),
    configuration_sha256: "b".repeat(64),
    created_at_utc: "2026-10-24T00:00:00+00:00",
    embedding_model: "fixture-only",
    configuration: {
      chunk_size: 500,
      chunk_overlap: 100,
      top_k: 5,
      score_threshold: null,
      lexical_max_chunks: 5000,
    },
    documents: {
      doc: {
        document_name: "fixture.pdf",
        sha256: "c".repeat(64),
        page_count: 2,
        chunk_count: 2,
      },
    },
  },
  summary: {
    total_questions: 2,
    scored_questions: 1,
    out_of_scope_questions: 1,
    latency_question_count: 2,
    strategies: {
      vector: {
        hit_at_1: 0,
        hit_at_3: 1,
        hit_at_5: 1,
        mrr: 0.5,
        average_latency_ms: 10,
        latency_p50_ms: 10,
        latency_p95_ms: 11,
        out_of_scope_candidate_false_positives: 1,
        out_of_scope_candidate_false_positive_rate: 1,
      },
      hybrid: {
        hit_at_1: 1,
        hit_at_3: 1,
        hit_at_5: 1,
        mrr: 1,
        average_latency_ms: 12,
        latency_p50_ms: 12,
        latency_p95_ms: 13,
        out_of_scope_candidate_false_positives: 1,
        out_of_scope_candidate_false_positive_rate: 1,
      },
    },
    paired_differences: {
      hit_at_1: 1,
      hit_at_3: 0,
      hit_at_5: 0,
      mrr: 0.5,
      average_latency_ms: 2,
      reciprocal_rank_improved: 1,
      reciprocal_rank_worsened: 0,
      reciprocal_rank_tied: 0,
    },
  },
  paired_results: [
    {
      question_id: "fixture-only",
      question: "<script>not executed</script>",
      question_type: "DEFINITION",
      vector_reciprocal_rank: 0.5,
      hybrid_reciprocal_rank: 1,
      hybrid_minus_vector_latency_ms: 2,
    },
  ],
};
afterEach(() => vi.unstubAllGlobals());

it("starts unmeasured and disables inspection until a report is selected", () => {
  render(<RetrievalComparisonPanel />);
  expect(screen.getByText("Chưa có báo cáo so sánh.")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Kiểm tra báo cáo" }),
  ).toBeDisabled();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("shows recomputed values with an imported-unverified warning and safe text", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(fixture)));
  vi.stubGlobal("fetch", fetcher);
  const user = userEvent.setup();
  const { container } = render(<RetrievalComparisonPanel />);
  const file = new File(["fixture only"], "retrieval_comparison_bundle.json", {
    type: "application/json",
  });
  await user.upload(screen.getByLabelText("Báo cáo so sánh JSON"), file);
  await user.click(screen.getByRole("button", { name: "Kiểm tra báo cáo" }));
  expect(
    await screen.findByText(/Báo cáo nhập ngoài, chưa xác minh nguồn chạy/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("table", { name: "Chỉ số trên cùng bộ câu hỏi" }),
  ).toBeInTheDocument();
  const row = screen.getByRole("row", { name: /Hit@1/ });
  expect(within(row).getByText("0,0%")).toBeInTheDocument();
  expect(within(row).getAllByText("100,0%")).toHaveLength(2);
  expect(screen.getByText("<script>not executed</script>")).toBeInTheDocument();
  expect(container.querySelector("script")).toBeNull();
  expect(fetcher.mock.calls[0][0]).toMatch(
    /\/research\/retrieval-comparisons\/inspect$/,
  );
  expect(fetcher.mock.calls[0][1].body.get("file")).toBe(file);
  await user.click(
    screen.getByRole("button", { name: "Xóa báo cáo khỏi màn hình" }),
  );
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("rejects oversized input before sending any request", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  render(<RetrievalComparisonPanel />);
  await userEvent.upload(
    screen.getByLabelText("Báo cáo so sánh JSON"),
    new File([new Uint8Array(4 * 1024 * 1024 + 1)], "large.json"),
  );
  expect(screen.getByRole("alert")).toHaveTextContent("4 MiB");
  expect(fetcher).not.toHaveBeenCalled();
});

it("keeps failed uploads unmeasured and permits retry", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Mất kết nối")));
  render(<RetrievalComparisonPanel />);
  await userEvent.upload(
    screen.getByLabelText("Báo cáo so sánh JSON"),
    new File(["{}"], "run.json"),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Kiểm tra báo cáo" }),
  );
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Kiểm tra báo cáo" }),
    ).toBeEnabled(),
  );
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});
