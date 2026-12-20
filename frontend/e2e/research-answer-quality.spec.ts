/** Synthetic UI fixtures only; this test never evaluates research data or calls a provider. */
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import type {
  AnswerQualityState,
  QualityAssessment,
  QualityReviewInput,
} from "../src/api/answerQualityApi";
import { chooseOption } from "./choose";

const source = {
  document_id: "fixture-doc",
  document_name: "Nguồn kiểm thử giao diện.pdf",
  page_number: 3,
  chunk_id: "fixture-chunk",
  chunk_index: 0,
  text: "Khóa chính định danh duy nhất một bản ghi trong bảng.",
  score: 0.8,
  rank: 1,
};
const systemAnswer = `${source.text} [Nguồn](source:${source.chunk_id})`;
const criteria = {
  correctness: null,
  faithfulness: null,
  relevance: null,
  completeness: null,
  refusal: null,
};
const question = {
  question_id: "Q001",
  question: "Khóa chính là gì?",
  reference_answer: source.text,
  expected_document_id: source.document_id,
  expected_document_name: source.document_name,
  expected_page_number: 3,
  question_type: "DEFINITION",
  notes: "SYNTHETIC_UI_FIXTURE_NOT_RESEARCH_DATA",
};
const dataset = {
  id: "quality-fixture-dataset",
  name: "Kiểm thử giao diện chất lượng — dữ liệu tổng hợp",
  revision: 1,
  document_ids: [source.document_id],
  questions: [question],
  created_at: "",
  updated_at: "",
  validation: {
    valid: true,
    valid_rows: 1,
    invalid_rows: 0,
    question_type_counts: { DEFINITION: 1 },
    errors: [],
  },
};
const run = {
  id: "quality-fixture-run",
  dataset_id: dataset.id,
  dataset_revision: 1,
  kind: "GENERATION",
  status: "COMPLETED",
  experiment_ids: [],
  experiment_id: "fixture-config",
  source_run_id: "fixture-retrieval",
  created_at: "",
  started_at: null,
  finished_at: null,
  error: null,
  stage: null,
};
const machineAssessment: QualityAssessment = {
  criteria: { ...criteria, relevance: 2 },
  behavior: "ANSWERED",
  claims_complete: false,
  claims: [],
};
const unscored = () =>
  Object.fromEntries(
    Object.keys(criteria).map((name) => [
      name,
      { value: null, numerator: null, denominator: 0, sample_count: 0 },
    ]),
  );

async function fixture(page: Page) {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "smart-learning-rag.access-token",
      "synthetic-quality-session",
    ),
  );
  let state: AnswerQualityState = {
    run_id: run.id,
    revision: 0,
    input_fingerprint: "a".repeat(64),
    current_reviewer_id: "quality-reviewer",
    judge_enabled: false,
    judge_model: {
      provider: "gemini",
      model: "synthetic-model-not-called",
      prompt_version: "answer-quality-v1",
    },
    questions: [
      {
        question_id: question.question_id,
        question: question.question,
        reference_answer: question.reference_answer,
        system_answer: systemAnswer,
        question_type: question.question_type,
        expected_behavior: null,
        sources: [source],
        reviews: [],
        ai_assessments: [],
      },
    ],
    summary: { human: unscored(), ai: unscored() },
    agreement: [],
    events: [],
  };
  const commands: QualityReviewInput[] = [];
  const judgeCalls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path === `/research/runs/${run.id}/quality/reviews/Q001`) {
      expect(request.method()).toBe("PUT");
      const input = request.postDataJSON() as QualityReviewInput;
      commands.push(input);
      expect(input.expected_revision).toBe(state.revision);
      expect(input.verified_against_sources).toBe(true);
      expect(input.assessment.claims[0].answer_quote).toBe(systemAnswer);
      expect(input.assessment.claims[0].evidence_quotes[0].quote).toBe(
        source.text,
      );
      expect(input).not.toHaveProperty("reviewer_id");
      const review = {
        reviewer_id: "quality-reviewer",
        reviewer_name: "Người chấm kiểm thử",
        reviewed_at: "2026-11-01T09:00:00Z",
        ...input,
      };
      state = {
        ...state,
        revision: state.revision + 1,
        questions: [{ ...state.questions[0], reviews: [review] }],
        summary: {
          ...state.summary,
          human: {
            ...unscored(),
            correctness: {
              value: 0,
              numerator: 0,
              denominator: 2,
              sample_count: 1,
            },
          },
        },
        events: [
          {
            revision: state.revision + 1,
            question_id: "Q001",
            kind: "HUMAN_REVIEW",
            ...review,
          },
        ],
      };
      return route.fulfill({ headers, json: state });
    }
    if (path.includes("/quality/judge/")) {
      judgeCalls.push(path);
      throw new Error("This browser test must not call even a mocked judge.");
    }
    if (request.method() !== "GET")
      throw new Error(`Unexpected mutation: ${path}`);
    if (path === "/auth/me")
      return route.fulfill({
        headers,
        json: {
          id: "quality-reviewer",
          full_name: "Người chấm kiểm thử",
          role: "ADMIN",
        },
      });
    if (path === "/research/documents")
      return route.fulfill({
        headers,
        json: [
          {
            id: source.document_id,
            file_name: source.document_name,
            subject_id: null,
            subject_name: null,
            visibility: "PUBLIC",
            uploader_id: "quality-reviewer",
            page_count: 5,
            file_size: 1000,
          },
        ],
      });
    if (path === "/research/configs")
      return route.fulfill({
        headers,
        json: [
          {
            experiment_id: "fixture-config",
            chunk_size: 500,
            chunk_overlap: 100,
            top_k: 5,
          },
        ],
      });
    if (path === "/research/datasets")
      return route.fulfill({ headers, json: [dataset] });
    if (path === `/research/datasets/${dataset.id}`)
      return route.fulfill({ headers, json: dataset });
    if (path === "/research/runs")
      return route.fulfill({ headers, json: [run] });
    if (path === `/research/runs/${run.id}`)
      return route.fulfill({ headers, json: run });
    if (path === `/research/runs/${run.id}/quality`)
      return route.fulfill({ headers, json: state });
    if (path === `/research/runs/${run.id}/results`)
      return route.fulfill({
        headers,
        json: {
          run,
          retrieval: [],
          ranking: [],
          generation: [
            {
              question_id: question.question_id,
              question: question.question,
              question_type: question.question_type,
              reference_answer: question.reference_answer,
              system_answer: systemAnswer,
              experiment_id: "fixture-config",
              sources: [source],
              latency_ms: 10,
              retrieval_latency_ms: 2,
              llm_latency_ms: 8,
            },
          ],
          out_of_scope_results: [],
          manual_scores: null,
          citation: null,
          out_of_scope: null,
          performance: null,
          artifacts: [],
          model_information: null,
        },
      });
    return route.fulfill({ headers, json: [] });
  });
  return {
    commands,
    judgeCalls,
    showMachineHistory: () => {
      state = {
        ...state,
        judge_enabled: true,
        questions: [
          {
            ...state.questions[0],
            ai_assessments: [
              {
                id: "synthetic-existing-attempt",
                status: "COMPLETED",
                created_at: "2026-11-01T08:00:00Z",
                result: {
                  assessment: machineAssessment,
                  metrics: unscored(),
                  origin: "AI_ASSISTED_UNVERIFIED",
                  human_approved: false,
                  provenance: {
                    provider: "gemini",
                    model: "synthetic-model-not-called",
                    prompt_version: "answer-quality-v1",
                    prompt_sha256: "b".repeat(64),
                    input_sha256: "c".repeat(64),
                    generated_at: "2026-11-01T08:00:00Z",
                    latency_ms: 10,
                    attempts: 1,
                    timeout_policy: "provider_timeout",
                  },
                },
              },
            ],
          },
        ],
      };
    },
  };
}

for (const width of [1440, 820, 390]) {
  test(`independent quality review, provenance and responsive controls at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const browserErrors: string[] = [];
    page.on("pageerror", (error) => browserErrors.push(error.message));
    const api = await fixture(page);
    await page.goto(`/admin/research?dataset=${dataset.id}&run=${run.id}`);
    const panel = page.getByRole("region", {
      name: "Đánh giá chất lượng câu trả lời",
      exact: true,
    });
    await expect(
      panel.getByRole("button", { name: "Lưu bản chấm chất lượng" }),
    ).toBeVisible();
    const humanMetrics = panel.getByRole("region", {
      name: "Người đánh giá · bản chấm đã duyệt",
      exact: true,
    });
    await expect(
      humanMetrics
        .getByRole("row", { name: /Độ đúng/ })
        .getByRole("cell")
        .first(),
    ).toHaveText("Chưa chấm");
    await expect(
      panel.getByRole("button", { name: "Đánh giá AI cho câu này" }),
    ).toBeDisabled();
    await chooseOption(
      panel.getByRole("combobox", { name: "Chất lượng: Độ đúng" }),
      "0",
    );
    await panel.getByRole("button", { name: "Thêm luận điểm" }).click();
    await panel
      .getByLabel("Luận điểm 1: nội dung", { exact: true })
      .fill(source.text);
    await panel
      .getByLabel("Luận điểm 1: đoạn trả lời", { exact: true })
      .fill(systemAnswer);
    await chooseOption(
      panel.getByLabel("Luận điểm 1: mức hỗ trợ", { exact: true }),
      "SUPPORTED",
    );
    await panel
      .getByRole("button", { name: "Thêm bằng chứng", exact: true })
      .click();
    await panel
      .getByLabel("Luận điểm 1: trích bằng chứng 1", { exact: true })
      .fill(source.text);
    await panel
      .getByRole("button", { name: "Thêm trích dẫn", exact: true })
      .click();
    await chooseOption(
      panel.getByLabel("Luận điểm 1: kết luận trích dẫn 1", { exact: true }),
      "true",
    );
    await panel
      .getByLabel("Luận điểm 1: lý do trích dẫn 1", { exact: true })
      .fill("Nguồn nêu đúng chức năng định danh của khóa chính.");
    await panel
      .getByLabel("Luận điểm 1: đoạn hỗ trợ trích dẫn 1", { exact: true })
      .fill(source.text);
    await panel
      .getByRole("checkbox", {
        name: "Đã kiểm tra đầy đủ trích dẫn của luận điểm",
      })
      .check();
    await panel
      .getByRole("checkbox", { name: "Đã liệt kê đủ luận điểm cần đánh giá" })
      .check();
    await chooseOption(
      panel.getByRole("combobox", { name: "Trạng thái bản chấm" }),
      "APPROVED",
    );
    await panel
      .getByRole("checkbox", {
        name: "Tôi đã đối chiếu câu trả lời, luận điểm và bằng chứng với tài liệu nguồn",
      })
      .check();
    await panel
      .getByRole("button", { name: "Lưu bản chấm chất lượng" })
      .click();
    await expect(
      panel.getByText("Phiên bản đánh giá 1", { exact: true }),
    ).toBeVisible();
    await expect(
      humanMetrics
        .getByRole("row", { name: /Độ đúng/ })
        .getByRole("cell")
        .first(),
    ).toHaveText("0");
    await expect(
      humanMetrics
        .getByRole("row", { name: /Bám sát nguồn/ })
        .getByRole("cell")
        .first(),
    ).toHaveText("Chưa chấm");
    expect(api.commands).toHaveLength(1);
    expect(api.commands[0].assessment).toMatchObject({
      claims_complete: true,
      criteria: { correctness: 0, faithfulness: null },
      claims: [{ evidence_ids: [source.chunk_id], citation_reviewed: true }],
    });
    api.showMachineHistory();
    await panel
      .getByRole("button", { name: "Tải lại đánh giá chất lượng" })
      .click();
    await panel
      .getByText("Đánh giá hỗ trợ bởi AI · 1 lượt", { exact: true })
      .click();
    await expect(
      panel.getByText("Kết quả AI chưa được duyệt", { exact: true }),
    ).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Đánh giá AI cho câu này" }),
    ).toBeDisabled();
    expect(api.judgeCalls).toHaveLength(0);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      )
      .toBeLessThanOrEqual(1);
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    for (const button of await panel
      .locator(".quality-panel-heading button")
      .all()) {
      const buttonBox = await button.boundingBox();
      expect(buttonBox!.x).toBeGreaterThanOrEqual(box!.x - 1);
      expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(
        box!.x + box!.width + 1,
      );
    }
    expect(browserErrors).toEqual([]);
    await mkdir("../docs/verification/master-upgrade-2026-11-01/phase1", {
      recursive: true,
    });
    await panel.screenshot({
      path: `../docs/verification/master-upgrade-2026-11-01/phase1/synthetic-quality-review-${width}.png`,
    });
  });
}
