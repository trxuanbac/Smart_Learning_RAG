import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";
import { ConversationsPage } from "./ConversationsPage";
import { conversationApi } from "../api/conversationApi";
import type { Conversation } from "../types/domain";
import { chooseOption } from "../test/choose";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ currentUser: { id: "u1", role: "STUDENT" } }),
}));
vi.mock("../api/conversationApi", () => ({
  conversationApi: {
    listPage: vi.fn(),
    list: vi.fn(),
    delete: vi.fn(),
    rename: vi.fn(),
    get: vi.fn(),
  },
}));
const conversation: Conversation = {
  id: "c1",
  title: "First",
  user_id: "u1",
  scope: "SUBJECT",
  subject_id: "s1",
  document_id: null,
  created_at: "",
  updated_at: "",
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(conversationApi.list).mockResolvedValue([conversation]);
});

test("history requests one page, searches on the server and resets pagination", async () => {
  vi.mocked(conversationApi.listPage).mockImplementation(async (options) => ({
    items: [
      {
        ...conversation,
        title: options?.q
          ? "Search result"
          : options?.offset
            ? "Later"
            : "First",
      },
    ],
    total: options?.q ? 1 : 21,
    offset: options?.offset ?? 0,
    limit: 20,
  }));
  render(
    <MemoryRouter>
      <ConversationsPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("First")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Sau" }));
  expect(await screen.findByText("Later")).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Tìm hội thoại"), "100%_\\");
  expect(await screen.findByText("Search result")).toBeInTheDocument();
  expect(conversationApi.listPage).toHaveBeenLastCalledWith(
    expect.objectContaining({
      q: "100%_\\",
      offset: 0,
      limit: 20,
      signal: expect.any(AbortSignal),
    }),
  );
  expect(conversationApi.list).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Sau" })).toBeDisabled();
});

test("history errors offer retry and scoped empty results explain filters", async () => {
  vi.mocked(conversationApi.listPage)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ items: [], total: 0, offset: 0, limit: 20 });
  render(
    <MemoryRouter>
      <ConversationsPage />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("offline");
  await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(
    await screen.findByText("Bắt đầu cuộc trò chuyện đầu tiên"),
  ).toBeInTheDocument();
  await chooseOption(
    userEvent,
    screen.getByLabelText("Lọc phạm vi hội thoại"),
    "DOCUMENT",
  );
  await waitFor(() =>
    expect(screen.getByText("Không có hội thoại phù hợp")).toBeInTheDocument(),
  );
});
