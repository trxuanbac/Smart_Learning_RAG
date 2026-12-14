import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AccountUsagePanel } from "./AccountUsagePanel";
import { operationsApi, type AccountUsage } from "../api/operationsApi";

vi.mock("../api/operationsApi", () => ({ operationsApi: { usage: vi.fn() } }));

const allowance = (used: number, limit: number | null) => ({
  used,
  limit,
  remaining: limit === null ? null : Math.max(0, limit - used),
});
const data: AccountUsage = {
  enabled: true,
  window_date: "2026-10-24",
  resets_at: "2026-10-25T00:00:00Z",
  chats: allowance(2, 100),
  summaries: allowance(1, 10),
  documents: allowance(3, 50),
  storage_bytes: allowance(1024, 209715200),
  counting_policy: "ACCEPTED_ATTEMPTS_INCLUDING_FAILURES",
};
beforeEach(() => vi.resetAllMocks());

it("groups actual allowances into daily activity and persistent storage", async () => {
  vi.mocked(operationsApi.usage).mockResolvedValue(data);
  render(<AccountUsagePanel accountId="self" />);
  expect(await screen.findByText("2 / 100 lượt")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Mức sử dụng" })).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Hoạt động hôm nay" }),
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Tài liệu & lưu trữ" }),
  ).toBeVisible();
  expect(
    screen.getByRole("progressbar", { name: "Lượt hỏi hôm nay" }),
  ).toHaveAttribute("aria-valuenow", "2");
  expect(screen.getByText("Còn 98 lượt")).toBeVisible();
  expect(screen.getByText("< 0,01 MB / 200 MB")).toBeVisible();
  expect(screen.queryByText(/chi phí|USD|đồng token/i)).toBeNull();
});

it("keeps counting details collapsed and exposes the exact reset policy on demand", async () => {
  vi.mocked(operationsApi.usage).mockResolvedValue(data);
  render(<AccountUsagePanel accountId="self" />);
  await screen.findByText("2 / 100 lượt");
  expect(screen.getByText(/Làm mới lượt lúc/)).toBeVisible();
  const details = screen.getByText(/thất bại hoặc bị dừng/);
  expect(details).not.toBeVisible();
  fireEvent.click(screen.getByText("Cách tính lượt và dung lượng"));
  expect(details).toBeVisible();
  // Match the policy sentence only: in a UTC time zone the reset time above also reads "00:00 UTC".
  expect(screen.getByText(/đặt lại mỗi ngày lúc 00:00 UTC/)).toBeVisible();
  expect(screen.getByText(/không đặt lại mỗi ngày/)).toBeVisible();
});

it("refreshes server usage and prevents repeat refreshes while loading", async () => {
  let complete: (value: AccountUsage) => void = () => {};
  vi.mocked(operationsApi.usage)
    .mockResolvedValueOnce(data)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
  render(<AccountUsagePanel accountId="self" />);
  await screen.findByText("2 / 100 lượt");
  fireEvent.click(screen.getByRole("button", { name: "Làm mới" }));
  expect(screen.getByRole("button", { name: "Làm mới" })).toBeDisabled();
  expect(screen.queryByText("2 / 100 lượt")).toBeNull();
  await act(async () => complete({ ...data, chats: allowance(4, 100) }));
  expect(await screen.findByText("4 / 100 lượt")).toBeVisible();
  expect(screen.getByRole("button", { name: "Làm mới" })).toBeEnabled();
});

it("shows real zero use without labeling it as unavailable", async () => {
  vi.mocked(operationsApi.usage).mockResolvedValue({
    ...data,
    chats: allowance(0, 100),
    summaries: allowance(0, 10),
    documents: allowance(0, 50),
    storage_bytes: allowance(0, 209715200),
  });
  render(<AccountUsagePanel accountId="self" />);
  expect(await screen.findByText("0 / 100 lượt")).toBeVisible();
  expect(
    screen.getByRole("progressbar", { name: "Lượt hỏi hôm nay" }),
  ).toHaveAttribute("aria-valuenow", "0");
  expect(screen.getByText("0 MB / 200 MB")).toBeVisible();
});

it("shows unlimited allowance without drawing a false finite progress bar", async () => {
  vi.mocked(operationsApi.usage).mockResolvedValue({
    ...data,
    chats: allowance(105, null),
  });
  render(<AccountUsagePanel accountId="self" />);
  expect(await screen.findByText("105 lượt · Không giới hạn")).toBeVisible();
  expect(
    screen.queryByRole("progressbar", { name: "Lượt hỏi hôm nay" }),
  ).toBeNull();
  expect(screen.getAllByRole("progressbar")).toHaveLength(3);
});

it("caps exhausted progress visually while preserving the actual used amount", async () => {
  vi.mocked(operationsApi.usage).mockResolvedValue({
    ...data,
    chats: allowance(105, 100),
  });
  render(<AccountUsagePanel accountId="self" />);
  expect(await screen.findByText("105 / 100 lượt")).toBeVisible();
  const progress = screen.getByRole("progressbar", {
    name: "Lượt hỏi hôm nay",
  });
  expect(progress).toHaveAttribute("aria-valuenow", "100");
  expect(progress).toHaveAttribute("aria-valuetext", "105 / 100 lượt");
  expect(screen.getByText("Đã dùng hết lượt hôm nay")).toBeVisible();
});

it("explains disabled accounting without inventing usage amounts", async () => {
  vi.mocked(operationsApi.usage).mockResolvedValue({ ...data, enabled: false });
  render(<AccountUsagePanel accountId="self" />);
  expect(
    await screen.findByText(/Hạn mức thao tác hiện chưa bật/),
  ).toBeVisible();
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.queryByText("2 / 100 lượt")).toBeNull();
  expect(screen.getByRole("button", { name: "Làm mới" })).toBeEnabled();
});

it("offers retry after failure instead of inventing zero use", async () => {
  vi.mocked(operationsApi.usage)
    .mockRejectedValueOnce(new Error("Không tải được hạn mức."))
    .mockResolvedValueOnce(data);
  render(<AccountUsagePanel accountId="self" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không tải được hạn mức",
  );
  expect(screen.queryByRole("progressbar")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("2 / 100 lượt")).toBeVisible();
});

it("ignores a late previous-account response after a new account has loaded", async () => {
  let completePrevious: (value: AccountUsage) => void = () => {};
  vi.mocked(operationsApi.usage)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          completePrevious = resolve;
        }),
    )
    .mockResolvedValueOnce({ ...data, chats: allowance(7, 100) });
  const view = render(<AccountUsagePanel accountId="first" />);
  view.rerender(<AccountUsagePanel accountId="second" />);
  expect(await screen.findByText("7 / 100 lượt")).toBeVisible();
  await act(async () => completePrevious(data));
  expect(screen.queryByText("2 / 100 lượt")).toBeNull();
  expect(screen.getByText("7 / 100 lượt")).toBeVisible();
});
