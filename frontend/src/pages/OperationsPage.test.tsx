import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OperationsPage } from "./OperationsPage";
import { operationsApi } from "../api/operationsApi";
vi.mock("../api/operationsApi", () => ({
  operationsApi: { metrics: vi.fn() },
}));

it("shows route-template measurements with explicit sampling and empty latency", async () => {
  vi.mocked(operationsApi.metrics).mockResolvedValue({
    started_at: "2026-10-24T00:00:00Z",
    uptime_seconds: 60,
    active_requests: 1,
    completed_requests: 3,
    aborted_requests: 1,
    sample_limit_per_route: 512,
    routes: [
      {
        method: "GET",
        route: "/health",
        requests: 3,
        aborted: 0,
        statuses: { "200": 3 },
        latency_sample_count: 3,
        p50_latency_ms: 1,
        p95_latency_ms: 4,
      },
      {
        method: "GET",
        route: "UNMATCHED",
        requests: 1,
        aborted: 1,
        statuses: { "404": 1 },
        latency_sample_count: 0,
        p50_latency_ms: null,
        p95_latency_ms: null,
      },
    ],
  });
  render(<OperationsPage />);
  expect(await screen.findByText("/health")).toBeVisible();
  expect(screen.getAllByText("Chưa đo")).toHaveLength(2);
  expect(screen.getByText(/512 mẫu/)).toBeVisible();
  expect(screen.getByText(/khởi động lại/)).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Làm mới thống kê" }),
  ).toBeEnabled();
});

it("flags routes whose P95 is over one second", async () => {
  vi.mocked(operationsApi.metrics).mockResolvedValue({
    started_at: "2026-10-24T00:00:00Z",
    uptime_seconds: 60,
    active_requests: 0,
    completed_requests: 2,
    aborted_requests: 0,
    sample_limit_per_route: 512,
    routes: [
      {
        method: "POST",
        route: "/slow",
        requests: 2,
        aborted: 0,
        statuses: { "200": 1, "503": 1 },
        latency_sample_count: 2,
        p50_latency_ms: 400,
        p95_latency_ms: 1500,
      },
    ],
  });
  render(<OperationsPage />);
  const row = (await screen.findByText("/slow")).closest("tr")!;
  expect(row).toHaveAttribute("data-slow");
  expect(
    screen.getByText("API có P95 trên 1 giây").previousSibling,
  ).toHaveTextContent("1");
  expect(screen.getByText("503").closest(".ops-code")).toHaveAttribute(
    "data-tone",
    "bad",
  );
});
