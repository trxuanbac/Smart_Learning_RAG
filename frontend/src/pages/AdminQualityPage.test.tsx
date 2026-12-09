import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AdminQualityPage } from "./AdminQualityPage";
import {
  adminQualityApi,
  type AdminQualitySnapshot,
} from "../api/adminQualityApi";

vi.mock("../api/adminQualityApi", () => ({
  adminQualityApi: { snapshot: vi.fn() },
}));

const fixture: AdminQualitySnapshot = {
  window: {
    start: "2026-11-01T00:00:00Z",
    end: "2026-11-05T00:00:00Z",
    timezone: "UTC",
    end_exclusive: true,
  },
  system: { users: 4, documents: 2, scope: "ALL_TIME" },
  questions: 0,
  answers: {
    total: 0,
    rated: 0,
    helpful: 0,
    unhelpful: 0,
    answers_with_sources: 0,
    source_links: 0,
    cited_answers: 0,
    citation_sample_count: 0,
    helpful_rate: null,
    feedback_reasons: {},
  },
  latency: { sample_count: 0, average_ms: null, p95_ms: null },
  tokens: {
    input_tokens: null,
    output_tokens: null,
    input_sample_count: 0,
    output_sample_count: 0,
    estimated_cost_usd: null,
    cost_status: "NO_VERIFIED_PRICING",
  },
  quality: {
    faithfulness: null,
    correctness: null,
    sample_count: 0,
    status: "CHAT_ANSWERS_NOT_HUMAN_SCORED",
  },
  sources: { failed_documents: 0, scope: "DOCUMENTS_CREATED_IN_WINDOW" },
  monitoring: {
    request_count: 0,
    success_count: 0,
    failure_count: 0,
    error_rate: null,
    errors: {},
    latency: { sample_count: 0, average_ms: null, p95_ms: null },
    providers: [],
    retention: { record_limit: 2000, retained_records: 0, dropped_records: 0 },
    counting_policy: "Observed adapter calls",
  },
  daily: [
    {
      date: "2026-11-02",
      answers: 0,
      rated: 0,
      unhelpful: 0,
      provider_requests: 0,
      provider_failures: 0,
    },
  ],
  policies: [],
};

beforeEach(() => {
  vi.mocked(adminQualityApi.snapshot).mockReset();
});

it("shows loading, honest empty values and aggregate privacy scope", async () => {
  vi.mocked(adminQualityApi.snapshot).mockResolvedValue(fixture);
  render(<AdminQualityPage />);
  expect(screen.getByRole("status")).toHaveTextContent("Đang tải");
  expect(
    await screen.findByText("Chưa có câu trả lời trong khoảng thời gian này"),
  ).toBeVisible();
  expect(screen.getAllByText("Chưa đo").length).toBeGreaterThan(3);
  expect(screen.getByText(/Không hiển thị nội dung hội thoại/)).toBeVisible();
  expect(screen.getByText(/Không có bảng giá đã xác minh/)).toBeVisible();
});

it("renders actual daily data and provider sample denominators", async () => {
  vi.mocked(adminQualityApi.snapshot).mockResolvedValue({
    ...fixture,
    answers: {
      ...fixture.answers,
      total: 3,
      rated: 2,
      helpful: 1,
      unhelpful: 1,
      helpful_rate: 0.5,
    },
    monitoring: {
      ...fixture.monitoring,
      request_count: 2,
      failure_count: 1,
      error_rate: 0.5,
      errors: { TIMEOUT: 1 },
      providers: [
        {
          provider: "gemini",
          model: "fixture-model",
          request_count: 2,
          failure_count: 1,
          latency: { sample_count: 2, average_ms: 200, p95_ms: 300 },
        },
      ],
    },
    daily: [
      {
        date: "2026-11-02",
        answers: 3,
        rated: 2,
        unhelpful: 1,
        provider_requests: 2,
        provider_failures: 1,
      },
    ],
  });
  render(<AdminQualityPage />);
  expect(await screen.findByText("fixture-model")).toBeVisible();
  expect(
    screen.getByRole("img", { name: /3 câu trả lời.*2 lượt AI.*1 lỗi/ }),
  ).toBeVisible();
  expect(screen.getByText("TIMEOUT")).toBeVisible();
});

it("filters by explicit UTC date bounds and recovers from an error", async () => {
  vi.mocked(adminQualityApi.snapshot)
    .mockRejectedValueOnce(new Error("Không tải được thống kê"))
    .mockResolvedValue(fixture);
  render(<AdminQualityPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không tải được thống kê",
  );
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  await screen.findByText("Chưa có câu trả lời trong khoảng thời gian này");
  fireEvent.change(screen.getByLabelText("Từ ngày (UTC)"), {
    target: { value: "2026-11-01" },
  });
  fireEvent.change(screen.getByLabelText("Đến hết ngày (UTC)"), {
    target: { value: "2026-11-04" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
  await waitFor(() =>
    expect(adminQualityApi.snapshot).toHaveBeenLastCalledWith(
      "2026-11-01T00:00:00.000Z",
      "2026-11-05T00:00:00.000Z",
    ),
  );
});

it("warns when the failed-generation journal is unavailable", async () => {
  vi.mocked(adminQualityApi.snapshot).mockResolvedValue({
    ...fixture,
    monitoring: {
      ...fixture.monitoring,
      coverage_status: "JOURNAL_UNAVAILABLE",
      retention: {
        record_limit: 2000,
        retained_records: null,
        dropped_records: null,
        available: false,
        status: "CORRUPT",
      },
    },
  });
  render(<AdminQualityPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Nhật ký lượt tạo chưa lưu không khả dụng",
  );
});

it("shows truncated telemetry coverage without estimating missing usage", async () => {
  vi.mocked(adminQualityApi.snapshot).mockResolvedValue({
    ...fixture,
    monitoring: {
      ...fixture.monitoring,
      coverage_status: "TRUNCATED_REQUESTS",
      dropped_requests: 5,
      truncated_generations: 1,
    },
  });
  render(<AdminQualityPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "5 lượt AI vượt giới hạn ghi nhận",
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Token của các lượt thiếu chưa được tính",
  );
});
