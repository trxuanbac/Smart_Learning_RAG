import { useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { answerQualityApi } from "../../api/answerQualityApi";
import {
  researchApi,
  type ResearchResults as Results,
  type ScoreInput,
} from "../../api/researchApi";
import { ResearchResults } from "./ResearchResults";
import { chooseOption } from "../../test/choose";

// PDF.js rendering is covered in the browser; retain the real source dialog.
vi.mock("../PdfDocumentViewer", () => ({
  PdfDocumentViewer: ({ initialPage }: { initialPage: number }) => (
    <div role="region" aria-label={`Nguồn PDF trang ${initialPage}`} />
  ),
}));

const source = {
  document_id: "document",
  document_name: "Nguồn.pdf",
  page_number: 3,
  chunk_id: "frozen-chunk",
  chunk_index: 0,
  text: "Khóa chính định danh duy nhất.",
  rank: 1,
  score: 0.8,
};
const results: Results = {
  run: {
    id: "g1",
    dataset_id: "dataset",
    dataset_revision: 1,
    kind: "GENERATION",
    status: "COMPLETED",
    experiment_ids: [],
    experiment_id: "baseline",
    source_run_id: "retrieval",
    created_at: "",
    started_at: null,
    finished_at: null,
    error: null,
    stage: null,
  },
  retrieval: [],
  ranking: [],
  generation: [
    {
      question_id: "Q1",
      question: "Khóa chính là gì?",
      question_type: "DEFINITION",
      reference_answer: "Định danh duy nhất.",
      system_answer: "Khóa chính định danh duy nhất.",
      experiment_id: "baseline",
      sources: [source],
      latency_ms: 10,
      retrieval_latency_ms: 2,
      llm_latency_ms: 8,
    },
  ],
  out_of_scope_results: [],
  manual_scores: {
    revision: 0,
    rows: [
      {
        question_id: "Q1",
        question_type: "DEFINITION",
        reference_answer: "Định danh duy nhất.",
        system_answer: "Khóa chính định danh duy nhất.",
        correctness_score: null,
        faithfulness_score: null,
        citation_score: null,
        notes: "",
      },
    ],
    summary: { total_questions: 1 },
  },
  citation: null,
  out_of_scope: null,
  performance: null,
  artifacts: [],
  model_information: null,
};

beforeEach(() => {
  vi.spyOn(answerQualityApi, "get").mockImplementation(async (runId) => ({
    run_id: runId,
    revision: 0,
    input_fingerprint: "fixture-fingerprint",
    current_reviewer_id: "admin",
    judge_enabled: false,
    judge_model: { provider: "gemini", model: "fixture", prompt_version: "v1" },
    questions: [],
    summary: { human: {}, ai: {} },
    agreement: [],
    events: [],
  }));
  vi.spyOn(researchApi, "sourcePdf").mockResolvedValue(
    new Blob(["fixture PDF"], { type: "application/pdf" }),
  );
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn(() => "blob:frozen-source");
      static revokeObjectURL = vi.fn();
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("manual scoring and answer quality have distinct sibling identities for the same run", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const view = render(
    <ResearchResults results={results} onSaveScore={vi.fn()} />,
  );
  await screen.findByText("Chưa có câu trả lời để đánh giá trong lượt này.");
  view.rerender(
    <ResearchResults results={{ ...results }} onSaveScore={vi.fn()} />,
  );
  expect(
    screen.getAllByRole("region", { name: "Chấm điểm thủ công" }),
  ).toHaveLength(1);
  expect(
    screen.getAllByRole("heading", { name: "Đánh giá chất lượng câu trả lời" }),
  ).toHaveLength(1);
  expect(
    errors.mock.calls.filter((args) =>
      args.some(
        (value) => typeof value === "string" && value.includes("same key"),
      ),
    ),
  ).toHaveLength(0);
});

test("saving a manual score reconciles one usable panel and keeps frozen source evidence openable", async () => {
  let resolveSave!: (value: Results) => void;
  const saved = new Promise<Results>((resolve) => {
    resolveSave = resolve;
  });
  const saveScore = vi.fn((_questionId: string, _input: ScoreInput) => saved);
  function Workflow() {
    const [current, setCurrent] = useState(results);
    return (
      <ResearchResults
        results={current}
        onSaveScore={async (questionId, input) => {
          const next = await saveScore(questionId, input);
          setCurrent(next);
          return next;
        }}
      />
    );
  }
  const user = userEvent.setup();
  render(<Workflow />);
  await screen.findByText("Chưa có câu trả lời để đánh giá trong lượt này.");
  await chooseOption(
    user,
    screen.getByRole("combobox", { name: "Độ đúng" }),
    "0",
  );
  await user.type(
    screen.getByLabelText("Ghi chú chấm điểm"),
    "Đã đối chiếu nguồn.",
  );
  await user.click(screen.getByRole("button", { name: "Lưu điểm" }));
  expect(screen.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();
  expect(saveScore).toHaveBeenCalledWith("Q1", {
    correctness_score: 0,
    faithfulness_score: null,
    citation_score: null,
    notes: "Đã đối chiếu nguồn.",
    expected_revision: 0,
  });
  await act(async () => {
    resolveSave({
      ...results,
      manual_scores: {
        ...results.manual_scores!,
        revision: 1,
        rows: [
          {
            ...results.manual_scores!.rows[0],
            correctness_score: 0,
            notes: "Đã đối chiếu nguồn.",
          },
        ],
      },
    });
    await saved;
  });
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Đang lưu…" }),
    ).not.toBeInTheDocument(),
  );
  const panels = screen.getAllByRole("region", { name: "Chấm điểm thủ công" });
  expect(panels).toHaveLength(1);
  expect(within(panels[0]).getByLabelText("Độ đúng")).toHaveValue("0");
  expect(within(panels[0]).getByLabelText("Ghi chú chấm điểm")).toHaveValue(
    "Đã đối chiếu nguồn.",
  );
  expect(
    within(panels[0]).getByRole("button", { name: "Lưu điểm" }),
  ).toBeDisabled();
  await user.click(
    within(panels[0]).getByRole("button", { name: "Xem nguồn Nguồn.pdf" }),
  );
  const dialog = await screen.findByRole("dialog", { name: "Nguồn.pdf" });
  expect(
    await within(dialog).findByRole("region", { name: "Nguồn PDF trang 3" }),
  ).toBeVisible();
  expect(researchApi.sourcePdf).toHaveBeenCalledWith("g1", "document");
});
