import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { ChatPage } from "./ChatPage";
import { AnswerLanguageSwitcher } from "../components/AnswerLanguageSwitcher";
import { AnswerLanguageProvider } from "../contexts/AnswerLanguageContext";
import { languageStore } from "../utils/languageStore";
import { tokenStore } from "../utils/tokenStore";
vi.mock("../contexts/AuthContext", () => {
  const auth = { currentUser: { id: "student", role: "STUDENT" } };
  return { useAuth: () => auth, useOptionalAuth: () => auth };
});

const conversation = {
  id: "c1",
  user_id: "student",
  title: "Ôn tập",
  scope: "PRIVATE_DOCUMENT",
  subject_id: null,
  document_id: null,
  created_at: "",
  updated_at: "",
};
const exchange = {
  user_message: {
    id: "u1",
    conversation_id: "c1",
    role: "USER",
    content: "Câu hỏi thử?",
    sources: [],
    created_at: "",
  },
  assistant_message: {
    id: "a1",
    conversation_id: "c1",
    role: "ASSISTANT",
    content: "## Đã kiểm tra\n\nCâu trả lời cuối.",
    sources: [],
    created_at: "",
    evidence_status: "NO_SOURCES",
  },
};
function fixture() {
  let stream: ReadableStreamDefaultController<Uint8Array>;
  let cancelled = false;
  let messages: unknown[] = [];
  let getCount = 0;
  let failHistory = false;
  const posts: RequestInit[] = [];
  const fetcher = vi.fn(async (url: string, options: RequestInit = {}) => {
    if (options.method === "POST") {
      posts.push(options);
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            stream = controller;
          },
          cancel() {
            cancelled = true;
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }
    if (url.includes("/conversations/c1")) {
      getCount += 1;
      if (failHistory) throw new TypeError("Fixture connection unavailable");
      return Response.json({ ...conversation, messages });
    }
    if (url.includes("/conversations/c2"))
      return Response.json({
        ...conversation,
        id: "c2",
        title: "Hội thoại thứ hai",
        messages: [],
      });
    return Response.json([
      conversation,
      { ...conversation, id: "c2", title: "Hội thoại thứ hai" },
    ]);
  });
  vi.stubGlobal("fetch", fetcher);
  return {
    posts,
    get cancelled() {
      return cancelled;
    },
    get getCount() {
      return getCount;
    },
    emit(text: string) {
      act(() => stream.enqueue(new TextEncoder().encode(text)));
    },
    close() {
      act(() => stream.close());
    },
    persisted() {
      messages = [exchange.user_message, exchange.assistant_message];
    },
    failReload() {
      failHistory = true;
    },
    recoverReload() {
      failHistory = false;
    },
  };
}
function renderChat() {
  act(() => languageStore.set("vi"));
  return render(
    <AnswerLanguageProvider>
      <MemoryRouter initialEntries={["/student/conversations/c1"]}>
        <AnswerLanguageSwitcher />
        <Link to="/other">Rời trang</Link>
        <Link to="/student/conversations/c2">Sang hội thoại thứ hai</Link>
        <Link to="/student/conversations/c1">Trở lại hội thoại đầu</Link>
        <Routes>
          <Route
            path="/student/conversations/:conversationId"
            element={<ChatPage />}
          />
          <Route path="/other" element={<p>Trang khác</p>} />
        </Routes>
      </MemoryRouter>
    </AnswerLanguageProvider>,
  );
}
async function ask() {
  await screen.findByRole("textbox", {
    name: /Câu hỏi của bạn|Your question/i,
  });
  await userEvent.type(screen.getByRole("textbox"), "Câu hỏi thử?");
  await userEvent.click(
    screen.getByRole("button", { name: /Gửi câu hỏi|Send question/i }),
  );
}
async function selectTopbarLanguage(target: "Tiếng Việt" | "English") {
  const trigger = await screen.findByRole("button", {
    name: /Đổi ngôn ngữ|Change language/i,
  });
  // The toggle flips the language on each click; click only when needed.
  if (!trigger.getAttribute("title")?.endsWith(`(${target})`))
    await userEvent.click(trigger);
}
afterEach(() => {
  vi.unstubAllGlobals();
  act(() => languageStore.set("vi"));
});

test("sends the chosen answer language without translating or reposting existing answers", async () => {
  const fixtureApi = fixture();
  renderChat();
  await selectTopbarLanguage("English");
  expect(fixtureApi.posts).toHaveLength(0);
  await ask();
  expect(JSON.parse(String(fixtureApi.posts[0].body))).toEqual({
    content: "Câu hỏi thử?",
    answer_language: "en",
  });
  const trigger = screen.getByRole("button", {
    name: /Đổi ngôn ngữ|Change language/i,
  });
  expect(trigger).toBeDisabled();
  fixtureApi.emit(`event: complete\ndata: ${JSON.stringify(exchange)}\n\n`);
  await waitFor(() => expect(trigger).toBeEnabled());
  await selectTopbarLanguage("Tiếng Việt");
  expect(fixtureApi.posts).toHaveLength(1);
  expect(
    screen.getByRole("heading", { name: "Đã kiểm tra" }),
  ).toBeInTheDocument();
});

test.each(["whole document", "selected pages"])(
  "uses English for %s summaries without changing their source scope",
  async (summary) => {
    const fixtureApi = fixture();
    renderChat();
    await selectTopbarLanguage("English");
    const sumBtn = await screen.findByRole("button", {
      name: /Tóm tắt tài liệu|Summarize document/i,
    });
    if (summary === "whole document") {
      await userEvent.click(sumBtn);
    } else {
      await userEvent.click(
        screen.getByRole("button", {
          name: /Chọn phạm vi để tóm tắt|Summarize range/i,
        }),
      );
      await userEvent.click(
        screen.getByRole("button", {
          name: /Tóm tắt các vị trí đã chọn|Summarize selected range/i,
        }),
      );
    }
    expect(JSON.parse(String(fixtureApi.posts[0].body))).toEqual({
      content:
        summary === "whole document"
          ? "Tóm tắt nội dung chính của tài liệu."
          : "Tóm tắt tài liệu từ vị trí 1 đến vị trí 5.",
      answer_language: "en",
    });
    const trigger = screen.getByRole("button", {
      name: /Đổi ngôn ngữ|Change language/i,
    });
    fixtureApi.emit(`event: complete\ndata: ${JSON.stringify(exchange)}\n\n`);
    await waitFor(() => expect(trigger).toBeEnabled());
  },
);

test("preserves the requested language and question during failed-history recovery without reposting", async () => {
  const fixtureApi = fixture();
  renderChat();
  await selectTopbarLanguage("English");
  await ask();
  fixtureApi.failReload();
  fixtureApi.close();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /Chưa tải lại được hội thoại|Unable to reload/i,
  );
  const trigger = screen.getByRole("button", {
    name: /Đổi ngôn ngữ|Change language/i,
  });
  expect(trigger).toBeDisabled();
  expect(screen.getByRole("textbox")).toHaveValue("Câu hỏi thử?");
  fixtureApi.recoverReload();
  await userEvent.click(
    screen.getByRole("button", { name: /^Thử lại$|^Retry$/i }),
  );
  await waitFor(() => expect(trigger).toBeEnabled());
  expect(fixtureApi.posts).toHaveLength(1);
  await userEvent.click(
    screen.getByRole("button", { name: /Gửi câu hỏi|Send question/i }),
  );
  expect(JSON.parse(String(fixtureApi.posts[1].body))).toEqual({
    content: "Câu hỏi thử?",
    answer_language: "en",
  });
  fixtureApi.emit(`event: complete\ndata: ${JSON.stringify(exchange)}\n\n`);
  await waitFor(() => expect(trigger).toBeEnabled());
});

test("shows incremental plain text then replaces it with only the validated persisted exchange", async () => {
  const fixtureApi = fixture();
  renderChat();
  await ask();
  fixtureApi.emit(
    'event: status\ndata: {"stage":"retrieving"}\n\nevent: delta\ndata: {"text":"## Bản nháp [nguồn](source:unknown)"}\n\n',
  );
  const log = screen.getByRole("log");
  expect(
    await within(log).findByText("## Bản nháp [nguồn](source:unknown)"),
  ).toBeInTheDocument();
  expect(within(log).queryByRole("heading")).not.toBeInTheDocument();
  expect(within(log).queryByRole("link")).not.toBeInTheDocument();
  expect(screen.getByText(/chưa hoàn tất kiểm tra/i)).toBeInTheDocument();
  fixtureApi.emit(`event: complete\ndata: ${JSON.stringify(exchange)}\n\n`);
  expect(
    await within(log).findByRole("heading", { name: "Đã kiểm tra" }),
  ).toBeInTheDocument();
  expect(within(log).queryByText(/Bản nháp/)).not.toBeInTheDocument();
  expect(within(log).getAllByText("Câu hỏi thử?")).toHaveLength(1);
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(fixtureApi.posts).toHaveLength(1);
});

test("stop discards the partial answer and preserves the question for retry", async () => {
  const fixtureApi = fixture();
  renderChat();
  await ask();
  fixtureApi.emit('event: delta\ndata: {"text":"Chưa hoàn tất"}\n\n');
  await screen.findByText("Chưa hoàn tất", { exact: true });
  await userEvent.click(screen.getByRole("button", { name: "Dừng trả lời" }));
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  expect(screen.getByRole("textbox")).toHaveValue("Câu hỏi thử?");
  expect(
    screen.queryByText("Chưa hoàn tất", { exact: true }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(/Đã dừng/);
  expect(fixtureApi.cancelled).toBe(true);
  expect(fixtureApi.posts).toHaveLength(1);
});

test("truncated completion reconciles saved history without duplicate visible messages or lost drafts", async () => {
  const fixtureApi = fixture();
  renderChat();
  await ask();
  fixtureApi.persisted();
  fixtureApi.emit('event: delta\ndata: {"text":"Bản tạm"}\n\n');
  fixtureApi.close();
  expect(
    await screen.findByRole("heading", { name: "Đã kiểm tra" }),
  ).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  expect(screen.getByRole("textbox")).toHaveValue("Câu hỏi thử?");
  expect(
    within(screen.getByRole("log")).getAllByText("Câu hỏi thử?"),
  ).toHaveLength(1);
  expect(screen.queryByText("Bản tạm")).not.toBeInTheDocument();
  expect(fixtureApi.getCount).toBe(2);
  expect(fixtureApi.posts).toHaveLength(1);
});

test("an error event restores a summary question sent outside the textarea", async () => {
  const fixtureApi = fixture();
  renderChat();
  await screen.findByRole("textbox");
  await userEvent.click(
    screen.getByRole("button", { name: "Tóm tắt tài liệu" }),
  );
  fixtureApi.emit(
    'event: error\ndata: {"message":"Chưa kiểm tra được nguồn."}\n\n',
  );
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  await waitFor(() =>
    expect(screen.getByRole("textbox")).toHaveValue(
      "Tóm tắt nội dung chính của tài liệu.",
    ),
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Chưa kiểm tra được nguồn.",
  );
});

test("route navigation aborts an active request and ignores late completion", async () => {
  const fixtureApi = fixture();
  renderChat();
  await ask();
  await userEvent.click(screen.getByRole("link", { name: "Rời trang" }));
  expect(await screen.findByText("Trang khác")).toBeInTheDocument();
  await waitFor(() => expect(fixtureApi.posts[0].signal?.aborted).toBe(true));
  expect(fixtureApi.cancelled).toBe(true);
  expect(fixtureApi.getCount).toBe(1);
});

test("a failed history reload keeps retries blocked until history is recovered without posting again", async () => {
  const fixtureApi = fixture();
  renderChat();
  await ask();
  fixtureApi.failReload();
  fixtureApi.close();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /Chưa tải lại được hội thoại/,
  );
  expect(screen.getByRole("textbox")).toHaveValue("Câu hỏi thử?");
  expect(screen.getByRole("button", { name: "Gửi câu hỏi" })).toBeDisabled();
  fixtureApi.persisted();
  fixtureApi.recoverReload();
  await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(
    await screen.findByRole("heading", { name: "Đã kiểm tra" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Gửi câu hỏi" })).toBeEnabled();
  expect(fixtureApi.posts).toHaveLength(1);
  expect(
    within(screen.getByRole("log")).getAllByText("Câu hỏi thử?"),
  ).toHaveLength(1);
});

test("suggestions fill and focus the draft without sending or discarding existing text", async () => {
  const fixtureApi = fixture();
  tokenStore.set("draft-test-session");
  renderChat();
  const composer = await screen.findByRole("textbox", {
    name: "Câu hỏi của bạn",
  });
  await userEvent.click(
    screen.getByRole("button", {
      name: "Giải thích các khái niệm quan trọng.",
    }),
  );
  expect(composer).toHaveValue("Giải thích các khái niệm quan trọng.");
  expect(composer).toHaveFocus();
  await userEvent.clear(composer);
  await userEvent.type(composer, "Chủ đề tôi muốn hỏi");
  await userEvent.click(
    screen.getByRole("button", {
      name: "Lập dàn ý ôn tập từ nội dung đã chọn.",
    }),
  );
  expect(composer).toHaveValue(
    "Chủ đề tôi muốn hỏi\n\nLập dàn ý ôn tập từ nội dung đã chọn.",
  );
  expect(fixtureApi.posts).toHaveLength(0);
});

test("separate drafts survive conversation navigation and remount in the same session", async () => {
  fixture();
  tokenStore.set("draft-test-session");
  const view = renderChat();
  await screen.findByRole("textbox");
  await userEvent.type(screen.getByRole("textbox"), "Bản nháp hội thoại một");
  await userEvent.click(
    screen.getByRole("link", { name: "Sang hội thoại thứ hai" }),
  );
  expect(await screen.findByRole("textbox")).toHaveValue("");
  await userEvent.type(screen.getByRole("textbox"), "Bản nháp hội thoại hai");
  await userEvent.click(
    screen.getByRole("link", { name: "Trở lại hội thoại đầu" }),
  );
  expect(await screen.findByRole("textbox")).toHaveValue(
    "Bản nháp hội thoại một",
  );
  view.unmount();
  renderChat();
  expect(await screen.findByRole("textbox")).toHaveValue(
    "Bản nháp hội thoại một",
  );
});

test("ending the session removes saved drafts before another login", async () => {
  fixture();
  tokenStore.set("draft-first-session");
  const view = renderChat();
  await screen.findByRole("textbox");
  await userEvent.type(
    screen.getByRole("textbox"),
    "Câu hỏi riêng của phiên cũ",
  );
  view.unmount();
  tokenStore.clear();
  tokenStore.set("draft-second-session");
  renderChat();
  expect(await screen.findByRole("textbox")).toHaveValue("");
});
