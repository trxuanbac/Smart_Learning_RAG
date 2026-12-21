import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { ResearchResults as Results } from "../../api/researchApi";
import { ResearchResults } from "./ResearchResults";

const run = {
  id: "run-quality",
  dataset_id: "dataset",
  dataset_revision: 1,
  kind: "GENERATION" as const,
  status: "COMPLETED" as const,
  experiment_ids: [],
  experiment_id: "baseline",
  source_run_id: "retrieval",
  created_at: "2026-11-01T00:00:00Z",
  started_at: null,
  finished_at: null,
  error: null,
  stage: null,
};
const result: Results = {
  run,
  retrieval: [],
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
afterEach(() => vi.unstubAllGlobals());

test("completed generation results expose a separate quality review workflow without fabricating scores", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            run_id: run.id,
            revision: 0,
            input_fingerprint: "hash",
            current_reviewer_id: "admin",
            judge_enabled: false,
            judge_model: {
              provider: "gemini",
              model: "configured-model",
              prompt_version: "v1",
            },
            questions: [],
            summary: { human: {}, ai: {} },
            agreement: [],
            events: [],
          }),
          { headers: { "content-type": "application/json" } },
        ),
    ),
  );
  render(<ResearchResults results={result} onSaveScore={vi.fn()} />);
  expect(
    await screen.findByRole("heading", {
      name: "Đánh giá chất lượng câu trả lời",
    }),
  ).toBeVisible();
  expect(
    await screen.findByText("Chưa có câu trả lời để đánh giá trong lượt này."),
  ).toBeVisible();
  expect(screen.queryByText(/100%/)).not.toBeInTheDocument();
});

import { fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AnswerQualityPanel } from "./AnswerQualityPanel";
import type {
  AnswerQualityState,
  QualityReviewInput,
} from "../../api/answerQualityApi";
import { chooseOption } from "../../test/choose";

const source = {
  document_id: "document",
  document_name: "Nguồn.pdf",
  page_number: 3,
  chunk_id: "trusted-chunk",
  chunk_index: 0,
  text: "Máy chủ dùng PostgreSQL để lưu dữ liệu.",
  rank: 1,
  score: 0.8,
};
const emptyCriteria = {
  correctness: null,
  faithfulness: null,
  relevance: null,
  completeness: null,
  refusal: null,
};
function qualityState(
  overrides: Partial<AnswerQualityState> = {},
): AnswerQualityState {
  return {
    run_id: run.id,
    revision: 0,
    input_fingerprint: "hash",
    current_reviewer_id: "admin",
    judge_enabled: false,
    judge_model: {
      provider: "gemini",
      model: "configured-model",
      prompt_version: "v1",
    },
    questions: [
      {
        question_id: "Q001",
        question: "Máy chủ dùng gì?",
        reference_answer: "PostgreSQL.",
        system_answer: "Máy chủ dùng PostgreSQL. [Nguồn](source:trusted-chunk)",
        question_type: "FACTUAL",
        sources: [source],
        reviews: [],
        ai_assessments: [],
      },
    ],
    summary: {
      human: {
        correctness: {
          value: null,
          numerator: null,
          denominator: 0,
          sample_count: 0,
        },
      },
      ai: {},
    },
    agreement: [],
    events: [],
    ...overrides,
  };
}
function response(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}
function transport(initial = qualityState()) {
  let current = initial;
  const writes: QualityReviewInput[] = [];
  const judges: unknown[] = [];
  const fetch = vi.fn(
    async (_input: RequestInfo | URL, options?: RequestInit) => {
      if (options?.method === "PUT") {
        const body = JSON.parse(String(options.body)) as QualityReviewInput;
        writes.push(body);
        current = {
          ...current,
          revision: current.revision + 1,
          questions: current.questions.map((question) => ({
            ...question,
            reviews: [
              {
                reviewer_id: "admin",
                reviewer_name: "Người đánh giá",
                reviewed_at: "2026-11-01T00:00:00Z",
                ...body,
              },
            ],
          })),
        };
      }
      if (options?.method === "POST")
        judges.push(JSON.parse(String(options.body)));
      return response(current);
    },
  );
  vi.stubGlobal("fetch", fetch);
  return { fetch, writes, judges };
}
const ready = () =>
  screen.findByRole("button", { name: "Lưu bản chấm chất lượng" });

test("does not auto-grade or call a judge and preserves zero versus blank human rubric cells", async () => {
  const api = transport();
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  expect(
    screen.getByRole("button", { name: "Đánh giá AI cho câu này" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("checkbox", {
      name: "Đã liệt kê đủ luận điểm cần đánh giá",
    }),
  ).not.toBeChecked();
  expect(
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
  ).toHaveValue("");
  await chooseOption(
    userEvent,
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
    "0",
  );
  await userEvent.click(await ready());
  await screen.findByText(
    "Đã lưu bản chấm của bạn. Câu trả lời và điểm cũ được giữ nguyên.",
  );
  expect(api.writes).toHaveLength(1);
  expect(api.writes[0]).toMatchObject({
    expected_revision: 0,
    decision: "DRAFT",
    verified_against_sources: false,
    assessment: {
      criteria: { ...emptyCriteria, correctness: 0 },
      claims: [],
      claims_complete: false,
    },
  });
  expect(api.writes[0]).not.toHaveProperty("reviewer_id");
  expect(api.judges).toHaveLength(0);
});

test("approving a review requires explicit verification of original sources", async () => {
  const api = transport();
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  await chooseOption(
    userEvent,
    screen.getByRole("combobox", { name: "Trạng thái bản chấm" }),
    "APPROVED",
  );
  await userEvent.click(await ready());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "đối chiếu tài liệu nguồn",
  );
  expect(api.writes).toHaveLength(0);
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Tôi đã đối chiếu câu trả lời, luận điểm và bằng chứng với tài liệu nguồn",
    }),
  );
  await chooseOption(
    userEvent,
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
    "1",
  );
  await userEvent.click(await ready());
  await waitFor(() => expect(api.writes).toHaveLength(1));
  expect(api.writes[0]).toMatchObject({
    decision: "APPROVED",
    verified_against_sources: true,
  });
});

test("claim annotations reject invented answer and evidence quotes before sending a review", async () => {
  const api = transport();
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  await userEvent.click(screen.getByRole("button", { name: "Thêm luận điểm" }));
  fireEvent.change(screen.getByLabelText("Luận điểm 1: nội dung"), {
    target: { value: "Máy chủ dùng PostgreSQL." },
  });
  fireEvent.change(screen.getByLabelText("Luận điểm 1: đoạn trả lời"), {
    target: { value: "Máy chủ dùng Oracle." },
  });
  await userEvent.click(await ready());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "có nguyên văn trong câu trả lời",
  );
  expect(api.writes).toHaveLength(0);
  fireEvent.change(screen.getByLabelText("Luận điểm 1: đoạn trả lời"), {
    target: { value: "Máy chủ dùng PostgreSQL." },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Thêm bằng chứng" }),
  );
  fireEvent.change(screen.getByLabelText("Luận điểm 1: trích bằng chứng 1"), {
    target: { value: "Một bằng chứng không tồn tại" },
  });
  await userEvent.click(await ready());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Bằng chứng phải có nguyên văn",
  );
  expect(api.writes).toHaveLength(0);
  fireEvent.change(screen.getByLabelText("Luận điểm 1: trích bằng chứng 1"), {
    target: { value: source.text },
  });
  await chooseOption(
    userEvent,
    screen.getByLabelText("Luận điểm 1: mức hỗ trợ"),
    "SUPPORTED",
  );
  await userEvent.click(await ready());
  await waitFor(() => expect(api.writes).toHaveLength(1));
  expect(api.writes[0].assessment.claims[0]).toMatchObject({
    evidence_ids: [source.chunk_id],
    evidence_quotes: [{ chunk_id: source.chunk_id, quote: source.text }],
    citation_reviewed: false,
  });
});

test("AI review requires a deliberate sharing confirmation and sends no hidden approval", async () => {
  const api = transport(qualityState({ judge_enabled: true }));
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  const judge = screen.getByRole("button", { name: "Đánh giá AI cho câu này" });
  expect(judge).toBeDisabled();
  expect(api.judges).toHaveLength(0);
  await userEvent.click(
    screen.getByRole("checkbox", { name: /Tôi đồng ý gửi câu hỏi/ }),
  );
  await userEvent.click(judge);
  await screen.findByText(
    "Đã nhận kết quả hỗ trợ từ AI; kết quả này chưa được con người phê duyệt.",
  );
  expect(api.judges).toEqual([
    { expected_revision: 0, allow_external_processing: true },
  ]);
  expect(api.writes).toHaveLength(0);
  expect(
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
  ).toHaveValue("");
  expect(
    screen.getByRole("checkbox", { name: /Tôi đồng ý gửi câu hỏi/ }),
  ).not.toBeChecked();
});

test("a failed fetch remains recoverable and never presents an empty response as measured quality", async () => {
  const api = vi
    .fn()
    .mockResolvedValueOnce(response({ detail: "Temporarily unavailable" }, 503))
    .mockResolvedValueOnce(response(qualityState()));
  vi.stubGlobal("fetch", api);
  render(<AnswerQualityPanel runId={run.id} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Máy chủ chưa xử lý được yêu cầu",
  );
  expect(
    screen.queryByRole("button", { name: "Lưu bản chấm chất lượng" }),
  ).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  await ready();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(api).toHaveBeenCalledTimes(2);
});

test("changing run ignores an old delayed quality response", async () => {
  let resolveOld!: (response: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      url.includes("old-run")
        ? new Promise<Response>((resolve) => {
            resolveOld = resolve;
          })
        : Promise.resolve(response(qualityState({ run_id: "new-run" }))),
    ),
  );
  const view = render(<AnswerQualityPanel runId="old-run" />);
  view.rerender(<AnswerQualityPanel runId="new-run" />);
  await ready();
  resolveOld(
    response(
      qualityState({
        run_id: "old-run",
        questions: [
          {
            ...qualityState().questions[0],
            question: "Câu hỏi cũ không được hiển thị",
          },
        ],
      }),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByText("Câu hỏi cũ không được hiển thị")).toBeNull(),
  );
  expect(
    screen.getByRole("combobox", { name: "Câu hỏi đánh giá chất lượng" }),
  ).toHaveValue("Q001");
});

test("completed out-of-scope results use the same independent quality workflow", async () => {
  transport(qualityState({ questions: [] }));
  render(
    <ResearchResults
      results={{ ...result, run: { ...run, kind: "OUT_OF_SCOPE" } }}
      onSaveScore={vi.fn()}
    />,
  );
  expect(
    await screen.findByRole("heading", {
      name: "Đánh giá chất lượng câu trả lời",
    }),
  ).toBeVisible();
  expect(
    await screen.findByText("Chưa có câu trả lời để đánh giá trong lượt này."),
  ).toBeVisible();
});

test("a pending machine assessment is visible and cannot be submitted twice", async () => {
  const state = qualityState({ judge_enabled: true });
  state.questions[0].ai_assessments = [
    {
      id: "pending-attempt",
      created_at: "2026-11-01T00:00:00Z",
      status: "PROCESSING",
    },
  ];
  const api = transport(state);
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Một lượt đánh giá AI đang được xử lý",
  );
  expect(
    screen.getByRole("button", { name: "Đánh giá AI cho câu này" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("checkbox", { name: /Tôi đồng ý gửi câu hỏi/ }),
  ).toBeDisabled();
  await userEvent.click(screen.getByText("Đánh giá hỗ trợ bởi AI · 1 lượt"));
  expect(screen.getByText("Đánh giá AI đang xử lý")).toBeVisible();
  expect(api.judges).toHaveLength(0);
});

test("failed AI attempts reload real server history and revision without assigning scores", async () => {
  let failed = false;
  const initial = qualityState({ judge_enabled: true });
  const stateAfterFailure = qualityState({ judge_enabled: true, revision: 2 });
  stateAfterFailure.questions[0].ai_assessments = [
    {
      id: "failed-attempt",
      created_at: "2026-11-01T00:00:00Z",
      status: "FAILED",
      error_type: "LLMError",
    },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        failed = true;
        return response({ detail: "No model output" }, 502);
      }
      return response(failed ? stateAfterFailure : initial);
    }),
  );
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  await userEvent.click(
    screen.getByRole("checkbox", { name: /Tôi đồng ý gửi câu hỏi/ }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Đánh giá AI cho câu này" }),
  );
  await screen.findByText("Phiên bản đánh giá 2");
  await userEvent.click(screen.getByText("Đánh giá hỗ trợ bởi AI · 1 lượt"));
  expect(screen.getByText(/Lỗi đánh giá: LLMError/)).toBeVisible();
  expect(
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
  ).toHaveValue("");
  expect(
    screen.getByRole("checkbox", { name: /Tôi đồng ý gửi câu hỏi/ }),
  ).not.toBeChecked();
});

test("editing a review prevents question switches until the user deliberately discards it", async () => {
  const state = qualityState();
  state.questions.push({
    ...state.questions[0],
    question_id: "Q002",
    question: "Một câu khác?",
  });
  transport(state);
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  await chooseOption(
    userEvent,
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
    "2",
  );
  expect(
    screen.getByRole("combobox", { name: "Câu hỏi đánh giá chất lượng" }),
  ).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Bỏ thay đổi" }));
  expect(
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
  ).toHaveValue("");
  expect(
    screen.getByRole("combobox", { name: "Câu hỏi đánh giá chất lượng" }),
  ).toBeEnabled();
  await chooseOption(
    userEvent,
    screen.getByRole("combobox", { name: "Câu hỏi đánh giá chất lượng" }),
    "Q002",
  );
  expect(
    screen.getByRole("heading", { name: "Q002 · Một câu khác?" }),
  ).toBeVisible();
});

test("a stale write preserves the draft rather than overwriting another reviewer", async () => {
  const api = vi.fn(async (_url: string, options?: RequestInit) =>
    options?.method === "PUT"
      ? response(
          { detail: "Bản chấm đã thay đổi. Hãy tải lại trước khi lưu." },
          409,
        )
      : response(qualityState()),
  );
  vi.stubGlobal("fetch", api);
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  await chooseOption(
    userEvent,
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
    "0",
  );
  await userEvent.click(await ready());
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(
    screen.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
  ).toHaveValue("0");
  expect(
    screen.getByRole("combobox", { name: "Câu hỏi đánh giá chất lượng" }),
  ).toBeDisabled();
  expect(
    screen.queryByText(
      "Đã lưu bản chấm của bạn. Câu trả lời và điểm cũ được giữ nguyên.",
    ),
  ).toBeNull();
});

test("claim offsets use Unicode characters consistently with server validation", async () => {
  const state = qualityState();
  state.questions[0].system_answer = "🧠 Máy chủ dùng PostgreSQL.";
  const api = transport(state);
  render(<AnswerQualityPanel runId={run.id} />);
  await ready();
  await userEvent.click(screen.getByRole("button", { name: "Thêm luận điểm" }));
  fireEvent.change(screen.getByLabelText("Luận điểm 1: nội dung"), {
    target: { value: "Máy chủ dùng PostgreSQL." },
  });
  fireEvent.change(screen.getByLabelText("Luận điểm 1: đoạn trả lời"), {
    target: { value: "Máy chủ dùng PostgreSQL." },
  });
  await userEvent.click(
    screen.getByText("Vị trí đoạn lặp lại trong câu trả lời"),
  );
  fireEvent.change(screen.getByLabelText("Luận điểm 1: vị trí bắt đầu"), {
    target: { value: "2" },
  });
  fireEvent.change(screen.getByLabelText("Luận điểm 1: vị trí kết thúc"), {
    target: { value: "26" },
  });
  await userEvent.click(await ready());
  await waitFor(() => expect(api.writes).toHaveLength(1));
  expect(api.writes[0].assessment.claims[0]).toMatchObject({
    answer_start: 2,
    answer_end: 26,
  });
});
