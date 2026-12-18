import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { LecturerHome } from "./LecturerHome";
import {
  attentionTasks,
  mergeInsights,
  weekAhead,
} from "../../utils/lecturerTasks";
import type {
  StudySet,
  SubjectInsights,
  TeachingSubject,
} from "../../api/learningApi";

afterEach(() => vi.unstubAllGlobals());

const NOW = new Date("2026-12-18T08:00:00Z").getTime();
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW + days * DAY).toISOString();

const subject = (code: string, extra: Partial<TeachingSubject> = {}) =>
  ({
    subject_id: code,
    subject_code: code,
    subject_name: `Môn ${code}`,
    is_assigned: true,
    restricted: true,
    student_count: 30,
    document_count: 2,
    ready_count: 2,
    processing_count: 0,
    failed_count: 0,
    question_count_7d: 5,
    study_set_count: 1,
    pinned_count: 0,
    ...extra,
  }) satisfies TeachingSubject;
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
    can_manage: true,
    class_group_id: null,
    class_group_name: null,
    time_limit_minutes: null,
    due_at: null,
    taker_count: 4,
    created_at: at(-5),
    updated_at: at(-1),
    ...extra,
  }) satisfies StudySet;

it("ranks failed documents, deadlines, drafts and gaps for the lecturer", () => {
  const tasks = attentionTasks(
    "/lecturer",
    [
      subject("NET", { failed_count: 2 }),
      subject("CSDL", { study_set_count: 0 }),
      subject("ATTT", { ready_count: 0, document_count: 0 }),
    ],
    [
      set("soon", { due_at: at(1) }),
      set("later", { due_at: at(10) }),
      set("closed", { due_at: at(-2) }),
      set("old", { due_at: at(-30) }),
      set("draft", { published: false }),
      set("other", { can_manage: false, published: false }),
    ],
    NOW,
  );
  expect(tasks.map((task) => task.key)).toEqual([
    "failed-NET",
    "soon-soon",
    "draft-draft",
    "closed-closed",
    "noset-CSDL",
    "empty-ATTT",
  ]);
  expect(tasks[0].to).toBe("/lecturer/documents?subject_id=NET&status=FAILED");
  expect(tasks[1].to).toBe("/lecturer/study-sets/soon/results");
  expect(tasks[4].to).toBe("/lecturer/study-sets/new?subject_id=CSDL");
});

const insights = (
  code: string,
  extra: Partial<SubjectInsights> = {},
): SubjectInsights => ({
  subject_id: code,
  subject_code: code,
  subject_name: code,
  days: 14,
  question_count: 6,
  learner_count: 4,
  answer_count: 6,
  sourced_answer_count: 3,
  helpful_count: 2,
  unhelpful_count: 2,
  daily_questions: [
    { day: "2026-12-17", count: 2 },
    { day: "2026-12-18", count: 4 },
  ],
  top_pages: [],
  keywords: [],
  recent_questions: [],
  unhelpful_questions: [],
  privacy_floor: 3,
  ...extra,
});

it("sums class activity over subjects and lists the week's deadlines", () => {
  const merged = mergeInsights([
    insights("NET", {
      keywords: [{ term: "định tuyến", count: 5 }],
      top_pages: [
        {
          document_id: "d1",
          document_name: "Mang.pdf",
          page_number: 4,
          count: 3,
        },
      ],
    }),
    insights("MCM", {
      keywords: [
        { term: "định tuyến", count: 2 },
        { term: "DHCP", count: 6 },
      ],
      top_pages: [
        {
          document_id: "d2",
          document_name: "May.pdf",
          page_number: 2,
          count: 9,
        },
      ],
    }),
  ]);
  expect(merged.questions).toBe(12);
  expect(merged.daily).toEqual([
    { day: "2026-12-17", count: 4 },
    { day: "2026-12-18", count: 8 },
  ]);
  expect(merged.keywords).toEqual([
    { term: "định tuyến", count: 7 },
    { term: "DHCP", count: 6 },
  ]);
  expect(merged.pages.map((page) => page.subject_code)).toEqual(["MCM", "NET"]);

  const week = weekAhead(
    [
      set("today", { due_at: at(0.1) }),
      set("third", { due_at: at(2) }),
      set("late", { due_at: at(8) }),
      set("draft", { due_at: at(1), published: false }),
    ],
    NOW,
  );
  expect(week).toHaveLength(7);
  expect(week.flatMap((day) => day.sets.map((item) => item.id))).toEqual([
    "today",
    "third",
  ]);
});

it("shows numbers, the to-do list and the sets in play", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/subjects/teaching"))
        return Response.json([
          subject("NET", { failed_count: 1, question_count_7d: 12 }),
          subject("MCM", { is_assigned: false, question_count_7d: 3 }),
        ]);
      if (url.includes("/insights"))
        return Response.json(
          insights(url.includes("/NET/") ? "NET" : "MCM", {
            keywords: [{ term: "định tuyến", count: 3 }],
          }),
        );
      if (url.includes("/study-sets"))
        return Response.json([
          set("a", { title: "Kiểm tra tuần 6", taker_count: 21 }),
          set("b", { title: "Bài nháp", published: false, taker_count: null }),
          set("c", { title: "Bộ của người khác", can_manage: false }),
        ]);
      return Response.json([], { headers: { "X-Total-Count": "0" } });
    }),
  );
  render(
    <MemoryRouter>
      <LecturerHome base="/lecturer" name="Cô Lan" />
    </MemoryRouter>,
  );
  expect(
    await screen.findByText("1 tài liệu NET xử lý lỗi"),
  ).toBeInTheDocument();
  expect(screen.getByText("“Bài nháp” còn là bản nháp")).toBeInTheDocument();
  const stats = screen.getByLabelText("Số liệu giảng dạy");
  expect(within(stats).getByText("15")).toBeInTheDocument(); // questions, 7 days
  expect(within(stats).getByText("21")).toBeInTheDocument(); // students who took sets
  expect(within(stats).getByText("1 được phân công")).toBeInTheDocument();
  expect(
    within(stats).getByText("1 bản nháp chờ phát hành"),
  ).toBeInTheDocument();
  const sets = screen
    .getByRole("heading", { name: "Bộ ôn tập" })
    .closest("section")!;
  expect(within(sets).getByText("21 đã làm")).toBeInTheDocument();
  expect(within(sets).getByText("Chưa giao")).toBeInTheDocument();
  expect(within(sets).queryByText("Bộ của người khác")).toBeNull();
  expect(
    within(sets).getByRole("link", { name: "Kết quả Kiểm tra tuần 6" }),
  ).toHaveAttribute("href", "/lecturer/study-sets/a/results");
  const activity = screen
    .getByRole("heading", { name: "Hoạt động của học viên" })
    .closest("section")!;
  // 6 of 12 answers sourced, 4 of 8 ratings helpful.
  expect(await within(activity).findAllByText("50%")).toHaveLength(2);
  expect(
    within(activity).getByLabelText(/Câu hỏi mỗi ngày trong 2 ngày, tổng 12/),
  ).toBeInTheDocument();
  const topics = await screen.findByRole("heading", {
    name: "Học viên đang hỏi về",
  });
  expect(
    within(topics.closest("section")!).getByText("định tuyến"),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "7 ngày tới" }),
  ).toBeInTheDocument();
});
