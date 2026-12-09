import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, expect, it, vi } from "vitest";
import { researchApi } from "../../api/researchApi";
import { ResearchCharts } from "./ResearchCharts";
import { ResearchSourceEvidence } from "./ResearchSourceEvidence";
vi.mock("../../api/researchApi", () => ({
  researchApi: { artifact: vi.fn(), sourcePdf: vi.fn() },
}));
// The browser suite covers PDF.js; this checks the frozen source reaches the shared reader.
vi.mock("../PdfDocumentViewer", () => ({
  PdfDocumentViewer: ({
    url,
    initialPage,
    excerpt,
    toolbarContainer,
  }: {
    url: string;
    initialPage: number;
    excerpt: string;
    toolbarContainer?: HTMLElement | null;
  }) => (
    <>
      {toolbarContainer &&
        createPortal(
          <button type="button">Công cụ PDF dùng chung</button>,
          toolbarContainer,
        )}
      <div
        role="region"
        aria-label={`PDF đã xác thực, trang ${initialPage}`}
        data-blob-url={url}
        data-excerpt={excerpt}
      />
    </>
  ),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("shows measured chart blobs only, refreshes revised scores and revokes previous image URLs", async () => {
  vi.mocked(researchApi.artifact).mockResolvedValue(
    new Blob(["chart-bytes"], { type: "image/png" }),
  );
  const create = vi
    .fn()
    .mockReturnValueOnce("blob:chart0")
    .mockReturnValue("blob:chart1");
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }),
  );
  const { rerender, unmount } = render(
    <ResearchCharts
      runId="r1"
      artifacts={["generation.png", "data.csv"]}
      revision={0}
    />,
  );
  expect(await screen.findByRole("img")).toHaveAttribute("src", "blob:chart0");
  expect(researchApi.artifact).toHaveBeenCalledWith("r1", "generation.png");
  expect(researchApi.artifact).not.toHaveBeenCalledWith("r1", "data.csv");
  rerender(
    <ResearchCharts runId="r1" artifacts={["generation.png"]} revision={1} />,
  );
  await waitFor(() =>
    expect(screen.getByRole("img")).toHaveAttribute("src", "blob:chart1"),
  );
  expect(revoke).toHaveBeenCalledWith("blob:chart0");
  unmount();
  expect(revoke).toHaveBeenCalledWith("blob:chart1");
});
it("opens the frozen run PDF at its original cited page and preserves actual excerpt evidence", async () => {
  vi.mocked(researchApi.sourcePdf).mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
  const create = vi.fn(() => "blob:run-pdf");
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }),
  );
  render(
    <ResearchSourceEvidence
      runId="r1"
      sources={[
        {
          chunk_id: "c1",
          chunk_index: 0,
          document_id: "d1",
          document_name: "Nguồn.pdf",
          page_number: 4,
          rank: 1,
          score: 0.8,
          text: "Đoạn trích thực tế.",
        },
      ]}
    />,
  );
  expect(screen.getByText("Đoạn trích thực tế.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xem nguồn Nguồn.pdf" }));
  const reader = await screen.findByRole("region", {
    name: "PDF đã xác thực, trang 4",
  });
  expect(researchApi.sourcePdf).toHaveBeenCalledWith("r1", "d1");
  expect(reader).toHaveAttribute("data-blob-url", "blob:run-pdf");
  expect(reader).toHaveAttribute("data-excerpt", "Đoạn trích thực tế.");
  const dialog = screen.getByRole("dialog", { name: "Nguồn.pdf" });
  const header = dialog.querySelector(".document-viewer-header")!;
  expect(
    within(header as HTMLElement).getByRole("heading", {
      name: "Nguồn.pdf",
    }),
  ).toHaveAttribute("title", "Nguồn.pdf");
  expect(
    within(header as HTMLElement).getByRole("button", {
      name: "Công cụ PDF dùng chung",
    }),
  ).toBeVisible();
  expect(dialog.querySelector("iframe")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Đóng tài liệu" }));
  await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:run-pdf"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
