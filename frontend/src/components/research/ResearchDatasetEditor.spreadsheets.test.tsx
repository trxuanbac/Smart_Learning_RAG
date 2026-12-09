import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ResearchDataset } from "../../api/researchApi";
import { ResearchDatasetEditor } from "./ResearchDatasetEditor";

const dataset: ResearchDataset = {
  id: "dataset-1",
  name: "Bộ câu hỏi đã lưu",
  document_ids: [],
  revision: 4,
  created_at: "",
  updated_at: "",
  questions: [],
  validation: {
    valid: false,
    valid_rows: 0,
    invalid_rows: 0,
    question_type_counts: {},
    errors: [],
  },
};

function callbacks() {
  return {
    onSave: vi.fn().mockResolvedValue(undefined),
    onImport: vi.fn().mockResolvedValue(undefined),
    onValidate: vi.fn().mockResolvedValue(undefined),
    onDownload: vi.fn().mockResolvedValue(undefined),
  };
}

describe("research dataset spreadsheet actions", () => {
  it("imports the original XLSX file and saved revision through the existing handler", async () => {
    const handlers = callbacks();
    render(
      <ResearchDatasetEditor
        dataset={dataset}
        documents={[]}
        busy={false}
        {...handlers}
      />,
    );
    const input = screen.getByLabelText("Nhập CSV/XLSX tám cột");
    expect(input).toHaveAttribute("accept", expect.stringContaining(".xlsx"));
    const file = new File(["synthetic upload content"], "questions.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Nhập câu hỏi" }));
    await waitFor(() =>
      expect(handlers.onImport).toHaveBeenCalledWith(file, 4),
    );
  });

  it("downloads each real format through its own callback", async () => {
    const handlers = callbacks();
    const onDownloadXlsx = vi.fn().mockResolvedValue(undefined);
    render(
      <ResearchDatasetEditor
        dataset={dataset}
        documents={[]}
        busy={false}
        {...handlers}
        onDownloadXlsx={onDownloadXlsx}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tải XLSX chuẩn" }));
    await waitFor(() => expect(onDownloadXlsx).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Tải CSV chuẩn" }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Tải CSV chuẩn" }));
    await waitFor(() => expect(handlers.onDownload).toHaveBeenCalledOnce());
    expect(handlers.onImport).not.toHaveBeenCalled();
  });

  it("keeps unsupported XLSX download controls absent", () => {
    render(
      <ResearchDatasetEditor
        dataset={dataset}
        documents={[]}
        busy={false}
        {...callbacks()}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Tải XLSX chuẩn" }),
    ).not.toBeInTheDocument();
  });

  it("disables spreadsheet operations while busy", () => {
    render(
      <ResearchDatasetEditor
        dataset={dataset}
        documents={[]}
        busy
        {...callbacks()}
        onDownloadXlsx={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Tải XLSX chuẩn" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Tải CSV chuẩn" }),
    ).toBeDisabled();
    expect(screen.getByLabelText("Nhập CSV/XLSX tám cột")).toBeDisabled();
  });

  it("shows an actual export failure and restores the action", async () => {
    render(
      <ResearchDatasetEditor
        dataset={dataset}
        documents={[]}
        busy={false}
        {...callbacks()}
        onDownloadXlsx={vi
          .fn()
          .mockRejectedValue(new Error("Không thể xuất XLSX."))}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tải XLSX chuẩn" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Không thể xuất XLSX.",
    );
    expect(
      screen.getByRole("button", { name: "Tải XLSX chuẩn" }),
    ).toBeEnabled();
  });
});
