import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ResearchDatasetEditor } from "./ResearchDatasetEditor";
import { ManualScoring } from "./ManualScoring";
import { ResearchRunPanel } from "./ResearchRunPanel";
import { ResearchResults as ResultsView } from "./ResearchResults";
import type {
  ResearchDataset,
  ResearchRun,
  ResearchResults,
  ResearchDocument,
} from "../../api/researchApi";

const documents: ResearchDocument[] = [
  {
    id: "d1",
    file_name: "Bài học.pdf",
    subject_id: "s1",
    subject_name: "Cơ sở dữ liệu",
    visibility: "PUBLIC",
    uploader_id: "u1",
    page_count: 12,
    file_size: 1200,
  },
  {
    id: "d2",
    file_name: "Bài học.pdf",
    subject_id: "s2",
    subject_name: "Mạng máy tính",
    visibility: "SUBJECT",
    uploader_id: "u2",
    page_count: 8,
    file_size: 800,
  },
];
const dataset: ResearchDataset = {
  id: "ds",
  name: "Đánh giá",
  document_ids: ["d1", "d2"],
  revision: 3,
  created_at: "",
  updated_at: "",
  questions: [
    {
      question_id: "q1",
      question: "Khóa chính là gì?",
      reference_answer: "Định danh duy nhất.",
      expected_document_id: "d1",
      expected_document_name: "Bài học.pdf",
      expected_page_number: "2",
      question_type: "DEFINITION",
      notes: "",
    },
  ],
  validation: {
    valid: true,
    valid_rows: 1,
    invalid_rows: 0,
    question_type_counts: { DEFINITION: 1 },
    errors: [],
  },
};
const run: ResearchRun = {
  id: "r1",
  dataset_id: "ds",
  dataset_revision: 3,
  kind: "RETRIEVAL",
  status: "COMPLETED",
  experiment_ids: ["c1"],
  experiment_id: null,
  source_run_id: null,
  created_at: "",
  started_at: null,
  finished_at: null,
  error: null,
  stage: null,
};
const results: ResearchResults = {
  run: { ...run, kind: "GENERATION" },
  retrieval: [],
  ranking: [],
  generation: [
    {
      question_id: "q1",
      question: "Khóa chính là gì?",
      question_type: "DEFINITION",
      reference_answer: "Tham chiếu bất biến",
      system_answer: "Câu trả lời thực tế",
      experiment_id: "c1",
      sources: [],
      latency_ms: 10,
      retrieval_latency_ms: 2,
      llm_latency_ms: 8,
    },
  ],
  out_of_scope_results: [],
  manual_scores: {
    revision: 4,
    rows: [
      {
        question_id: "q1",
        question_type: "DEFINITION",
        reference_answer: "Tham chiếu bất biến",
        system_answer: "Câu trả lời thực tế",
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
describe("research workflow", () => {
  it("selects a source by identity despite duplicate names and saves all eight raw fields with revision", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(
      <ResearchDatasetEditor
        dataset={dataset}
        documents={documents}
        busy={false}
        onSave={save}
        onImport={vi.fn()}
        onValidate={vi.fn()}
        onDownload={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText("Nguồn câu hỏi 1"), {
      target: { value: "d2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu câu hỏi" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        [
          {
            ...dataset.questions[0],
            expected_document_id: "d2",
            expected_document_name: "Bài học.pdf",
          },
        ],
        3,
      ),
    );
    expect(
      screen.getByRole("option", { name: /Mạng máy tính/ }),
    ).toBeInTheDocument();
  });
  it("keeps unscored cells null and saves only human rubric/notes against immutable answers", async () => {
    const save = vi.fn().mockResolvedValue(results);
    render(<ManualScoring results={results} onSave={save} />);
    expect(screen.getByLabelText("Độ đúng")).toHaveValue("");
    expect(screen.getAllByText("Câu trả lời thực tế").length).toBeGreaterThan(
      0,
    );
    expect(
      screen.queryByDisplayValue("Câu trả lời thực tế"),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Độ đúng"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("Ghi chú chấm điểm"), {
      target: { value: "Cần kiểm tra nguồn" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu điểm" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith("q1", {
        correctness_score: 0,
        faithfulness_score: null,
        citation_score: null,
        notes: "Cần kiểm tra nguồn",
        expected_revision: 4,
      }),
    );
  });
  it("requires explicit completed retrieval provenance and guards duplicate run submissions", async () => {
    const start = vi.fn(() => new Promise<ResearchRun>(() => {}));
    render(
      <ResearchRunPanel
        dataset={dataset}
        configs={[
          { experiment_id: "c1", chunk_size: 500, chunk_overlap: 50, top_k: 3 },
        ]}
        runs={[run]}
        selectedRun={null}
        busy={false}
        dirty={false}
        onStart={start}
        onSelect={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText("Loại đánh giá"), {
      target: { value: "GENERATION" },
    });
    expect(
      screen.getByRole("button", { name: "Bắt đầu đánh giá" }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Lượt truy xuất nguồn"), {
      target: { value: "r1" },
    });
    fireEvent.change(screen.getByLabelText("Cấu hình đã đo"), {
      target: { value: "c1" },
    });
    const startButton = screen.getByRole("button", {
      name: "Bắt đầu đánh giá",
    });
    fireEvent.click(startButton);
    fireEvent.click(startButton);
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(start).toHaveBeenCalledWith({
      dataset_id: "ds",
      kind: "GENERATION",
      source_run_id: "r1",
      experiment_id: "c1",
    });
  });
});
it("preserves unsaved human scores when optimistic revision saving fails", async () => {
  const save = vi
    .fn()
    .mockRejectedValue(
      new Error("Điểm đã thay đổi. Tải lại trước khi chấm tiếp."),
    );
  render(<ManualScoring results={results} onSave={save} />);
  fireEvent.change(screen.getByLabelText("Độ đúng"), {
    target: { value: "1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Lưu điểm" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Điểm đã thay đổi",
  );
  expect(screen.getByLabelText("Độ đúng")).toHaveValue("1");
  expect(screen.queryByText("Đã lưu điểm.")).not.toBeInTheDocument();
});
it("renders generated Markdown in manual scoring without changing reference text or scores", () => {
  const answer = "## Khái niệm\n\n**Khóa chính** định danh duy nhất.";
  render(
    <ManualScoring
      results={{
        ...results,
        manual_scores: {
          ...results.manual_scores!,
          rows: [{ ...results.manual_scores!.rows[0], system_answer: answer }],
        },
      }}
      onSave={vi.fn()}
    />,
  );
  expect(
    screen.getByRole("heading", { name: "Khái niệm", level: 2 }),
  ).toBeInTheDocument();
  expect(screen.getByText("Tham chiếu bất biến")).toBeInTheDocument();
  expect(screen.getByLabelText("Độ đúng")).toHaveValue("");
});
it("counts zero rubric scores as completed while excluding a partially scored answer", () => {
  const first = results.manual_scores!.rows[0];
  const input: ResearchResults = {
    ...results,
    manual_scores: {
      revision: 4,
      summary: {},
      rows: [
        {
          ...first,
          correctness_score: 0,
          faithfulness_score: 0,
          citation_score: 0,
        },
        {
          ...first,
          question_id: "q2",
          correctness_score: 2,
          faithfulness_score: null,
          citation_score: 0,
        },
      ],
    },
  };
  const original = structuredClone(input);
  render(<ResultsView results={input} onSaveScore={vi.fn()} />);
  const coverage = screen.getByLabelText("Phạm vi kết quả của lượt đánh giá");
  expect(within(coverage).getByText("1/2 câu")).toBeInTheDocument();
  expect(screen.getByLabelText("Độ đúng")).toHaveValue("0");
  expect(input).toEqual(original);
});
it.each([
  ["vector", "Vector"],
  ["hybrid-bm25-vector-rrf", "Kết hợp từ khóa và ngữ nghĩa"],
] as const)(
  "shows the recorded %s retrieval mode in reproducibility information",
  (mode, label) => {
    render(
      <ResultsView
        results={{ ...results, model_information: { retrieval_mode: mode } }}
        onSaveScore={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Thông tin mô hình và khả năng tái lập"));
    expect(
      screen.getByRole("row", { name: `Chế độ truy xuất ${label}` }),
    ).toBeInTheDocument();
  },
);
const legacyModelInformation: ResearchResults["model_information"][] = [
  null,
  {},
  { hybrid_enabled: true },
];
it.each(legacyModelInformation)(
  "does not infer a retrieval mode from legacy model information %j",
  (information) => {
    render(
      <ResultsView
        results={{ ...results, model_information: information }}
        onSaveScore={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Thông tin mô hình và khả năng tái lập"));
    expect(
      screen.getByRole("row", { name: "Chế độ truy xuất Chưa ghi nhận" }),
    ).toBeInTheDocument();
  },
);
it("shows native text provenance only when OCR is explicitly disabled", () => {
  const input: ResearchResults = {
    ...results,
    model_information: { retrieval_mode: "vector", ocr_enabled: false },
  };
  const original = structuredClone(input);
  const view = render(<ResultsView results={input} onSaveScore={vi.fn()} />);
  fireEvent.click(screen.getByText("Thông tin mô hình và khả năng tái lập"));
  expect(screen.getByText("Văn bản gốc, không OCR")).toBeInTheDocument();
  expect(input).toEqual(original);

  const unknownNativeText: ResearchResults["model_information"][] = [
    {},
    { ocr_enabled: null },
    { ocr_enabled: true },
  ];
  for (const information of unknownNativeText) {
    view.rerender(
      <ResultsView
        results={{ ...results, model_information: information }}
        onSaveScore={vi.fn()}
      />,
    );
    expect(
      screen.queryByText("Văn bản gốc, không OCR"),
    ).not.toBeInTheDocument();
  }
});
