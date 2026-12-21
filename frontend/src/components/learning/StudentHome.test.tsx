import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { StudentHome } from "./StudentHome";
import { pendingSets, studentTasks } from "../../utils/studentTasks";
import type { StudyProgress, StudySet } from "../../api/learningApi";

afterEach(() => vi.unstubAllGlobals());

const NOW = new Date("2026-12-18T08:00:00Z").getTime();
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW + days * DAY).toISOString();

const set = (id: string, extra: Partial<StudySet> = {}) =>
  ({
    id,
    subject_id: "NET",
    subject_name: "Mạng",
    subject_code: "NET",
    title: `Bộ ${id}`,
    description: null,
    published: true,
    item_count: 10,
    created_by: "l1",
    created_by_name: "Cô Lan",
    can_manage: false,
    class_group_id: null,
    class_group_name: null,
    time_limit_minutes: null,
    due_at: null,
    my_attempt_count: 0,
    my_best_percent: null,
    created_at: at(-5),
    updated_at: at(-1),
    ...extra,
  }) satisfies StudySet;

const item = (id: string) => ({
  id,
  question: `Câu ${id}?`,
  options: ["A", "B", "C", "D"],
  correct_index: 0,
  explanation: "",
  source: {
    document_id: "d1",
    document_name: "Giáo trình.pdf",
    page_number: 3,
  },
});

const progress = (extra: Partial<StudyProgress> = {}): StudyProgress => ({
  attempt_count: 3,
  average_percent: 70,
  best_percent: 90,
  recent: [],
  review_items: [],
  review_queue: [],
  upcoming_count: 0,
  next_review_at: null,
  mastered_count: 4,
  ...extra,
});

it("orders today's work: overdue, due soon, review, then new sets", () => {
  const sets = [
    set("new"),
    set("done", { my_attempt_count: 1, my_best_percent: 80 }),
    set("soon", { due_at: at(2) }),
    set("late", { due_at: at(-1) }),
    set("later", { due_at: at(10) }),
    set("draft", { published: false }),
  ];
  const review = progress({
    review_queue: [
      { item: item("i1"), study_set_id: "done", box: 0, due_at: at(0) },
    ],
  });
  const tasks = studentTasks("/student", sets, review, NOW);
  expect(tasks.map((task) => task.key)).toEqual([
    "set:late",
    "set:soon",
    "review",
    "set:later",
    "set:new",
  ]);
  expect(tasks[2]).toMatchObject({
    title: "Ôn lại 1 câu đã sai",
    to: "/student/study?review=1",
  });
  expect(tasks[0].detail[0]).toMatch(/^Quá hạn/);
  expect(pendingSets(sets).map((row) => row.id)).not.toContain("done");
});

it("shows tasks, own scores and recent results from the learner's data", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/study-attempts/progress"))
        return Response.json(
          progress({
            recent: [
              {
                id: "a1",
                study_set_id: "done",
                conversation_id: null,
                subject_id: "NET",
                mode: "quiz",
                title: "Bộ done",
                correct_count: 9,
                total_count: 10,
                review_count: 0,
                created_at: at(-1),
              },
            ],
            review_queue: [
              { item: item("i1"), study_set_id: "done", box: 0, due_at: at(0) },
            ],
          }),
        );
      if (url.includes("/study-sets"))
        return Response.json([
          set("todo", { due_at: new Date(Date.now() + DAY).toISOString() }),
          set("done", { my_attempt_count: 2, my_best_percent: 90 }),
        ]);
      return Response.json([], { headers: { "X-Total-Count": "0" } });
    }),
  );
  render(
    <MemoryRouter>
      <StudentHome base="/student" name="An" />
    </MemoryRouter>,
  );
  const today = (
    await screen.findByRole("heading", { name: "Hôm nay" })
  ).closest("section")!;
  expect(
    await within(today).findByRole("link", { name: /Ôn ngay/ }),
  ).toHaveAttribute("href", "/student/study?review=1");
  expect(within(today).getByText("Bộ todo")).toBeInTheDocument();
  expect(within(today).queryByText("Bộ done")).toBeNull();

  const sets = screen
    .getByRole("heading", { name: "Bộ ôn tập được giao" })
    .closest("section")!;
  expect(within(sets).getByText("Cao nhất 90%")).toBeInTheDocument();
  expect(
    within(sets).getByRole("link", { name: "Làm lại Bộ done" }),
  ).toHaveAttribute("href", "/student/study?set=done");

  const results = screen.getByRole("list", { name: "Kết quả gần đây" });
  expect(within(results).getByText("90%")).toBeInTheDocument();
  expect(screen.getByText("câu đã nhớ chắc")).toBeInTheDocument();
  // The heading counts today's work, with the count under the highlighter.
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "hôm nay có 2 việc cần làm.",
  );
});
