import { act, render, screen, waitFor } from "@testing-library/react";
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
  act(() => languageStore.set("vi"));
});

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => languageStore.set("vi"));
});

test("renders an icon-only language toggle that switches both UI chrome and AI response language in one click", async () => {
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

  // One-click toggle: there is no language menu at all.
  expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument();
  expect(await screen.findByText("Tổng quan")).toBeInTheDocument();
  expect(
    await screen.findByRole("button", { name: "Tóm tắt tài liệu" }),
  ).toBeInTheDocument();

  const langTrigger = screen.getByRole("button", { name: "Đổi ngôn ngữ" });
  // Only the decorative VI/EN icon inside, no visible label of its own.
  const icon = langTrigger.querySelector("svg.topic-icon");
  expect(icon).toHaveAttribute("aria-hidden", "true");
  expect(langTrigger.textContent).toBe(icon?.textContent);

  expect(langTrigger).toHaveAttribute("title", "Đổi ngôn ngữ (Tiếng Việt)");

  // One click switches straight to English, no menu in between.
  await userEvent.click(langTrigger);
  expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument();

  // Entire UI chrome switches to English
  expect(await screen.findByText("Overview")).toBeInTheDocument();
  expect(screen.getByText("Subjects")).toBeInTheDocument();
  expect(screen.getByText("Documents")).toBeInTheDocument();
  expect(screen.getAllByText("Student").length).toBeGreaterThanOrEqual(2);
  expect(
    screen.getByRole("button", { name: "Summarize document" }),
  ).toBeInTheDocument();

  // Sending a question also sends answer_language: "en"
  const input = await screen.findByRole("textbox", {
    name: "Your question",
  });
  await userEvent.type(input, "Giải thích kiến trúc RAG?");
  await userEvent.click(screen.getByRole("button", { name: "Send question" }));

  await waitFor(() => expect(posts).toHaveLength(1));
  expect(JSON.parse(String(posts[0].body))).toEqual({
    content: "Giải thích kiến trúc RAG?",
    answer_language: "en",
  });
  expect(
    await screen.findByRole("heading", { name: "Grounded Answer" }),
  ).toBeInTheDocument();

  const englishTrigger = screen.getByRole("button", {
    name: "Change language",
  });
  expect(englishTrigger).toHaveAttribute("title", "Change language (English)");
  expect(englishTrigger).toHaveAttribute("data-lang", "en");

  // A second click -> UI and AI responses return to Vietnamese
  await userEvent.click(englishTrigger);

  expect(await screen.findByText("Tổng quan")).toBeInTheDocument();
  expect(screen.getByText("Môn học")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Tóm tắt tài liệu" }),
  ).toBeInTheDocument();

  await userEvent.type(
    screen.getByRole("textbox", { name: "Câu hỏi của bạn" }),
    "What is Hybrid Search?",
  );
  await userEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));

  await waitFor(() => expect(posts).toHaveLength(2));
  expect(JSON.parse(String(posts[1].body))).toEqual({
    content: "What is Hybrid Search?",
  });
}, 20_000); // Renders most of the app; slower than the 5 s default on CI runners.
