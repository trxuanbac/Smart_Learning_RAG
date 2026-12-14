import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { studyQuizApi } from "../api/studyQuizApi";
import { EvidencePreviewContext } from "../contexts/EvidencePreviewContext";
import { StudyQuizStudio } from "./StudyQuizStudio";
import { ThemeToggle } from "./ThemeToggle";
import { themeStore } from "../utils/themeStore";

vi.mock("../api/studyQuizApi", () => ({
  studyQuizApi: {
    generate: vi.fn(),
  },
}));

const sampleSource = {
  id: "src-1",
  document_id: "doc-1",
  document_chunk_id: "chunk-db-1",
  document_name: "Mang_may_chu.pdf",
  chunk_id: "dhcp-chunk-18",
  page_number: 18,
  score: 0.89,
  rank: 1,
  text: "DHCP cấp phát IP qua 4 bản tin Discover, Offer, Request, Acknowledge.",
};

test("generates grounded quiz, grades answers, flips 3D flashcards, and opens cited source", async () => {
  vi.mocked(studyQuizApi.generate).mockResolvedValue({
    conversation_id: "conv-1",
    answer_language: "vi",
    topic: "DHCP",
    items: [
      {
        id: "quiz-1",
        question: "Tiến trình DHCP sử dụng chuỗi 4 bản tin nào?",
        options: [
          "SYN - ACK - FIN - RST",
          "Discover - Offer - Request - Acknowledge",
          "GET - POST - PUT - DELETE",
          "HELO - MAIL - RCPT - DATA",
        ],
        correct_index: 1,
        explanation: "Giáo trình trang 18 mô tả 4 bước DORA của DHCP.",
        source: sampleSource,
      },
    ],
  });

  const openEvidence = vi.fn();
  const mockPreview = {
    source: null,
    url: null,
    pending: false,
    error: "",
    open: openEvidence,
    retry: vi.fn(),
    close: vi.fn(),
    restoreFocus: vi.fn(),
    content: null,
    contentPending: false,
    contentError: "",
    loadContent: vi.fn(),
  };

  render(
    <EvidencePreviewContext.Provider value={mockPreview}>
      <StudyQuizStudio
        conversationId="conv-1"
        answerLanguage="vi"
        onClose={vi.fn()}
      />
    </EvidencePreviewContext.Provider>,
  );

  await userEvent.type(screen.getByLabelText("Chủ đề ôn tập"), "DHCP");
  await userEvent.click(screen.getByRole("button", { name: /Tạo bộ ôn tập/ }));

  expect(
    await screen.findByText("Tiến trình DHCP sử dụng chuỗi 4 bản tin nào?"),
  ).toBeInTheDocument();

  await userEvent.click(
    screen.getByRole("button", {
      name: /Discover - Offer - Request - Acknowledge/,
    }),
  );
  expect(screen.getByText("Kết quả: 1/1 câu đúng")).toBeInTheDocument();
  expect(screen.getByText(/Giáo trình trang 18/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /Xuất đề \(\.md\)/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /In \/ Lưu PDF/ }),
  ).toBeInTheDocument();

  await userEvent.click(
    screen.getByRole("button", { name: /Đối chiếu nguồn · Trang 18/ }),
  );
  expect(openEvidence).toHaveBeenCalledWith(sampleSource);

  await userEvent.click(screen.getByRole("button", { name: /Thẻ nhớ 3D/ }));
  const card = screen.getByRole("button", { name: "Lật thẻ ghi nhớ" });
  expect(card).not.toHaveClass("is-flipped");
  await userEvent.click(card);
  expect(card).toHaveClass("is-flipped");
});

test("toggles Light and Dark theme cleanly on document root", async () => {
  act(() => themeStore.set("light"));
  render(<ThemeToggle />);
  expect(document.documentElement.dataset.theme).toBe("light");
  await userEvent.click(
    screen.getByRole("button", { name: "Chuyển sang giao diện tối" }),
  );
  expect(document.documentElement.dataset.theme).toBe("dark");
  act(() => themeStore.set("light"));
});
