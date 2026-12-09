import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { ResearchReviewPanel } from "./ResearchReviewPanel";
import {
  researchReviewApi,
  type ResearchReview,
} from "../../api/researchReviewApi";
import type { ResearchDataset } from "../../api/researchApi";

vi.mock("../../api/researchReviewApi", () => ({
  researchReviewApi: { get: vi.fn(), update: vi.fn() },
}));

const dataset: ResearchDataset = {
  id: "dataset",
  name: "Bộ câu hỏi",
  revision: 2,
  document_ids: ["doc"],
  created_at: "",
  updated_at: "",
  questions: [
    {
      question_id: "Q1",
      question: "AI là gì?",
      reference_answer: "Trí tuệ nhân tạo.",
      expected_document_id: "doc",
      expected_document_name: "Bài học.pdf",
      expected_page_number: 3,
      question_type: "DEFINITION",
      notes: "ASSISTANT_DERIVED_NOT_APPROVED",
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
const review: ResearchReview = {
  dataset_id: "dataset",
  dataset_revision: 2,
  dataset_sha256: "a".repeat(64),
  source_fingerprint: "b".repeat(64),
  revision: 0,
  status: "UNREVIEWED",
  total_questions: 1,
  accepted_questions: 0,
  reviewed_questions: 0,
  validation_valid: true,
  validation_errors: [],
  sources: [
    {
      document_id: "doc",
      document_name: "Bài học.pdf",
      page_count: 8,
      sha256: "c".repeat(64),
    },
  ],
  questions: [
    {
      question_id: "Q1",
      decision: null,
      notes: "",
      reviewer_id: null,
      reviewer_name: null,
      reviewed_at: null,
      verified_against_sources: false,
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(researchReviewApi.get).mockResolvedValue(structuredClone(review));
});

describe("human dataset review", () => {
  it("never treats assistant notes as approval and requires explicit verification", async () => {
    render(<ResearchReviewPanel dataset={dataset} dirty={false} />);
    await screen.findByText("AI là gì?");
    expect(screen.getByText("Chưa được người dùng duyệt")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Xác nhận câu hỏi" }),
    ).toBeDisabled();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(researchReviewApi.update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    vi.mocked(researchReviewApi.update).mockResolvedValue({
      ...review,
      revision: 1,
      status: "APPROVED",
      accepted_questions: 1,
      reviewed_questions: 1,
      questions: [
        {
          ...review.questions[0],
          decision: "ACCEPTED",
          verified_against_sources: true,
          reviewer_id: "user",
          reviewer_name: "Người duyệt",
          reviewed_at: "2026-10-24T00:00:00+00:00",
        },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận câu hỏi" }));
    await waitFor(() =>
      expect(researchReviewApi.update).toHaveBeenCalledWith("dataset", {
        expected_dataset_revision: 2,
        dataset_sha256: "a".repeat(64),
        source_fingerprint: "b".repeat(64),
        expected_review_revision: 0,
        question_id: "Q1",
        decision: "ACCEPTED",
        verified_against_sources: true,
        notes: "",
      }),
    );
    expect(
      await screen.findByText("Đã được người dùng duyệt"),
    ).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Đã lưu quyết định đối chiếu",
    );
  });

  it("preserves a failed review draft and exposes retry without fake approval", async () => {
    const user = userEvent.setup();
    render(<ResearchReviewPanel dataset={dataset} dirty={false} />);
    const notes = await screen.findByLabelText("Ghi chú đối chiếu");
    await waitFor(() => expect(notes).toBeEnabled());
    await user.type(notes, "Trang nguồn chưa đúng.");
    vi.mocked(researchReviewApi.update).mockRejectedValue(
      new Error("Kết quả duyệt đã thay đổi. Hãy tải lại."),
    );
    const requestRevision = screen.getByRole("button", { name: "Yêu cầu sửa" });
    await waitFor(() => expect(requestRevision).toBeEnabled());
    await user.click(requestRevision);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Kết quả duyệt đã thay đổi",
    );
    expect(screen.getByLabelText("Ghi chú đối chiếu")).toHaveValue(
      "Trang nguồn chưa đúng.",
    );
    expect(screen.getByText("Chưa được người dùng duyệt")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeEnabled();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("disables review for unsaved question edits", async () => {
    render(<ResearchReviewPanel dataset={dataset} dirty />);
    await screen.findByText("AI là gì?");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(
      screen.getByRole("button", { name: "Xác nhận câu hỏi" }),
    ).toBeDisabled();
    expect(screen.getByText(/Lưu các thay đổi câu hỏi/)).toBeInTheDocument();
  });

  it("does not show old approval when the server dataset revision has moved", async () => {
    vi.mocked(researchReviewApi.get).mockResolvedValue({
      ...review,
      dataset_revision: 3,
      status: "APPROVED",
    });
    render(<ResearchReviewPanel dataset={dataset} dirty={false} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Phiên bản bộ câu hỏi đã thay đổi",
    );
    expect(
      screen.queryByText("Đã được người dùng duyệt"),
    ).not.toBeInTheDocument();
  });

  it("handles an empty dataset without creating decisions", async () => {
    vi.mocked(researchReviewApi.get).mockResolvedValue({
      ...review,
      status: "BLOCKED",
      total_questions: 0,
      validation_valid: false,
      questions: [],
    });
    render(
      <ResearchReviewPanel
        dataset={{ ...dataset, questions: [] }}
        dirty={false}
      />,
    );
    expect(
      await screen.findByText("Chưa có câu hỏi để duyệt"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("requires a written reason before accepting an out of scope label", async () => {
    render(
      <ResearchReviewPanel
        dataset={{
          ...dataset,
          questions: [
            {
              ...dataset.questions[0],
              question_type: "OUT_OF_SCOPE",
              expected_document_id: null,
              expected_document_name: null,
              expected_page_number: null,
            },
          ],
        }}
        dirty={false}
      />,
    );
    await screen.findByText("AI là gì?");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(
      screen.getByRole("button", { name: "Xác nhận câu hỏi" }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Ghi chú đối chiếu"), {
      target: { value: "Các PDF không đề cập nội dung được hỏi." },
    });
    expect(
      screen.getByRole("button", { name: "Xác nhận câu hỏi" }),
    ).toBeEnabled();
  });

  it("discards a late approval response after the dataset revision changes", async () => {
    let resolveSave!: (value: ResearchReview) => void;
    vi.mocked(researchReviewApi.update).mockReturnValue(
      new Promise((resolve) => {
        resolveSave = resolve;
      }),
    );
    const view = render(
      <ResearchReviewPanel dataset={dataset} dirty={false} />,
    );
    await screen.findByText("AI là gì?");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận câu hỏi" }));
    vi.mocked(researchReviewApi.get).mockResolvedValue({
      ...review,
      dataset_revision: 3,
    });
    view.rerender(
      <ResearchReviewPanel
        dataset={{ ...dataset, revision: 3 }}
        dirty={false}
      />,
    );
    await screen.findByText("Chưa được người dùng duyệt");
    await act(async () =>
      resolveSave({ ...review, status: "APPROVED", revision: 1 }),
    );
    expect(screen.getByText("Chưa được người dùng duyệt")).toBeInTheDocument();
    expect(
      screen.queryByText("Đã được người dùng duyệt"),
    ).not.toBeInTheDocument();
  });
});
