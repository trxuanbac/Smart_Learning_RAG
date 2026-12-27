import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { StudySetEditorPage } from "./StudySetEditorPage";

afterEach(() => vi.unstubAllGlobals());

type Call = { url: string; method: string; body?: Record<string, unknown> };
function serve(handler: (url: string, method: string) => Response | undefined) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({
        url,
        method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return handler(url, method) ?? Response.json([]);
    }),
  );
  return calls;
}

const subject = {
  subject_id: "s1",
  subject_code: "NET",
  subject_name: "Mạng máy tính",
  is_assigned: true,
  restricted: false,
  student_count: 0,
  document_count: 1,
  ready_count: 1,
  processing_count: 0,
  failed_count: 0,
  question_count_7d: 0,
  study_set_count: 0,
  pinned_count: 0,
};
const doc = {
  id: "d1",
  file_name: "Mang.pdf",
  subject_id: "s1",
  visibility: "SUBJECT",
  processing_status: "READY",
};
const generated = (n: number) => ({
  id: `quiz-${n}`,
  question: `Câu sinh ${n}?`,
  options: ["Tĩnh", "Động", "Cả hai", "Không"],
  correct_index: 1,
  explanation: "Theo giáo trình.",
  source: {
    id: `src-${n}`,
    document_id: "d1",
    document_name: "Mang.pdf",
    chunk_id: `c${n}`,
    page_number: n + 1,
    text: "Đoạn nguồn.",
  },
});

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/lecturer/study-sets/new"
          element={<StudySetEditorPage />}
        />
        <Route
          path="/lecturer/study-sets/:studySetId"
          element={<StudySetEditorPage />}
        />
        <Route path="/lecturer/classes" element={<p>Trang lớp</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

it("generates from one document's pages, edits by hand and saves a draft", async () => {
  const user = userEvent.setup();
  const calls = serve((url, method) => {
    if (url.includes("/subjects/teaching")) return Response.json([subject]);
    if (url.includes("/documents"))
      return Response.json([doc], { headers: { "X-Total-Count": "1" } });
    if (url.endsWith("/study-sets/draft"))
      return Response.json({
        subject_id: "s1",
        answer_language: "vi",
        topic: null,
        items: [generated(1), generated(2), generated(3)],
      });
    if (url.endsWith("/study-sets") && method === "POST")
      return Response.json(
        { id: "set1", subject_id: "s1", title: "Ôn tập", published: false },
        { status: 201 },
      );
  });
  renderAt("/lecturer/study-sets/new?subject_id=s1");

  await user.click(await screen.findByRole("checkbox", { name: "Mang.pdf" }));
  await user.type(screen.getByLabelText("Từ trang"), "2");
  await user.type(screen.getByLabelText("Đến trang"), "4");
  await user.click(screen.getByRole("combobox", { name: "Số câu cần sinh" }));
  await user.click(screen.getByRole("option", { name: "20" }));
  await user.click(screen.getByRole("button", { name: "Sinh câu hỏi" }));
  expect(await screen.findByText("Câu sinh 1?")).toBeInTheDocument();
  const draft = calls.find((call) => call.url.endsWith("/study-sets/draft"));
  expect(draft?.body).toMatchObject({
    subject_id: "s1",
    document_ids: ["d1"],
    page_from: 2,
    page_to: 4,
    question_count: 20,
    avoid_questions: [],
    used_chunk_ids: [],
  });

  // A second round tells the server which questions the set already has.
  await user.click(screen.getByRole("button", { name: "Sinh câu hỏi" }));
  await waitFor(() =>
    expect(
      calls.filter((call) => call.url.endsWith("/study-sets/draft")),
    ).toHaveLength(2),
  );
  const again = calls.filter((call) =>
    call.url.endsWith("/study-sets/draft"),
  )[1];
  expect(again.body).toMatchObject({
    avoid_questions: ["Câu sinh 1?", "Câu sinh 2?", "Câu sinh 3?"],
  });

  // Saving without a title or with an unfinished hand-written item is refused.
  await user.click(screen.getByRole("button", { name: "Tự viết câu hỏi" }));
  await user.click(screen.getByRole("button", { name: "Lưu bản nháp" }));
  const bar = screen.getByRole("region", { name: "Lưu bộ ôn tập" });
  expect(within(bar).getByRole("alert")).toHaveTextContent("Đặt tên");
  await user.type(screen.getByLabelText("Tên bộ ôn tập"), "Ôn tập");
  await user.click(screen.getByRole("button", { name: "Lưu bản nháp" }));
  expect(
    await screen.findByText("Câu 4: Chưa có nội dung câu hỏi."),
  ).toBeInTheDocument();

  const manual = screen
    .getAllByRole("listitem")
    .filter((entry) => entry.classList.contains("composer-item"))
    .at(-1)!;
  await user.type(
    within(manual).getByLabelText("Nội dung câu hỏi"),
    "Ai cấu hình?",
  );
  for (const [index, text] of [
    "Quản trị",
    "OSPF",
    "Máy khách",
    "DNS",
  ].entries())
    await user.type(
      within(manual).getByLabelText(`Phương án ${"ABCD"[index]}`),
      text,
    );
  await user.click(within(manual).getByLabelText("Phương án C là đáp án đúng"));

  // The first generated question moves below the second.
  await user.click(screen.getByRole("button", { name: "Đưa câu 1 xuống" }));
  await user.click(screen.getByRole("button", { name: "Lưu bản nháp" }));
  expect(await screen.findByText("Trang lớp")).toBeInTheDocument();

  const saved = calls.find(
    (call) => call.url.endsWith("/study-sets") && call.method === "POST",
  )!.body as {
    published: boolean;
    items: { question: string; correct_index: number; source: unknown }[];
  };
  expect(saved.published).toBe(false);
  expect(saved.items.map((entry) => entry.question)).toEqual([
    "Câu sinh 2?",
    "Câu sinh 1?",
    "Câu sinh 3?",
    "Ai cấu hình?",
  ]);
  expect(saved.items[3]).toMatchObject({
    correct_index: 2,
    source: { document_id: "d1", page_number: 1, chunk_id: null },
  });
});

it("edits an existing set and can publish it", async () => {
  const user = userEvent.setup();
  const calls = serve((url, method) => {
    if (url.includes("/subjects/teaching")) return Response.json([subject]);
    if (url.includes("/documents"))
      return Response.json([doc], { headers: { "X-Total-Count": "1" } });
    if (url.endsWith("/study-sets/set1") && method === "GET")
      return Response.json({
        id: "set1",
        subject_id: "s1",
        subject_code: "NET",
        subject_name: "Mạng máy tính",
        title: "Bộ cũ",
        description: null,
        published: false,
        items: [generated(1)],
      });
    if (url.endsWith("/study-sets/set1") && method === "PATCH")
      return Response.json({ id: "set1", subject_id: "s1", published: true });
  });
  renderAt("/lecturer/study-sets/set1");

  expect(await screen.findByDisplayValue("Bộ cũ")).toBeInTheDocument();
  expect(screen.getByLabelText("Môn")).toBeDisabled();
  await user.click(screen.getByRole("button", { name: /Sửa/ }));
  const question = screen.getByLabelText("Nội dung câu hỏi");
  await user.clear(question);
  await user.type(question, "Câu đã sửa?");
  // Changing the page drops the excerpt that belonged to the old page.
  const page = screen.getByLabelText("Trang / đoạn");
  await user.clear(page);
  await user.type(page, "5");
  await user.click(screen.getByRole("button", { name: "Lưu và phát hành" }));
  await waitFor(() =>
    expect(calls.some((call) => call.method === "PATCH")).toBe(true),
  );
  const patch = calls.find((call) => call.method === "PATCH")!.body as {
    published: boolean;
    items: { question: string; source: Record<string, unknown> }[];
  };
  expect(patch.published).toBe(true);
  expect(patch.items[0].question).toBe("Câu đã sửa?");
  expect(patch.items[0].source).toMatchObject({
    page_number: 5,
    chunk_id: null,
    text: null,
  });
});

it("assigns a set to a group with a time limit, due date and levels", async () => {
  const user = userEvent.setup();
  const calls = serve((url, method) => {
    if (url.includes("/subjects/teaching")) return Response.json([subject]);
    if (url.includes("/documents"))
      return Response.json([doc], { headers: { "X-Total-Count": "1" } });
    if (url.includes("/class-groups"))
      return Response.json([
        {
          id: "g1",
          subject_id: "s1",
          name: "Nhóm sáng",
          member_count: 12,
          study_set_count: 0,
          members: [],
          created_at: "2026-12-17T08:00:00Z",
        },
      ]);
    if (url.endsWith("/study-sets/set1") && method === "GET")
      return Response.json({
        id: "set1",
        subject_id: "s1",
        subject_code: "NET",
        subject_name: "Mạng máy tính",
        title: "Bộ cũ",
        description: null,
        published: false,
        class_group_id: null,
        time_limit_minutes: null,
        due_at: null,
        items: [{ ...generated(1), level: "remember" }],
      });
    if (url.endsWith("/study-sets/set1") && method === "PATCH")
      return Response.json({ id: "set1", subject_id: "s1", published: false });
  });
  renderAt("/lecturer/study-sets/set1");

  expect(await screen.findByDisplayValue("Bộ cũ")).toBeInTheDocument();
  expect(
    screen.getAllByText("Ghi nhớ").find((node) => node.tagName === "SPAN"),
  ).toHaveAttribute("data-level", "remember");
  await user.click(await screen.findByRole("combobox", { name: "Giao cho" }));
  await user.click(
    await screen.findByRole("option", { name: "Nhóm sáng · 12 học viên" }),
  );
  const minutes = screen.getByLabelText("Thời gian làm bài (phút)");
  await user.type(minutes, "500");
  await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
  expect(
    await screen.findByText("Thời gian làm bài từ 1 đến 180 phút."),
  ).toBeInTheDocument();
  await user.clear(minutes);
  await user.type(minutes, "45");
  await user.type(screen.getByLabelText("Hạn hoàn thành"), "2027-01-10T23:30");
  await user.click(screen.getByRole("button", { name: /Sửa/ }));
  await user.click(screen.getByRole("combobox", { name: "Mức độ" }));
  await user.click(screen.getByRole("option", { name: "Vận dụng" }));
  await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
  await waitFor(() =>
    expect(calls.some((call) => call.method === "PATCH")).toBe(true),
  );
  const patch = calls.find((call) => call.method === "PATCH")!.body as {
    class_group_id: string;
    time_limit_minutes: number;
    due_at: string;
    items: { level: string }[];
  };
  expect(patch.class_group_id).toBe("g1");
  expect(patch.time_limit_minutes).toBe(45);
  expect(new Date(patch.due_at).getTime()).toBe(
    new Date(2027, 0, 10, 23, 30).getTime(),
  );
  expect(patch.items[0].level).toBe("apply");
});

it("duplicates a question and previews the study set in 3D learner mode without recording attempts", async () => {
  const user = userEvent.setup();
  const calls = serve((url, method) => {
    if (url.includes("/subjects/teaching")) return Response.json([subject]);
    if (url.includes("/documents"))
      return Response.json([doc], { headers: { "X-Total-Count": "1" } });
    if (url.endsWith("/study-sets/set1") && method === "GET")
      return Response.json({
        id: "set1",
        subject_id: "s1",
        subject_code: "NET",
        subject_name: "Mạng máy tính",
        title: "Đề thử nghiệm",
        description: null,
        published: false,
        items: [generated(1)],
      });
  });
  renderAt("/lecturer/study-sets/set1");

  expect(await screen.findByDisplayValue("Đề thử nghiệm")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Nhân bản câu 1" }));
  expect(
    screen
      .getAllByRole("listitem")
      .filter((entry) => entry.classList.contains("composer-item")),
  ).toHaveLength(2);

  await user.click(
    screen.getByRole("button", { name: "Xem thử như học viên" }),
  );
  expect(
    await screen.findByText("Chế độ xem thử như học viên"),
  ).toBeInTheDocument();
  await user.click(screen.getAllByRole("button", { name: /Động/ })[0]);
  expect(calls.some((call) => call.url.includes("/study-attempts"))).toBe(
    false,
  );

  await user.click(
    screen.getAllByRole("button", { name: "Quay lại soạn đề" })[0],
  );
  expect(await screen.findByDisplayValue("Đề thử nghiệm")).toBeInTheDocument();
});

it("keeps submissions on the original when changing its questions", async () => {
  const user = userEvent.setup();
  const calls = serve((url, method) => {
    if (url.endsWith("/subjects/teaching")) return Response.json([subject]);
    if (url.includes("/documents"))
      return Response.json([doc], { headers: { "X-Total-Count": "1" } });
    if (url.endsWith("/study-sets/set1"))
      return Response.json({
        id: "set1",
        subject_id: "s1",
        title: "Bộ đã giao",
        published: true,
        taker_count: 4,
        items: [generated(1)],
      });
    if (method === "POST")
      return Response.json({ id: "set2", subject_id: "s1", published: false });
  });
  renderAt("/lecturer/study-sets/set1");
  await screen.findByDisplayValue("Bộ đã giao");
  await user.click(screen.getByRole("button", { name: /Sửa/ }));
  await user.type(screen.getByLabelText("Nội dung câu hỏi"), " Bổ sung");
  await user.click(screen.getByRole("button", { name: "Lưu thành bản mới" }));
  await waitFor(() =>
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({
      published: false,
      title: "Bản mới · Bộ đã giao",
    }),
  );
  expect(calls.some((c) => c.method === "PATCH")).toBe(false);
});
