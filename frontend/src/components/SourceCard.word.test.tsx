import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { SourceCard } from "./SourceCard";
import { documentApi } from "../api/documentApi";
import { saveBlob } from "../utils/format";
vi.mock("../api/documentApi", () => ({
  documentApi: { download: vi.fn(), content: vi.fn() },
}));
vi.mock("../utils/format", () => ({ saveBlob: vi.fn() }));
const source = {
  id: "source",
  document_id: "word",
  document_chunk_id: "chunk",
  chunk_id: "chunk",
  document_name: "Bài học.DOCX",
  page_number: 2,
  score: 0.8,
  rank: 1,
  text: "Nội dung nguồn Word.",
};
beforeEach(() => {
  vi.clearAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(documentApi.content).mockResolvedValue({
    document_id: "word",
    document_name: source.document_name,
    location_type: "SEGMENT",
    segments: [
      { segment_number: 1, text: "Đoạn mở đầu." },
      { segment_number: 2, text: source.text },
    ],
  });
});
it("opens original Word first and loads extracted segments only on request", async () => {
  render(<SourceCard source={source} />);
  expect(screen.getByText("Đoạn 2 · Điểm tương đồng 0.80")).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Xem nguồn Bài học.DOCX" }),
  );
  await screen.findByRole("dialog");
  expect(screen.getByRole("button", { name: "Tải Word gốc" })).toBeEnabled();
  expect(documentApi.content).not.toHaveBeenCalled();
  expect(documentApi.download).not.toHaveBeenCalled();
  expect(
    screen.queryByTestId("word-evidence-highlight"),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Văn bản trích xuất dùng cho tìm kiếm"));
  await screen.findByTestId("word-evidence-highlight");
  expect(documentApi.content).toHaveBeenCalledWith("word");
  expect(screen.getByTestId("word-evidence-highlight")).toHaveTextContent(
    source.text,
  );
  expect(screen.queryByTitle(/Trang/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Đóng tài liệu" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
});
it("preserves original download when extracted text is unavailable", async () => {
  vi.mocked(documentApi.content).mockRejectedValue(
    new Error("Không đọc được văn bản trích xuất."),
  );
  const original = new Blob(["original unchanged"], {
    type: "application/msword",
  });
  vi.mocked(documentApi.download).mockResolvedValue(original);
  render(<SourceCard source={source} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Xem nguồn Bài học.DOCX" }),
  );
  await screen.findByRole("dialog");
  fireEvent.click(screen.getByText("Văn bản trích xuất dùng cho tìm kiếm"));
  await screen.findByText("Không đọc được văn bản trích xuất.");
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Tải Word gốc" }));
  await waitFor(() =>
    expect(saveBlob).toHaveBeenCalledWith(original, "Bài học.DOCX"),
  );
});
it("downloads the original Word file and preserves its extension", async () => {
  const original = new Blob(["word original"], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  vi.mocked(documentApi.download).mockResolvedValue(original);
  render(<SourceCard source={source} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Tải nguồn Bài học.DOCX" }),
  );
  await waitFor(() =>
    expect(saveBlob).toHaveBeenCalledWith(original, "Bài học.DOCX"),
  );
  expect(documentApi.content).not.toHaveBeenCalled();
});
