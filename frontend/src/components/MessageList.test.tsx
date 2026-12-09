import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { MessageList } from "./MessageList";
import type { Message } from "../types/domain";
const message: Message = {
  id: "m1",
  conversation_id: "c1",
  role: "ASSISTANT",
  content: "Nội dung trả lời.",
  created_at: "",
  sources: [],
};

test("offers feedback only for saved assistant answers", () => {
  render(
    <MessageList
      pendingQuestion="Câu hỏi đang gửi"
      messages={[
        { ...message, id: "question", role: "USER", content: "Câu hỏi đã lưu" },
        message,
      ]}
    />,
  );
  expect(
    screen.getAllByRole("group", { name: "Phản hồi câu trả lời" }),
  ).toHaveLength(1);
});
test("renders only backend source metadata including Vietnamese names and original page", () => {
  render(
    <MessageList
      pendingQuestion=""
      messages={[
        {
          ...message,
          sources: [
            {
              id: "source1",
              document_id: "doc1",
              document_chunk_id: "chunk1",
              document_name: "Giáo trình Trí tuệ nhân tạo.pdf",
              chunk_id: "c42",
              page_number: 35,
              score: 0.87,
              rank: 1,
            },
          ],
        },
      ]}
    />,
  );
  expect(
    screen.getByText("Giáo trình Trí tuệ nhân tạo.pdf"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Trang 35 · Điểm tương đồng 0.87"),
  ).toBeInTheDocument();
});
test("does not invent a source card from references appearing in answer text", () => {
  render(
    <MessageList
      pendingQuestion=""
      messages={[
        {
          ...message,
          content: "Xem tài liệu example.pdf, trang 999.",
          sources: [],
        },
      ]}
    />,
  );
  expect(
    screen.queryByRole("region", { name: "Nguồn tham khảo" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Tải nguồn/ }),
  ).not.toBeInTheDocument();
});
test("distinguishes document summary progress from searching", () => {
  render(
    <MessageList
      messages={[]}
      pendingQuestion="Tóm tắt nội dung chính của tài liệu."
      pendingSummary
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    /Đang tổng hợp nội dung tài liệu/,
  );
});

const source = {
  id: "s1",
  document_id: "d1",
  document_chunk_id: null,
  document_name: "Tài liệu.pdf",
  chunk_id: "chunk1",
  page_number: 3,
  score: 0.8,
  rank: 1,
};
test("a server citation status identifies explicit citations without claiming correctness", () => {
  render(
    <MessageList
      pendingQuestion=""
      messages={[
        {
          ...message,
          evidence_status: "CITED",
          sources: [source],
        },
      ]}
    />,
  );
  expect(
    screen.getByRole("heading", { name: "Nguồn được trích dẫn" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/không tự xác nhận tính đúng đắn/i),
  ).toBeInTheDocument();
});
test.each([undefined, "RETRIEVED_ONLY"] as const)(
  "%s evidence uses a conservative retrieved-context heading",
  (evidence_status) => {
    render(
      <MessageList
        pendingQuestion=""
        messages={[
          {
            ...message,
            evidence_status,
            content: "`[nguồn](source:chunk1)`",
            sources: [source],
          },
        ]}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Tài liệu được truy xuất" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Nguồn được trích dẫn" }),
    ).not.toBeInTheDocument();
  },
);

describe("conversation scroll behavior", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mockDimensions() {
    const dimensions = { height: 1400, viewport: 400 };
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.getAttribute("role") === "log" ? dimensions.height : 0;
      },
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.getAttribute("role") === "log" ? dimensions.viewport : 0;
      },
    );
    return dimensions;
  }

  test("opens saved history at its latest message inside the chat container", () => {
    mockDimensions();
    render(<MessageList messages={[message]} pendingQuestion="" />);
    expect(screen.getByRole("log").scrollTop).toBe(1000);
    expect(window.scrollY).toBe(0);
    expect(
      screen.queryByRole("button", { name: "Xuống tin mới" }),
    ).not.toBeInTheDocument();
  });

  test("keeps following streaming text while the reader stays near the bottom", () => {
    const dimensions = mockDimensions();
    const messages = [message];
    const { rerender } = render(
      <MessageList messages={messages} pendingQuestion="Câu hỏi mới" />,
    );
    const log = screen.getByRole("log");
    dimensions.height = 1700;
    rerender(
      <MessageList
        messages={messages}
        pendingQuestion="Câu hỏi mới"
        pendingText="Nội dung được truyền từng phần."
      />,
    );
    expect(log.scrollTop).toBe(1300);
    expect(
      screen.queryByRole("button", { name: "Xuống tin mới" }),
    ).not.toBeInTheDocument();
  });

  test("preserves the reading position while streaming and after the answer is saved", () => {
    const dimensions = mockDimensions();
    const messages = [message];
    const { rerender } = render(
      <MessageList messages={messages} pendingQuestion="Câu hỏi mới" />,
    );
    const log = screen.getByRole("log");
    fireEvent.scroll(log, { target: { scrollTop: 240 } });
    dimensions.height = 1800;
    rerender(
      <MessageList
        messages={messages}
        pendingQuestion="Câu hỏi mới"
        pendingText="Nội dung mới ở cuối hội thoại."
      />,
    );
    expect(log.scrollTop).toBe(240);
    expect(screen.getByRole("button", { name: "Xuống tin mới" })).toBeVisible();
    rerender(
      <MessageList
        messages={[message, { ...message, id: "m2", content: "Đã hoàn tất." }]}
        pendingQuestion=""
      />,
    );
    expect(log.scrollTop).toBe(240);
  });

  test("the keyboard jump action returns to the latest text and resumes following", async () => {
    const user = userEvent.setup();
    const dimensions = mockDimensions();
    const messages = [message];
    const { rerender } = render(
      <MessageList messages={messages} pendingQuestion="Câu hỏi mới" />,
    );
    const log = screen.getByRole("log");
    fireEvent.scroll(log, { target: { scrollTop: 200 } });
    const jump = screen.getByRole("button", { name: "Xuống tin mới" });
    jump.focus();
    await user.keyboard("{Enter}");
    expect(log.scrollTop).toBe(1000);
    expect(log).toHaveFocus();
    expect(jump).not.toBeInTheDocument();
    dimensions.height = 1800;
    rerender(
      <MessageList
        messages={messages}
        pendingQuestion="Câu hỏi mới"
        pendingText="Tiếp tục câu trả lời."
      />,
    );
    expect(log.scrollTop).toBe(1400);
  });

  test("scrolling back near the bottom resumes following without a button press", () => {
    const dimensions = mockDimensions();
    const messages = [message];
    const { rerender } = render(
      <MessageList messages={messages} pendingQuestion="" />,
    );
    const log = screen.getByRole("log");
    fireEvent.scroll(log, { target: { scrollTop: 200 } });
    fireEvent.scroll(log, { target: { scrollTop: 960 } });
    expect(
      screen.queryByRole("button", { name: "Xuống tin mới" }),
    ).not.toBeInTheDocument();
    dimensions.height = 1900;
    rerender(
      <MessageList
        messages={[{ ...message, content: "Câu trả lời đã được cập nhật." }]}
        pendingQuestion=""
      />,
    );
    expect(log.scrollTop).toBe(1500);
  });

  test("upward wheel intent takes priority over an incoming stream update", () => {
    const dimensions = mockDimensions();
    const messages = [message];
    const { rerender } = render(
      <MessageList messages={messages} pendingQuestion="Câu hỏi mới" />,
    );
    const log = screen.getByRole("log");
    fireEvent.wheel(log, { deltaY: -100 });
    dimensions.height = 1800;
    rerender(
      <MessageList
        messages={messages}
        pendingQuestion="Câu hỏi mới"
        pendingText="Mảnh nội dung đến ngay sau thao tác cuộn."
      />,
    );
    expect(log.scrollTop).toBe(1000);
    expect(screen.getByRole("button", { name: "Xuống tin mới" })).toBeVisible();
  });

  test.each(["ArrowUp", "PageUp", "Home"])(
    "%s keeps keyboard reading ahead of an incoming update",
    (key) => {
      const dimensions = mockDimensions();
      const messages = [message];
      const { rerender } = render(
        <MessageList messages={messages} pendingQuestion="Câu hỏi mới" />,
      );
      const log = screen.getByRole("log");
      fireEvent.keyDown(log, { key });
      dimensions.height = 1800;
      rerender(
        <MessageList
          messages={messages}
          pendingQuestion="Câu hỏi mới"
          pendingText="Nội dung mới khi đang đọc bằng bàn phím."
        />,
      );
      expect(log.scrollTop).toBe(1000);
      expect(
        screen.getByRole("button", { name: "Xuống tin mới" }),
      ).toBeVisible();
    },
  );

  test("layout changes follow only when reading at the end", () => {
    const dimensions = mockDimensions();
    let notifyResize = () => {};
    // JSDOM has no layout observer; retain the browser callback to signal reflow.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notifyResize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<MessageList messages={[message]} pendingQuestion="" />);
    const log = screen.getByRole("log");
    dimensions.height = 1800;
    act(() => notifyResize());
    expect(log.scrollTop).toBe(1400);
    fireEvent.scroll(log, { target: { scrollTop: 300 } });
    dimensions.viewport = 500;
    act(() => notifyResize());
    expect(log.scrollTop).toBe(300);
    expect(screen.getByRole("button", { name: "Xuống tin mới" })).toBeVisible();
  });

  test("expanding a reference excerpt does not pull the reader down on the next update", async () => {
    const user = userEvent.setup();
    const dimensions = mockDimensions();
    const messages = [
      { ...message, sources: [{ ...source, text: "Đoạn tham chiếu dài." }] },
    ];
    const { rerender } = render(
      <MessageList messages={messages} pendingQuestion="Câu hỏi mới" />,
    );
    const log = screen.getByRole("log");
    await user.click(screen.getByText("Xem đoạn tham chiếu"));
    dimensions.height = 2000;
    rerender(
      <MessageList
        messages={messages}
        pendingQuestion="Câu hỏi mới"
        pendingText="Câu trả lời vẫn đang được tạo."
      />,
    );
    expect(log.scrollTop).toBe(1000);
    expect(screen.getByText("Đoạn tham chiếu dài.")).toBeVisible();
  });
});
