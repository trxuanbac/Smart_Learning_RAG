import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { SubjectsPage } from "./SubjectsPage";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import type { SubjectMembership } from "../types/domain";

vi.mock("../api/majorApi", () => ({
  majorApi: { list: vi.fn() },
}));

vi.mock("../api/subjectApi", () => ({
  subjectApi: {
    list: vi.fn(),
    listMemberships: vi.fn(),
    enroll: vi.fn(),
    unenroll: vi.fn(),
    updatePolicy: vi.fn(),
  },
}));

vi.mock("../api/conversationApi", () => ({
  conversationApi: { create: vi.fn() },
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    currentUser: {
      id: "stu-1",
      full_name: "Trần Xuân Bắc",
      email: "bac@example.com",
      role: "STUDENT",
      is_active: true,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  }),
}));

describe("SubjectsPage with Subject Enrollment RBAC", () => {
  let enrolledState = false;

  beforeEach(() => {
    enrolledState = false;
    vi.mocked(majorApi.list).mockResolvedValue([
      {
        id: "maj-1",
        code: "HTTT",
        name: "Hệ thống thông tin",
        description: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(subjectApi.list).mockResolvedValue([
      {
        id: "sub-1",
        major_id: "maj-1",
        code: "IS301",
        name: "Phân tích thiết kế HTTT",
        description: "UML & RBAC",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(subjectApi.listMemberships).mockImplementation(async () => [
      {
        subject_id: "sub-1",
        restricted: true,
        allow_self_enroll: true,
        enrolled: enrolledState,
        is_assigned_lecturer: false,
        can_access_content: enrolledState,
        can_upload_subject_docs: false,
        lecturer_count: 1,
        student_count: enrolledState ? 1 : 0,
        lecturers: [
          {
            id: "lec-1",
            full_name: "TS. Nguyễn Văn A",
            email: "gva@dainam.edu.vn",
          },
        ],
        student_ids: [],
      } satisfies SubjectMembership,
    ]);
    vi.mocked(subjectApi.enroll).mockImplementation(async () => {
      enrolledState = true;
      return {
        subject_id: "sub-1",
        restricted: true,
        allow_self_enroll: true,
        enrolled: true,
        is_assigned_lecturer: false,
        can_access_content: true,
        can_upload_subject_docs: false,
        lecturer_count: 1,
        student_count: 1,
        lecturers: [
          {
            id: "lec-1",
            full_name: "TS. Nguyễn Văn A",
            email: "gva@dainam.edu.vn",
          },
        ],
        student_ids: [],
      };
    });
  });

  it("displays assigned lecturer, blocks Q&A until enrolled, and enables Q&A after 1-click enrollment", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/student/subjects"]}>
        <Routes>
          <Route path="/student/subjects" element={<SubjectsPage />} />
          <Route
            path="/student/documents"
            element={<div data-testid="subject-docs-dest">Trang tài liệu</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("Phân tích thiết kế HTTT"),
    ).toBeInTheDocument();
    expect(await screen.findByText("TS. Nguyễn Văn A")).toBeInTheDocument();
    expect(screen.getByText("Yêu cầu đăng ký lớp")).toBeInTheDocument();

    const askBtnBefore = screen.getByRole("button", { name: /Cần đăng ký/i });
    expect(askBtnBefore).toBeDisabled();

    const enrollBtn = screen.getByRole("button", {
      name: /Đăng ký học phần/i,
    });
    await user.click(enrollBtn);

    await waitFor(() => {
      expect(subjectApi.enroll).toHaveBeenCalledWith("sub-1");
    });

    expect(await screen.findByText("Đã đăng ký")).toBeInTheDocument();
    const askBtnAfter = screen.getByRole("button", { name: /Hỏi đáp/i });
    expect(askBtnAfter).not.toBeDisabled();

    // Clicking the notebook cover opens the subject's document list
    await user.click(
      screen.getByRole("link", {
        name: "Xem tài liệu môn Phân tích thiết kế HTTT",
      }),
    );
    expect(await screen.findByTestId("subject-docs-dest")).toBeInTheDocument();
  });
});
