import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { WorkspaceLayout } from "../layouts/WorkspaceLayout";
import { ChatPage } from "../pages/ChatPage";
import { languageStore } from "../utils/languageStore";

vi.mock("../contexts/AuthContext", () => {
  const auth = {
    currentUser: {
      id: "student-1",
      full_name: "Sinh viên Kiểm thử",
      email: "student@example.com",
      role: "STUDENT" as const,
      is_active: true,
      created_at: "",
      updated_at: "",
    },
    logout: vi.fn(),
  };
  return { useAuth: () => auth, useOptionalAuth: () => auth };
});

const conversation = {
  id: "c1",
  user_id: "student-1",
  title: "Ôn tập Hệ thống thông tin",
  scope: "PRIVATE_DOCUMENT",
  subject_id: null,
  document_id: null,
  created_at: "",
  updated_at: "",
};

const makeExchange = (answer: string) => ({
  user_message: {
    id: "u1",
    conversation_id: "c1",
    role: "USER",
    content: "Explain RAG architecture",
    sources: [],
    created_at: "",
  },
  assistant_message: {
    id: "a1",
    conversation_id: "c1",
    role: "ASSISTANT",
    content: answer,
    sources: [],
    created_at: "",
    evidence_status: "NO_SOURCES",
  },
});

beforeEach(() => {
  window.localStorage.removeItem("smart-learning-rag.answer-language");
  languageStore.set("vi");
});

afterEach(() => {
  vi.unstubAllGlobals();
  languageStore.set("vi");
});

test("replaces Quick Search on the topbar with a bidirectional Tiếng Việt / English answer language switcher", async () => {
  const posts: RequestInit[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options: RequestInit = {}) => {
      if (options.method === "POST") {
        posts.push(options);
        const body = JSON.parse(String(options.body));
        const exchange =
          body.answer_language === "en"
            ? makeExchange("## Grounded Answer\n\nAnswered in English.")
            : makeExchange("## Đã kiểm tra\n\nTrả lời bằng tiếng Việt.");
        const sse = `event: complete\ndata: ${JSON.stringify(exchange)}\n\n`;
        return new Response(sse, {
          headers: { "Content-Type": "text/event-stream" },
        });
      }
      if (url.includes("/conversations/c1")) {
        return Response.json({ ...conversation, messages: [] });
      }
      return Response.json([conversation]);
    }),
  );

  render(
    <MemoryRouter initialEntries={["/student/conversations/c1"]}>
      <Routes>
        <Route path="/student" element={<WorkspaceLayout />}>
          <Route path="conversations/:conversationId" element={<ChatPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

  // Quick Search ("Tìm kiếm nhanh") is completely removed from the topbar.
  expect(screen.queryByText(/Tìm kiếm nhanh/i)).not.toBeInTheDocument();

  const switcher = await screen.findByRole("group", {
    name: "Đổi ngôn ngữ trả lời",
  });
  const viBtn = within(switcher).getByRole("button", { name: "Tiếng Việt" });
  const enBtn = within(switcher).getByRole("button", { name: "English" });

  expect(viBtn).toHaveAttribute("aria-pressed", "true");
  expect(enBtn).toHaveAttribute("aria-pressed", "false");

  // No duplicate answer-language dropdown is rendered inside MessageComposer.
  expect(
    screen.queryByRole("combobox", { name: "Ngôn ngữ trả lời" }),
  ).not.toBeInTheDocument();

  // Switch topbar language to English -> AI request sends answer_language: "en"
  await userEvent.click(enBtn);
  expect(enBtn).toHaveAttribute("aria-pressed", "true");
  expect(viBtn).toHaveAttribute("aria-pressed", "false");

  const input = await screen.findByRole("textbox", {
    name: "Câu hỏi của bạn",
  });
  await userEvent.type(input, "Giải thích kiến trúc RAG?");
  await userEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));

  await waitFor(() => expect(posts).toHaveLength(1));
  expect(JSON.parse(String(posts[0].body))).toEqual({
    content: "Giải thích kiến trúc RAG?",
    answer_language: "en",
  });
  expect(
    await screen.findByRole("heading", { name: "Grounded Answer" }),
  ).toBeInTheDocument();

  // Switch topbar language back to Tiếng Việt -> AI request answers in Vietnamese
  await userEvent.click(viBtn);
  expect(viBtn).toHaveAttribute("aria-pressed", "true");
  expect(enBtn).toHaveAttribute("aria-pressed", "false");

  await userEvent.type(
    screen.getByRole("textbox", { name: "Câu hỏi của bạn" }),
    "What is Hybrid Search?",
  );
  await userEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));

  await waitFor(() => expect(posts).toHaveLength(2));
  expect(JSON.parse(String(posts[1].body))).toEqual({
    content: "What is Hybrid Search?",
  });
});
