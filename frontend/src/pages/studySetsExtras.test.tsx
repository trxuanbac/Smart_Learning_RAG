import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { StudyPage } from "./StudyPage";
import { StudySetResultsPage } from "./StudySetResultsPage";
import { ClassGroupsPanel } from "../components/learning/ClassGroupsPanel";
import { StudySetExportMenu } from "../components/learning/StudySetExportMenu";
import type { StudySet } from "../api/learningApi";
import { chooseOption } from "../test/choose";

vi.mock("../contexts/AuthContext", () => {
  const value = {
    currentUser: { id: "u1", full_name: "Người học", role: "STUDENT" },
  };
  return {
    useAuth: () => value,
    useOptionalAuth: () => value,
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Call = { url: string; method: string; body?: unknown };
function serve(handler: (url: string, init?: RequestInit) => unknown) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        body:
          typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      const answer = handler(url, init);
      return answer instanceof Response
        ? answer
        : Response.json(answer ?? [], {
            status: init?.method === "POST" ? 201 : 200,
          });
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
  level: "remember" as const,
  source: { document_id: "d1", document_name: "Mang.pdf", page_number: 3 },
});
const baseSet: StudySet = {
  id: "set1",
  subject_id: "s1",
  subject_name: "Mạng",
  subject_code: "NET",
  title: "Kiểm tra chương 3",
  description: null,
  published: true,
  item_count: 2,
  created_by: "l1",
  created_by_name: "Cô Lan",
  can_manage: false,
  class_group_id: "g1",
  class_group_name: "Nhóm sáng",
  time_limit_minutes: 1,
  due_at: "2099-01-01T08:00:00Z",
  created_at: "2026-12-17T08:00:00Z",
  updated_at: "2026-12-17T08:00:00Z",
};
const emptyProgress = {
  attempt_count: 0,
  average_percent: null,
  best_percent: null,
  recent: [],
  review_items: [],
  review_queue: [],
  upcoming_count: 0,
  next_review_at: null,
  mastered_count: 0,
};

function studyServer(progress: object = emptyProgress) {
  return serve((url, init) => {
    if (url.includes("/study-attempts/progress")) return progress;
    if (url.includes("/study-attempts") && init?.method === "POST")
      return { id: "a1" };
    if (url.endsWith("/study-sets/set1"))
      return {
        ...baseSet,
        items: [item("q1", "Câu một?"), item("q2", "Câu hai?")],
      };
    if (url.includes("/study-sets")) return [baseSet];
    return undefined;
  });
}

it("a timed set hides answers until the paper is handed in", async () => {
  const calls = studyServer();
  render(
    <MemoryRouter>
      <StudyPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Nhóm sáng")).toBeInTheDocument();
  expect(screen.getByText("1 phút")).toBeInTheDocument();
  expect(screen.getByText(/^Hạn /)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Làm bài" }));

  expect(await screen.findByText(/Còn 1:00|Còn 0:5\d/)).toBeInTheDocument();
  const questions = screen.getAllByRole("listitem");
  await userEvent.click(
    within(questions[0]).getByRole("button", { name: /Động/ }),
  );
  // An answer can still be changed and nothing is graded yet.
  await userEvent.click(
    within(questions[0]).getByRole("button", { name: /Tĩnh/ }),
  );
  expect(
    within(questions[0]).getByRole("button", { name: /Tĩnh/ }),
  ).toHaveAttribute("data-state", "picked");
  expect(screen.queryByText(/Theo giáo trình/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Thẻ nhớ" })).toBeDisabled();

  await userEvent.click(
    screen.getByRole("button", { name: "Nộp bài (còn 1 câu chưa làm)" }),
  );
  expect(await screen.findByText("1/2 đúng")).toBeInTheDocument();
  expect(screen.getByText(/Chưa trả lời\./)).toBeInTheDocument();
  await waitFor(() => {
    const posted = calls.find((call) => call.method === "POST");
    expect(posted?.body).toMatchObject({
      study_set_id: "set1",
      mode: "quiz",
      correct_count: 1,
      total_count: 2,
      answers: [
        { study_set_id: "set1", item_id: "q1", chosen: 0, correct: true },
        { study_set_id: "set1", item_id: "q2", chosen: null, correct: false },
      ],
    });
  });
});

it("the paper is handed in when the clock runs out", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  const calls = studyServer();
  render(
    <MemoryRouter>
      <StudyPage />
    </MemoryRouter>,
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(await screen.findByRole("button", { name: "Làm bài" }));
  expect(await screen.findByText("Còn 1:00")).toBeInTheDocument();
  await act(async () => {
    vi.advanceTimersByTime(61_000);
  });
  expect(await screen.findByText("0/2 đúng")).toBeInTheDocument();
  await waitFor(() =>
    expect(calls.some((call) => call.method === "POST")).toBe(true),
  );
  const posted = calls.find((call) => call.method === "POST")!;
  expect((posted.body as { duration_seconds: number }).duration_seconds).toBe(
    61,
  );
});

it("a review round is recorded as a review with each item's set", async () => {
  const calls = studyServer({
    ...emptyProgress,
    review_queue: [
      {
        item: item("q2", "Câu hai?"),
        study_set_id: "set1",
        box: 1,
        due_at: "2026-12-17T08:00:00Z",
      },
    ],
    upcoming_count: 2,
    next_review_at: "2026-12-20T08:00:00Z",
    mastered_count: 1,
  });
  render(
    <MemoryRouter>
      <StudyPage />
    </MemoryRouter>,
  );
  expect(
    await screen.findByText("1 câu đến hạn ôn lại hôm nay."),
  ).toBeInTheDocument();
  expect(screen.getByText(/1 câu bạn đã nhớ chắc\./)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /Ôn lại ngay/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Tĩnh/ }));
  await waitFor(() => {
    const posted = calls.find((call) => call.method === "POST");
    expect(posted?.body).toMatchObject({
      mode: "review",
      correct_count: 1,
      total_count: 1,
      answers: [{ study_set_id: "set1", item_id: "q2", correct: true }],
    });
    expect(posted?.body).not.toHaveProperty("study_set_id");
  });
  expect(await screen.findByText(/đã cập nhật lịch ôn/)).toBeInTheDocument();
});

it("?review=1 from the home page opens the questions due today", async () => {
  studyServer({
    ...emptyProgress,
    review_queue: [
      {
        item: item("q2", "Câu hai?"),
        study_set_id: "set1",
        box: 0,
        due_at: "2026-12-17T08:00:00Z",
      },
    ],
  });
  render(
    <MemoryRouter initialEntries={["/student/study?review=1"]}>
      <StudyPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Câu hai?")).toBeInTheDocument();
  expect(screen.getByText("Ôn lại câu đã sai")).toBeInTheDocument();
});

it("results list the hardest question first and filter by group", async () => {
  const analysis = (groupId: string | null) => ({
    study_set_id: "set1",
    class_group_id: groupId,
    attempt_count: 5,
    student_count: groupId ? 2 : 4,
    average_percent: 63,
    late_count: 1,
    average_duration_seconds: 95,
    items: [
      {
        ...item("q1", "Câu dễ?"),
        item_id: "q1",
        position: 1,
        answered: 4,
        correct: 4,
        correct_percent: 100,
        choices: [4, 0, 0, 0, 0],
      },
      {
        ...item("q2", "Câu khó?"),
        item_id: "q2",
        position: 2,
        answered: 4,
        correct: 1,
        correct_percent: 25,
        choices: [1, 3, 0, 0, 1],
      },
    ],
  });
  const calls = serve((url) => {
    if (url.includes("/analysis.xlsx"))
      return new Response(new Blob(["xlsx"]), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      });
    if (url.includes("/analysis"))
      return analysis(url.includes("class_group_id=g1") ? "g1" : null);
    if (url.includes("/class-groups"))
      return [
        {
          id: "g1",
          subject_id: "s1",
          name: "Nhóm sáng",
          member_count: 2,
          study_set_count: 1,
          members: [],
          created_at: "2026-12-17T08:00:00Z",
        },
      ];
    if (url.endsWith("/study-sets/set1")) return { ...baseSet, items: [] };
    return undefined;
  });
  const createObjectURL = vi.fn(() => "blob:xlsx");
  Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
  render(
    <MemoryRouter initialEntries={["/lecturer/study-sets/set1/results"]}>
      <Routes>
        <Route
          path="/lecturer/study-sets/:studySetId/results"
          element={<StudySetResultsPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
  const rows = await screen.findAllByText(/^Câu (dễ|khó)\?$/);
  expect(rows.map((row) => row.textContent)).toEqual(["Câu khó?", "Câu dễ?"]);
  expect(screen.getByText("1:35")).toBeInTheDocument();
  expect(
    screen.getByText(/1 học viên hết giờ trước khi trả lời/),
  ).toBeInTheDocument();
  const weak = screen.getByRole("checkbox", { name: /Chỉ hiện câu/ });
  await userEvent.click(weak);
  expect(screen.queryByText("Câu dễ?")).toBeNull();
  expect(screen.getByText("Câu khó?")).toBeVisible();
  await userEvent.click(weak);
  await userEvent.click(screen.getByRole("button", { name: "Theo thứ tự" }));
  expect(
    screen.getAllByText(/^Câu (dễ|khó)\?$/).map((row) => row.textContent),
  ).toEqual(["Câu dễ?", "Câu khó?"]);
  await chooseOption(
    userEvent,
    await screen.findByRole("combobox", { name: "Nhóm lớp" }),
    "g1",
  );
  await waitFor(() =>
    expect(
      calls.some((call) => call.url.includes("analysis?class_group_id=g1")),
    ).toBe(true),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Xuất Excel \(\.xlsx\)/ }),
  );
  await waitFor(() =>
    expect(
      calls.some((call) =>
        call.url.includes("analysis.xlsx?class_group_id=g1"),
      ),
    ).toBe(true),
  );
  await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
});

it("lecturer creates a group and saves its members", async () => {
  const group = {
    id: "g1",
    subject_id: "s1",
    name: "Nhóm sáng",
    member_count: 0,
    study_set_count: 0,
    members: [],
    created_at: "2026-12-17T08:00:00Z",
  };
  let groups: (typeof group)[] = [];
  const calls = serve((url, init) => {
    if (url.includes("/class-group-candidates"))
      return [{ id: "st1", full_name: "Trần An", email: "an@example.edu" }];
    if (url.includes("/members") && init?.method === "PUT")
      return { ...group, member_count: 1 };
    if (url.includes("/class-groups") && init?.method === "POST") {
      groups = [group];
      return group;
    }
    if (url.includes("/class-groups")) return groups;
    return undefined;
  });
  const onChanged = vi.fn();
  render(
    <ClassGroupsPanel subjectId="s1" subjectCode="NET" onChanged={onChanged} />,
  );
  await userEvent.type(
    await screen.findByLabelText("Tên nhóm lớp mới"),
    "Nhóm sáng",
  );
  await userEvent.click(screen.getByRole("button", { name: /Tạo nhóm/ }));
  expect(calls.find((call) => call.method === "POST")?.body).toEqual({
    name: "Nhóm sáng",
  });

  // A new group opens its member list straight away.
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(
    await within(dialog).findByRole("button", {
      name: "Thêm Trần An vào nhóm",
    }),
  );
  expect(within(dialog).getByText("Trong nhóm (1)")).toBeInTheDocument();
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Lưu danh sách" }),
  );
  await waitFor(() =>
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      user_ids: ["st1"],
    }),
  );
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
  expect(await screen.findByText("Nhóm sáng")).toBeInTheDocument();
});

it("export menu downloads Word and opens the printable page", async () => {
  const calls = serve(
    () =>
      new Response(new Blob(["docx"]), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
      }),
  );
  const createObjectURL = vi.fn(() => "blob:docx");
  Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
  const open = vi.fn();
  vi.stubGlobal("open", open);
  render(<StudySetExportMenu set={{ ...baseSet, can_manage: true }} />);
  await userEvent.click(
    screen.getByRole("button", { name: "Xuất Kiểm tra chương 3" }),
  );
  await userEvent.click(
    await screen.findByRole("button", { name: /Word · có đáp án/ }),
  );
  await waitFor(() =>
    expect(
      calls.some((call) =>
        call.url.includes("/study-sets/set1/export?answers=true"),
      ),
    ).toBe(true),
  );
  await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
  await userEvent.click(
    screen.getByRole("button", { name: "Xuất Kiểm tra chương 3" }),
  );
  await userEvent.click(
    await screen.findByRole("button", { name: /In \/ PDF · đề/ }),
  );
  expect(open).toHaveBeenCalledWith(
    "/lecturer/study-sets/set1/print",
    "_blank",
    "noopener",
  );
});

it("flashcards turn over in place and move with the arrow keys", async () => {
  const practice = { ...baseSet, time_limit_minutes: null, due_at: null };
  serve((url) => {
    if (url.includes("/study-attempts/progress")) return emptyProgress;
    if (url.endsWith("/study-sets/set1"))
      return {
        ...practice,
        items: [item("q1", "Câu một?"), item("q2", "Câu hai?")],
      };
    if (url.includes("/study-sets")) return [practice];
    return undefined;
  });
  const { container } = render(
    <MemoryRouter>
      <StudyPage />
    </MemoryRouter>,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Luyện tập" }),
  );
  await userEvent.click(await screen.findByRole("button", { name: "Thẻ nhớ" }));

  expect(screen.getByText("Thẻ 1/2")).toBeInTheDocument();
  const front = () => container.querySelector(".flash-card .flash-front")!;
  const back = () => container.querySelector(".flash-card .flash-back")!;
  expect(front()).toHaveTextContent("Câu một?");
  // Only the face in view is read out.
  expect(front()).not.toHaveAttribute("aria-hidden");
  expect(back()).toHaveAttribute("aria-hidden", "true");

  const card = screen.getByRole("button", { name: "Lật thẻ để xem đáp án" });
  await userEvent.click(card);
  expect(card).toHaveAttribute("data-flipped", "true");
  expect(card).toHaveAccessibleName("Xem câu hỏi");
  expect(back()).not.toHaveAttribute("aria-hidden");
  expect(back()).toHaveTextContent("Tĩnh");

  // The next card opens on its question, without turning the old one back.
  await userEvent.keyboard("{ArrowRight}");
  expect(screen.getByText("Thẻ 2/2")).toBeInTheDocument();
  expect(front()).toHaveTextContent("Câu hai?");
  expect(card).not.toHaveAttribute("data-flipped");
  expect(card).toHaveAttribute("data-instant", "true");
  expect(screen.getByRole("button", { name: /^Sau/ })).toBeDisabled();

  await userEvent.keyboard("{ArrowLeft}");
  expect(screen.getByText("Thẻ 1/2")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Thẻ số 2" }));
  expect(screen.getByText("Thẻ 2/2")).toBeInTheDocument();
});

it("shows live streak, question map states, stamps, and drills missed questions from completion banner", async () => {
  const practice = {
    ...baseSet,
    item_count: 3,
    time_limit_minutes: null,
    due_at: null,
  };
  serve((url) => {
    if (url.includes("/study-attempts/progress")) return emptyProgress;
    if (url.endsWith("/study-sets/set1"))
      return {
        ...practice,
        items: [
          item("q1", "Câu một?"),
          item("q2", "Câu hai?"),
          item("q3", "Câu ba?"),
        ],
      };
    if (url.includes("/study-sets")) return [practice];
    if (url.includes("/study-attempts")) return { id: "a2" };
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
  const map = screen.getByRole("navigation", { name: "Bản đồ câu hỏi" });
  expect(
    within(map).getByRole("button", { name: "Đến câu 1" }),
  ).toHaveAttribute("data-state", "current");

  const questions = screen.getAllByRole("listitem");
  await userEvent.click(
    within(questions[0]).getByRole("button", { name: /Tĩnh/ }),
  );
  expect(within(questions[0]).getByText("Chính xác")).toBeVisible();
  expect(questions[0].querySelector(".player-ink-svg.is-check")).not.toBeNull();
  expect(questions[0].querySelector(".player-spark-burst")).not.toBeNull();

  // Advance to the next card on the 3D stage, then answer it right for a 2x streak
  await userEvent.click(
    within(questions[0]).getByRole("button", { name: "Câu tiếp theo" }),
  );
  await userEvent.click(
    within(questions[1]).getByRole("button", { name: /Tĩnh/ }),
  );
  expect(screen.getByText("Chuỗi 2 đúng")).toBeVisible();

  // Toggle to full list view and answer question 3 wrong, then drill the missed item
  await userEvent.click(
    screen.getByRole("button", { name: "Xem cả danh sách" }),
  );
  await userEvent.click(
    within(questions[2]).getByRole("button", { name: /Động/ }),
  );
  expect(within(questions[2]).getByText("Cần ôn lại")).toBeVisible();
  expect(
    within(map).getByRole("button", { name: "Đến câu 3" }),
  ).toHaveAttribute("data-state", "wrong");

  await userEvent.click(screen.getByText("Vị trí cần đọc lại"));
  expect(screen.getByText(/Mang.pdf · Trang 3/)).toBeVisible();
  await userEvent.click(
    await screen.findByRole("button", { name: "Ôn riêng 1 câu sai" }),
  );
  expect(
    screen.getByRole("heading", { name: "Ôn lại câu đã sai" }),
  ).toBeVisible();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByText(/Câu ba\?/)).toBeVisible();
});
