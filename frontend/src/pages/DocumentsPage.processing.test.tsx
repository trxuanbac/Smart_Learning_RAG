import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DocumentsPage } from "./DocumentsPage";
import { documentApi } from "../api/documentApi";
import { subjectApi } from "../api/subjectApi";
import { ApiError } from "../api/http";
import type { Document, UserRole } from "../types/domain";
import { changeValue } from "../test/choose";

const auth = vi.hoisted(() => ({ id: "s1", role: "STUDENT" as UserRole }));
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ currentUser: auth }),
}));
vi.mock("../api/documentApi", () => {
  const list = vi.fn();
  return {
    documentApi: {
      statusCounts: vi.fn(),
      list,
      listPage: vi.fn(),
      get: vi.fn(),
      retry: vi.fn(),
      upload: vi.fn(),
      delete: vi.fn(),
      download: vi.fn(),
    },
  };
});
vi.mock("../api/subjectApi", () => ({ subjectApi: { list: vi.fn() } }));

function document(overrides: Partial<Document> = {}): Document {
  return {
    id: "d1",
    uploader_id: "s1",
    subject_id: null,
    file_name: "Bài học.pdf",
    file_size: 30,
    mime_type: "application/pdf",
    visibility: "PRIVATE",
    processing_status: "PROCESSING",
    processing_stage: "OCR",
    processing_attempts: 1,
    processing_error: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}
async function openPage() {
  let view: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <MemoryRouter>
        <DocumentsPage />
      </MemoryRouter>,
    );
  });
  return view!;
}
async function tick() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2_000);
  });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  auth.role = "STUDENT";
  vi.mocked(subjectApi.list).mockResolvedValue([]);
  vi.mocked(documentApi.list).mockResolvedValue([document()]);
  vi.mocked(documentApi.listPage).mockImplementation(async (filters = {}) => {
    const items = await documentApi.list(filters);
    return {
      items,
      total: items.length,
      offset: filters.offset ?? 0,
      limit: 20,
    };
  });
  vi.mocked(documentApi.get).mockResolvedValue(document());
  vi.mocked(documentApi.statusCounts).mockResolvedValue({
    total: 0,
    uploaded: 0,
    processing: 0,
    ready: 0,
    failed: 0,
  });
  Object.defineProperty(window.document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
});
afterEach(() => {
  vi.useRealTimers();
});

test("real OCR stages and attempts stay visible until polling enables asking at READY", async () => {
  vi.mocked(documentApi.get).mockResolvedValue(
    document({ processing_status: "READY", processing_stage: "READY" }),
  );
  await openPage();
  expect(screen.getByText("Nhận dạng chữ OCR")).toBeInTheDocument();
  expect(screen.getByText("Lần xử lý 1")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Hỏi đáp" })).toBeDisabled();
  await tick();
  expect(screen.getByText("Bài học.pdf")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Hỏi đáp" })).toBeEnabled();
  await tick();
  expect(documentApi.get).toHaveBeenCalledTimes(1);
});

test("a processing ID remains tracked when a READY filter initially returns no rows", async () => {
  const ready = deferred<Document[]>();
  vi.mocked(documentApi.list).mockImplementation((filters) =>
    filters?.processing_status === "READY"
      ? ready.promise
      : Promise.resolve([document()]),
  );
  vi.mocked(documentApi.get).mockResolvedValue(
    document({ processing_status: "READY", processing_stage: "READY" }),
  );
  await openPage();
  changeValue(screen.getByLabelText("Lọc trạng thái"), "READY");
  await tick();
  await act(async () => {
    ready.resolve([]);
  });
  expect(screen.getByText("Bài học.pdf")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Hỏi đáp" })).toBeEnabled();
});

test("a finished document leaves the PROCESSING filter without resetting the filter", async () => {
  vi.mocked(documentApi.get).mockResolvedValue(
    document({ processing_status: "READY" }),
  );
  await openPage();
  changeValue(screen.getByLabelText("Lọc trạng thái"), "PROCESSING");
  await act(async () => {});
  await tick();
  expect(screen.queryByText("Bài học.pdf")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Lọc trạng thái")).toHaveValue("PROCESSING");
});

test("transient metadata errors preserve the table and a later poll recovers", async () => {
  vi.mocked(documentApi.get)
    .mockRejectedValueOnce(new ApiError(0, "offline"))
    .mockResolvedValueOnce(document({ processing_status: "READY" }));
  await openPage();
  await tick();
  expect(screen.getByText("Bài học.pdf")).toBeInTheDocument();
  expect(screen.getByText(/Chưa cập nhật được tiến độ/)).toBeInTheDocument();
  await tick();
  expect(screen.getByRole("button", { name: "Hỏi đáp" })).toBeEnabled();
  expect(
    screen.queryByText(/Chưa cập nhật được tiến độ/),
  ).not.toBeInTheDocument();
});

test.each([403, 404])(
  "metadata %s removes an inaccessible document and stops polling it",
  async (status) => {
    vi.mocked(documentApi.get).mockRejectedValue(new ApiError(status, "gone"));
    await openPage();
    await tick();
    expect(screen.queryByText("Bài học.pdf")).not.toBeInTheDocument();
    expect(
      screen.getByText("Chưa có tài liệu trong danh sách"),
    ).toBeInTheDocument();
    await tick();
    expect(documentApi.get).toHaveBeenCalledTimes(1);
  },
);

test("at most four metadata requests run together and every known job is eventually updated", async () => {
  const jobs = Array.from({ length: 6 }, (_, index) =>
    document({ id: `job-${index}`, file_name: `Bài ${index}.pdf` }),
  );
  const responses = jobs.map(() => deferred<Document>());
  vi.mocked(documentApi.list).mockResolvedValue(jobs);
  vi.mocked(documentApi.get).mockImplementation(
    (id) => responses[Number(id.split("-")[1])].promise,
  );
  await openPage();
  await tick();
  expect(documentApi.get).toHaveBeenCalledTimes(4);
  await act(async () => {
    responses[0].resolve({ ...jobs[0], processing_status: "READY" });
  });
  expect(documentApi.get).toHaveBeenCalledTimes(5);
  await act(async () => {
    responses.forEach((response, index) =>
      response.resolve({ ...jobs[index], processing_status: "READY" }),
    );
  });
  expect(
    screen
      .getAllByRole("button", { name: "Hỏi đáp" })
      .every((button) => !button.hasAttribute("disabled")),
  ).toBe(true);
  expect(documentApi.get).toHaveBeenCalledTimes(6);
});

test("recovery shows the actual partial-data cleanup stage", async () => {
  vi.mocked(documentApi.list).mockResolvedValue([
    document({ processing_stage: "CLEANUP" }),
  ]);
  await openPage();
  expect(screen.getByText("Dọn dữ liệu xử lý dở")).toBeInTheDocument();
});

test("retry queues an owned failed document and clears its previous error", async () => {
  vi.mocked(documentApi.list).mockResolvedValue([
    document({
      processing_status: "FAILED",
      processing_stage: "FAILED",
      processing_error: "Không đọc được PDF. Vui lòng thử lại.",
      processing_attempts: 2,
    }),
  ]);
  vi.mocked(documentApi.retry).mockResolvedValue(
    document({
      processing_status: "UPLOADED",
      processing_stage: "QUEUED",
      processing_error: null,
      processing_attempts: 2,
    }),
  );
  await openPage();
  expect(
    screen.getByText("Không đọc được PDF. Vui lòng thử lại."),
  ).toBeInTheDocument();
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Thử xử lý lại Bài học.pdf" }),
    );
  });
  expect(screen.getByText("Đang chờ xử lý")).toBeInTheDocument();
  expect(
    screen.queryByText("Không đọc được PDF. Vui lòng thử lại."),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Hỏi đáp" })).toBeDisabled();
});

test("a retry error leaves the failed document available for recovery", async () => {
  vi.mocked(documentApi.list).mockResolvedValue([
    document({ processing_status: "FAILED", processing_stage: "FAILED" }),
  ]);
  vi.mocked(documentApi.retry).mockRejectedValue(
    new ApiError(500, "Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại."),
  );
  await openPage();
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Thử xử lý lại Bài học.pdf" }),
    );
  });
  expect(screen.getByRole("alert")).toHaveTextContent("Vui lòng thử lại");
  expect(
    screen.getByRole("button", { name: "Thử xử lý lại Bài học.pdf" }),
  ).toBeEnabled();
  expect(screen.getByText("Bài học.pdf")).toBeInTheDocument();
});

test("a retry conflict refreshes metadata from the active worker", async () => {
  vi.mocked(documentApi.list).mockResolvedValue([
    document({ processing_status: "FAILED", processing_stage: "FAILED" }),
  ]);
  vi.mocked(documentApi.retry).mockRejectedValue(
    new ApiError(409, "Tài liệu đang được xử lý."),
  );
  vi.mocked(documentApi.get).mockResolvedValue(
    document({ processing_stage: "EMBEDDING" }),
  );
  await openPage();
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Thử xử lý lại Bài học.pdf" }),
    );
  });
  expect(screen.getByText("Tạo vector tìm kiếm")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Thử xử lý lại Bài học.pdf" }),
  ).not.toBeInTheDocument();
});

test.each([
  ["STUDENT", "s1", true],
  ["LECTURER", "someone-else", false],
  ["ADMIN", "someone-else", true],
] as const)(
  "retry permission for %s and owner %s is %s",
  async (role, uploader, allowed) => {
    auth.role = role;
    vi.mocked(documentApi.list).mockResolvedValue([
      document({
        uploader_id: uploader,
        visibility: "PUBLIC",
        processing_status: "FAILED",
      }),
    ]);
    await openPage();
    if (role === "ADMIN") {
      await act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: "Thao tác tài liệu Bài học.pdf" }),
        );
      });
      const retry = screen.getByRole("button", { name: "Thử xử lý lại" });
      expect(retry).toBeEnabled();
      vi.mocked(documentApi.retry).mockResolvedValue(
        document({
          uploader_id: uploader,
          visibility: "PUBLIC",
          processing_status: "UPLOADED",
        }),
      );
      await act(async () => {
        fireEvent.click(retry);
      });
      expect(documentApi.retry).toHaveBeenCalledWith("d1");
      return;
    }
    expect(
      !!screen.queryByRole("button", { name: "Thử xử lý lại Bài học.pdf" }),
    ).toBe(allowed);
  },
);

test("a lecturer's header counts their own uploads by stage", async () => {
  auth.role = "LECTURER";
  vi.mocked(documentApi.statusCounts).mockResolvedValue({
    total: 5,
    uploaded: 1,
    processing: 1,
    ready: 2,
    failed: 1,
  });
  const view = await openPage();
  const tally = view.container.querySelector("dl.subject-tally");
  expect(tally).toHaveAccessibleName("Tài liệu bạn đã tải lên theo trạng thái");
  expect(tally).toHaveTextContent("Bạn đã tải5Đang xử lý2Xử lý lỗi1");
  expect(documentApi.statusCounts).toHaveBeenCalledWith(
    expect.any(AbortSignal),
    true,
  );
});

test("students never ask for the upload tally", async () => {
  await openPage();
  expect(documentApi.statusCounts).not.toHaveBeenCalled();
});

test("polling waits for the in-flight batch and stops on hidden tab and unmount", async () => {
  const response = deferred<Document>();
  vi.mocked(documentApi.get).mockReturnValueOnce(response.promise);
  const view = await openPage();
  await tick();
  await tick();
  expect(documentApi.get).toHaveBeenCalledTimes(1);
  Object.defineProperty(window.document, "visibilityState", {
    configurable: true,
    value: "hidden",
  });
  fireEvent(window.document, new Event("visibilitychange"));
  await act(async () => {
    response.resolve(document({ processing_status: "READY" }));
  });
  expect(screen.getByRole("button", { name: "Hỏi đáp" })).toBeDisabled();
  await tick();
  expect(documentApi.get).toHaveBeenCalledTimes(1);
  Object.defineProperty(window.document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
  await act(async () => {
    fireEvent(window.document, new Event("visibilitychange"));
  });
  await tick();
  expect(documentApi.get).toHaveBeenCalledTimes(2);
  view.unmount();
  await tick();
  expect(documentApi.get).toHaveBeenCalledTimes(2);
});

test("a stale filter reply cannot replace a newer library result", async () => {
  const stale = deferred<Document[]>();
  vi.mocked(documentApi.list).mockImplementation((filters) =>
    filters?.processing_status === "FAILED"
      ? stale.promise
      : Promise.resolve([document()]),
  );
  await openPage();
  changeValue(screen.getByLabelText("Lọc trạng thái"), "FAILED");
  changeValue(screen.getByLabelText("Lọc trạng thái"), "");
  await act(async () => {});
  await act(async () => {
    stale.resolve([
      document({ id: "old", file_name: "Cũ.pdf", processing_status: "FAILED" }),
    ]);
  });
  expect(screen.getByText("Bài học.pdf")).toBeInTheDocument();
  expect(screen.queryByText("Cũ.pdf")).not.toBeInTheDocument();
});

test("changing pages retains a known processing job while requesting only the selected server page", async () => {
  vi.mocked(documentApi.listPage).mockImplementation(async (options) => ({
    items: options?.offset
      ? [
          document({
            id: "d2",
            file_name: "Trang sau.pdf",
            processing_status: "READY",
          }),
        ]
      : [document()],
    total: 21,
    offset: options?.offset ?? 0,
    limit: 20,
  }));
  await openPage();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Sau" }));
  });
  expect(screen.getByText("Trang sau.pdf")).toBeInTheDocument();
  expect(screen.getByText("Bài học.pdf")).toBeInTheDocument();
  expect(
    screen.getByText(/ngoài kết quả của trang hiện tại/),
  ).toBeInTheDocument();
  await tick();
  expect(documentApi.listPage).toHaveBeenCalledTimes(2);
  expect(documentApi.get).toHaveBeenCalledWith("d1", expect.any(AbortSignal));
  expect(documentApi.listPage).toHaveBeenLastCalledWith(
    expect.objectContaining({ offset: 20, limit: 20 }),
  );
});

test.each(["FUTURE_STAGE", "toString"])(
  "unknown stage %s uses a safe fallback and legacy READY rows show no invented progress",
  async (stage) => {
    vi.mocked(documentApi.list).mockResolvedValue([
      document({ processing_stage: stage }),
      document({
        id: "legacy",
        file_name: "Cũ.pdf",
        processing_status: "READY",
        processing_stage: undefined,
        processing_attempts: undefined,
      }),
    ]);
    await openPage();
    expect(screen.getByText("Đang xử lý tài liệu")).toBeInTheDocument();
    expect(screen.queryByText(stage)).not.toBeInTheDocument();
    const legacy = screen.getByText("Cũ.pdf").closest("tr")!;
    expect(within(legacy).queryByText(/Lần xử lý/)).not.toBeInTheDocument();
    expect(
      within(legacy).getByRole("button", { name: "Hỏi đáp" }),
    ).toBeEnabled();
  },
);
