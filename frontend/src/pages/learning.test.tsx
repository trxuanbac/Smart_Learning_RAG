import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { ClassesPage } from "./ClassesPage";
import { StudyPage } from "./StudyPage";
import { NotebookPage } from "./NotebookPage";
import { AuditPage } from "./AuditPage";
import { NotebookProvider } from "../components/learning/NotebookContext";
import { SourceCard } from "../components/SourceCard";
import { chooseOption } from "../test/choose";

const auth = vi.hoisted(() => ({ role: "LECTURER" }));
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    currentUser: { id: "u1", full_name: "Người dùng", role: auth.role },
  }),
}));
afterEach(() => vi.unstubAllGlobals());

type Handler = (url: string, init?: RequestInit) => Response | undefined;
function serve(handler: Handler) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return handler(url, init) ?? Response.json([]);
    }),
  );
  return calls;
}

const item = (id: string, question: string) => ({
  id,
  question,
  options: ["Tĩnh", "Động", "Cả hai", "Không"],
  correct_index: 0,
  explanation: "Theo giáo trình.",
  source: { document_id: "d1", document_name: "Mang.pdf", page_number: 3 },
});
const insights = (learners: number) => ({
  subject_id: "s1",
  subject_code: "NET",
  subject_name: "Mạng máy tính",
  days: 30,
  question_count: 4,
  learner_count: learners,
  answer_count: 4,
  sourced_answer_count: 3,
  helpful_count: 1,
  unhelpful_count: 1,
  daily_questions: [
    { day: "2026-12-16", count: 1 },
    { day: "2026-12-17", count: 3 },
  ],
  top_pages: [
    { document_id: "d1", document_name: "Mang.pdf", page_number: 3, count: 5 },
  ],
  keywords: [{ term: "định tuyến", count: 3 }],
  recent_questions:
    learners >= 3
      ? [{ text: "Định tuyến tĩnh là gì?", asked_at: "2026-12-17T08:00:00Z" }]
      : [],
  unhelpful_questions: [],
  privacy_floor: 3,
});

it("lecturer class view shows anonymous activity and hides texts below the floor", async () => {
  auth.role = "LECTURER";
  serve((url) => {
    if (url.includes("/subjects/teaching"))
      return Response.json([
        {
          subject_id: "s1",
          subject_code: "NET",
          subject_name: "Mạng máy tính",
          is_assigned: true,
          restricted: false,
          student_count: 0,
          document_count: 2,
          ready_count: 2,
          processing_count: 0,
          failed_count: 0,
          question_count_7d: 4,
          study_set_count: 0,
          pinned_count: 0,
        },
      ]);
    if (url.includes("/insights")) return Response.json(insights(2));
    return undefined;
  });
  render(
    <MemoryRouter>
      <ClassesPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("75%")).toBeInTheDocument(); // sourced answers
  expect(screen.getByText("định tuyến")).toBeInTheDocument();
  expect(
    screen.getByLabelText(/Câu hỏi mỗi ngày trong 2 ngày, tổng 4/),
  ).toBeInTheDocument();
  expect(screen.getAllByText(/chỉ hiện khi có từ 3 học viên/)).toHaveLength(2);
  expect(screen.queryByText("Định tuyến tĩnh là gì?")).not.toBeInTheDocument();
});

it("lecturer pins questions for the class in order", async () => {
  auth.role = "LECTURER";
  const calls = serve((url, init) => {
    if (url.includes("/subjects/teaching"))
      return Response.json([
        {
          subject_id: "s1",
          subject_code: "NET",
          subject_name: "Mạng",
          is_assigned: true,
        },
      ]);
    if (url.includes("/insights")) return Response.json(insights(3));
    if (url.includes("/pinned-questions") && init?.method === "PUT")
      return Response.json([
        {
          id: "p1",
          subject_id: "s1",
          text: "So sánh RIP và OSPF",
          position: 0,
        },
      ]);
    return undefined;
  });
  render(
    <MemoryRouter>
      <ClassesPage />
    </MemoryRouter>,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: /Thêm câu hỏi/ }),
  );
  await userEvent.type(
    screen.getByLabelText("Câu hỏi ghim 1"),
    "So sánh RIP và OSPF",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Lưu câu hỏi ghim" }),
  );
  await waitFor(() =>
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      questions: ["So sánh RIP và OSPF"],
    }),
  );
});

it("learner practises a study set and the round is saved with missed items", async () => {
  auth.role = "STUDENT";
  const set = {
    id: "set1",
    subject_id: "s1",
    subject_name: "Mạng",
    subject_code: "NET",
    title: "Ôn chương 3",
    description: null,
    published: true,
    item_count: 2,
    created_by: "l1",
    created_by_name: "Cô Lan",
    can_manage: false,
    created_at: "2026-12-17T08:00:00Z",
    updated_at: "2026-12-17T08:00:00Z",
  };
  const calls = serve((url) => {
    if (url.includes("/study-attempts/progress"))
      return Response.json({
        attempt_count: 0,
        average_percent: null,
        best_percent: null,
        recent: [],
        review_items: [],
      });
    if (url.endsWith("/study-sets/set1"))
      return Response.json({
        ...set,
        items: [item("q1", "Câu một?"), item("q2", "Câu hai?")],
      });
    if (url.includes("/study-sets")) return Response.json([set]);
    if (url.includes("/study-attempts"))
      return Response.json({ id: "a1" }, { status: 201 });
    return undefined;
  });
  render(
    <MemoryRouter>
      <StudyPage />
    </MemoryRouter>,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Luyện tập" }),
  );
  const questions = await screen.findAllByRole("listitem");
  await userEvent.click(
    within(questions[0]).getByRole("button", { name: /Tĩnh/ }),
  );
  await userEvent.click(
    within(questions[1]).getByRole("button", { name: /Động/ }),
  );
  expect(await screen.findByText("1/2 đúng")).toBeInTheDocument();
  await waitFor(() => {
    const posted = calls.find((call) => call.method === "POST");
    expect(posted?.body).toMatchObject({
      study_set_id: "set1",
      correct_count: 1,
      total_count: 2,
    });
    expect(
      (posted?.body as { review_items: { id: string }[] }).review_items.map(
        (x) => x.id,
      ),
    ).toEqual(["q2"]);
  });
});

it("source cards save to and remove from the notebook", async () => {
  auth.role = "STUDENT";
  const calls = serve((url, init) => {
    if (url.includes("/notebook/saved")) return Response.json({});
    if (url.endsWith("/notebook") && init?.method === "POST")
      return Response.json({ id: "n1" }, { status: 201 });
    if (url.includes("/notebook/n1"))
      return new Response(null, { status: 204 });
    return undefined;
  });
  render(
    <NotebookProvider messageIds={["m1"]}>
      <SourceCard
        source={{
          id: "src1",
          document_id: "d1",
          document_chunk_id: null,
          document_name: "Mang.pdf",
          chunk_id: null,
          page_number: 3,
          score: 0.8,
          rank: 1,
        }}
      />
    </NotebookProvider>,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Lưu Mang.pdf vào sổ tay" }),
  );
  const saved = await screen.findByRole("button", {
    name: "Bỏ Mang.pdf khỏi sổ tay",
  });
  expect(saved).toHaveAttribute("aria-pressed", "true");
  expect(calls.find((call) => call.method === "POST")?.body).toEqual({
    message_source_id: "src1",
  });
  await userEvent.click(saved);
  await screen.findByRole("button", { name: "Lưu Mang.pdf vào sổ tay" });
  expect(calls.some((call) => call.method === "DELETE")).toBe(true);
});

it("notebook lists saved sources with their question and note", async () => {
  auth.role = "STUDENT";
  serve((url) =>
    url.includes("/notebook")
      ? Response.json(
          [
            {
              id: "n1",
              message_id: "m1",
              message_source_id: "src1",
              conversation_id: "c1",
              document_id: "d1",
              document_name: "Mang.pdf",
              page_number: 3,
              chunk_id: null,
              question: "Định tuyến tĩnh là gì?",
              excerpt: "Định tuyến tĩnh do quản trị viên cấu hình.",
              note: "Nhớ ví dụ",
              created_at: "2026-12-17T08:00:00Z",
              updated_at: "2026-12-17T08:00:00Z",
            },
          ],
          { headers: { "X-Total-Count": "1" } },
        )
      : undefined,
  );
  render(
    <MemoryRouter>
      <NotebookPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Nhớ ví dụ")).toBeInTheDocument();
  expect(screen.getByText("Trang 3")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Mở hội thoại" })).toHaveAttribute(
    "href",
    "/student/conversations/c1",
  );
});

it("notebook expands long passages and adds a note where there is none", async () => {
  auth.role = "STUDENT";
  const long = "Đoạn dài. ".repeat(40);
  const calls = serve((url, init) =>
    url.includes("/notebook/n2") && init?.method === "PATCH"
      ? Response.json({})
      : url.includes("/notebook")
        ? Response.json(
            [
              {
                id: "n2",
                message_id: "m2",
                message_source_id: "src2",
                conversation_id: "c2",
                document_id: "d2",
                document_name: "Dai.pdf",
                page_number: 9,
                chunk_id: null,
                question: "Đoạn dài là gì?",
                excerpt: long,
                note: null,
                created_at: "2026-12-17T08:00:00Z",
                updated_at: "2026-12-17T08:00:00Z",
              },
            ],
            { headers: { "X-Total-Count": "1" } },
          )
        : undefined,
  );
  render(
    <MemoryRouter>
      <NotebookPage />
    </MemoryRouter>,
  );
  const more = await screen.findByRole("button", { name: "Xem cả đoạn" });
  expect(more).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(more);
  expect(screen.getByRole("button", { name: "Thu gọn" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  expect(screen.queryByRole("button", { name: "Sửa ghi chú" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Thêm ghi chú" }));
  await userEvent.type(screen.getByLabelText("Ghi chú"), "Ôn lại");
  await userEvent.click(screen.getByRole("button", { name: "Lưu ghi chú" }));
  await waitFor(() =>
    expect(calls.some((call) => call.method === "PATCH")).toBe(true),
  );
});

it("an empty notebook explains how to save a passage", async () => {
  auth.role = "STUDENT";
  serve((url) =>
    url.includes("/notebook")
      ? Response.json([], { headers: { "X-Total-Count": "0" } })
      : undefined,
  );
  render(
    <MemoryRouter>
      <NotebookPage />
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole("heading", { name: "Sổ tay còn trống" }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByRole("link", { name: "Mở hội thoại" })).toHaveAttribute(
    "href",
    "/student/conversations",
  );
});

it("audit log filters by action group", async () => {
  auth.role = "ADMIN";
  const calls = serve((url) =>
    url.includes("/audit-events")
      ? Response.json(
          [
            {
              id: "e1",
              actor_id: "a1",
              actor_name: "Quản trị",
              actor_role: "ADMIN",
              action: "user.role",
              target_type: "user",
              target_id: "u2",
              summary: "Đổi vai trò Lan thành LECTURER",
              created_at: "2026-12-17T08:00:00Z",
            },
          ],
          { headers: { "X-Total-Count": "1" } },
        )
      : undefined,
  );
  render(
    <MemoryRouter>
      <AuditPage />
    </MemoryRouter>,
  );
  expect(
    await screen.findByText("Đổi vai trò Lan thành LECTURER"),
  ).toBeInTheDocument();
  expect(screen.getByText("Đổi vai trò")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: /17\/12\/2026.*1 thao tác/ }),
  ).toBeInTheDocument();
  await chooseOption(userEvent, screen.getByLabelText("Loại thao tác"), "user");
  await waitFor(() =>
    expect(calls.some((call) => call.url.includes("action=user"))).toBe(true),
  );
});

it("shuffled study set maps picked option back to canonical index when grading", async () => {
  auth.role = "STUDENT";
  const shuffledSet = {
    id: "set-shuf",
    subject_id: "s1",
    subject_name: "Mạng",
    subject_code: "NET",
    title: "Kiểm tra đảo đề",
    description: null,
    published: true,
    shuffle_questions: true,
    time_limit_minutes: 5,
    item_count: 2,
    created_by: "l1",
    created_by_name: "Cô Lan",
    can_manage: false,
    created_at: "2026-12-17T08:00:00Z",
    updated_at: "2026-12-17T08:00:00Z",
  };
  const calls = serve((url) => {
    if (url.includes("/study-attempts/progress"))
      return Response.json({
        attempt_count: 0,
        average_percent: null,
        best_percent: null,
        recent: [],
        review_items: [],
      });
    if (url.endsWith("/study-sets/set-shuf"))
      return Response.json({
        ...shuffledSet,
        items: [item("q1", "Câu một?"), item("q2", "Câu hai?")],
      });
    if (url.includes("/study-sets")) return Response.json([shuffledSet]);
    if (url.includes("/study-attempts"))
      return Response.json({ id: "a-shuf" }, { status: 201 });
    return undefined;
  });
  render(
    <MemoryRouter>
      <StudyPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Đảo đề")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Làm bài" }));
  expect(await screen.findByText(/đã đảo đề & đáp án/)).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Xem cả danh sách" }),
  );
  const cards = screen.getAllByRole("listitem");
  // Click the canonical right option text ("Tĩnh", canonical index 0) regardless of shuffled A-D position
  for (const card of cards) {
    await userEvent.click(within(card).getByRole("button", { name: /Tĩnh/ }));
  }
  await userEvent.click(screen.getByRole("button", { name: "Nộp bài" }));
  expect(await screen.findByText("2/2 đúng")).toBeInTheDocument();
  await waitFor(() => {
    const posted = calls.find((call) => call.method === "POST");
    expect(posted?.body).toMatchObject({
      study_set_id: "set-shuf",
      correct_count: 2,
      total_count: 2,
      answers: [
        { item_id: "q1", chosen: 0, correct: true },
        { item_id: "q2", chosen: 0, correct: true },
      ],
    });
  });
});

it("notebook exports saved passages as a Markdown study guide", async () => {
  auth.role = "STUDENT";
  const createObjectURL = vi.fn(() => "blob:md");
  Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
  serve((url) =>
    url.includes("/notebook")
      ? Response.json(
          [
            {
              id: "n1",
              message_id: "m1",
              message_source_id: "src1",
              conversation_id: "c1",
              document_id: "d1",
              document_name: "Mang.pdf",
              page_number: 3,
              chunk_id: null,
              question: "Định tuyến tĩnh là gì?",
              excerpt: "Định tuyến tĩnh do quản trị viên cấu hình.",
              note: "Nhớ ví dụ",
              created_at: "2026-12-17T08:00:00Z",
              updated_at: "2026-12-17T08:00:00Z",
            },
          ],
          { headers: { "X-Total-Count": "1" } },
        )
      : undefined,
  );
  render(
    <MemoryRouter>
      <NotebookPage />
    </MemoryRouter>,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Xuất đề cương (.md)" }),
  );
  await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
});
