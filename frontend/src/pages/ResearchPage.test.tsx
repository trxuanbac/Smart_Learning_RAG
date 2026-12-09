import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { ResearchPage } from "./ResearchPage";
import {
  researchApi,
  type ResearchDataset,
  type ResearchRun,
  type ResearchResults,
} from "../api/researchApi";
vi.mock("../api/researchApi", () => ({
  researchApi: {
    documents: vi.fn(),
    configs: vi.fn(),
    datasets: vi.fn(),
    dataset: vi.fn(),
    runs: vi.fn(),
    run: vi.fn(),
    results: vi.fn(),
    startRun: vi.fn(),
    createDataset: vi.fn(),
    validate: vi.fn(),
    saveQuestions: vi.fn(),
    importQuestions: vi.fn(),
    questionsCsv: vi.fn(),
    saveScore: vi.fn(),
    artifact: vi.fn(),
  },
}));
const dataset: ResearchDataset = {
  id: "ds",
  name: "Bộ câu hỏi đã lưu",
  document_ids: [],
  revision: 2,
  questions: [],
  validation: {
    valid: false,
    valid_rows: 0,
    invalid_rows: 0,
    errors: [],
    question_type_counts: {},
  },
  created_at: "",
  updated_at: "",
};
const run: ResearchRun = {
  id: "r1",
  dataset_id: "ds",
  dataset_revision: 1,
  kind: "RETRIEVAL",
  status: "COMPLETED",
  experiment_ids: ["c3"],
  experiment_id: null,
  source_run_id: null,
  created_at: "",
  started_at: null,
  finished_at: null,
  error: null,
  stage: null,
};
const results: ResearchResults = {
  run,
  retrieval: [
    {
      experiment_id: "c3",
      chunk_size: 500,
      chunk_overlap: 50,
      top_k: 3,
      total_questions: 1,
      hit_at_1: 0,
      hit_at_3: 1,
      hit_at_5: null,
      mrr: 0.5,
      average_latency_ms: 10,
    },
  ],
  ranking: [],
  generation: [],
  out_of_scope_results: [],
  manual_scores: null,
  citation: null,
  out_of_scope: null,
  performance: null,
  artifacts: [],
  model_information: null,
};
function Location() {
  return <p data-testid="url">{useLocation().search}</p>;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(researchApi.documents).mockResolvedValue([]);
  vi.mocked(researchApi.configs).mockResolvedValue([]);
  vi.mocked(researchApi.datasets).mockResolvedValue([dataset]);
  vi.mocked(researchApi.dataset).mockResolvedValue(dataset);
  vi.mocked(researchApi.runs).mockResolvedValue([run]);
  vi.mocked(researchApi.run).mockResolvedValue(run);
  vi.mocked(researchApi.results).mockResolvedValue(results);
});
it("restores an immutable completed run from URL without posting another job and preserves null Hit@5", async () => {
  render(
    <MemoryRouter initialEntries={["/admin/research?run=r1"]}>
      <ResearchPage />
      <Location />
    </MemoryRouter>,
  );
  expect(
    await screen.findByText("So sánh cấu hình truy xuất"),
  ).toBeInTheDocument();
  expect(researchApi.run).toHaveBeenCalledWith("r1", expect.any(AbortSignal));
  expect(researchApi.startRun).not.toHaveBeenCalled();
  expect(screen.getByTestId("url")).toHaveTextContent("dataset=ds");
  const row = screen.getByText("c3", { selector: "td" }).closest("tr");
  expect(row?.textContent).toContain("0,0%");
  expect(row?.textContent).toContain("Chưa đo");
});
it("polls persisted jobs to completion", async () => {
  vi.mocked(researchApi.run)
    .mockResolvedValueOnce({ ...run, status: "RUNNING", stage: "Truy xuất" })
    .mockResolvedValue(run);
  render(
    <MemoryRouter initialEntries={["/admin/research?dataset=ds&run=r1"]}>
      <ResearchPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Tiến độ: Truy xuất")).toBeInTheDocument();
  expect(
    await screen.findByText(
      "So sánh cấu hình truy xuất",
      {},
      { timeout: 3500 },
    ),
  ).toBeInTheDocument();
  expect(researchApi.run).toHaveBeenCalledTimes(2);
});
it("shows a recoverable permission error instead of an empty success state", async () => {
  vi.mocked(researchApi.datasets).mockRejectedValueOnce(
    new Error("Bạn không có quyền thực hiện thao tác này."),
  );
  render(
    <MemoryRouter>
      <ResearchPage />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Bạn không có quyền",
  );
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  await waitFor(() => expect(researchApi.datasets).toHaveBeenCalledTimes(2));
  expect(
    await screen.findByRole("heading", {
      name: "2. Câu hỏi & kiểm tra dữ liệu",
    }),
  ).toBeInTheDocument();
});
it("aborts pending run polling when leaving the page", async () => {
  vi.mocked(researchApi.run).mockResolvedValue({
    ...run,
    status: "RUNNING",
    stage: "Truy xuất",
  });
  const { unmount } = render(
    <MemoryRouter initialEntries={["/admin/research?dataset=ds&run=r1"]}>
      <ResearchPage />
    </MemoryRouter>,
  );
  await screen.findByText("Tiến độ: Truy xuất");
  const signal = vi.mocked(researchApi.run).mock.calls[0][1];
  unmount();
  expect(signal?.aborted).toBe(true);
  expect(researchApi.results).not.toHaveBeenCalled();
});
it("restores an active dataset job even when the URL initially only selects its dataset", async () => {
  vi.mocked(researchApi.runs).mockResolvedValue([
    { ...run, status: "RUNNING" },
  ]);
  vi.mocked(researchApi.run).mockResolvedValue({
    ...run,
    status: "RUNNING",
    stage: "Truy xuất",
  });
  render(
    <MemoryRouter initialEntries={["/admin/research?dataset=ds"]}>
      <ResearchPage />
      <Location />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Tiến độ: Truy xuất")).toBeInTheDocument();
  expect(screen.getByTestId("url")).toHaveTextContent("run=r1");
  expect(researchApi.startRun).not.toHaveBeenCalled();
});
