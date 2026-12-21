import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { MajorForm, SubjectForm } from "./CatalogForms";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import { chooseOption } from "../test/choose";
vi.mock("../api/majorApi", () => ({
  majorApi: { create: vi.fn(), update: vi.fn() },
}));
vi.mock("../api/subjectApi", () => ({
  subjectApi: { create: vi.fn(), update: vi.fn() },
}));
const major = {
  id: "major1",
  code: "IT",
  name: "CNTT",
  description: null,
  created_at: "",
  updated_at: "",
};
test("major form sends contracted fields and reports successful persistence", async () => {
  vi.mocked(majorApi.create).mockResolvedValue(major);
  const saved = vi.fn();
  render(<MajorForm onSaved={saved} onCancel={() => {}} />);
  await userEvent.type(screen.getByLabelText("Mã ngành"), "IT");
  await userEvent.type(screen.getByLabelText("Tên ngành"), "CNTT");
  await userEvent.click(screen.getByRole("button", { name: "Lưu ngành học" }));
  expect(majorApi.create).toHaveBeenCalledWith({
    code: "IT",
    name: "CNTT",
    description: null,
  });
  expect(saved).toHaveBeenCalledOnce();
});
test("subject form displays backend validation failures without pretending success", async () => {
  vi.mocked(subjectApi.create).mockRejectedValue(
    new Error("Subject code already exists in this major"),
  );
  const saved = vi.fn();
  render(<SubjectForm majors={[major]} onSaved={saved} onCancel={() => {}} />);
  await chooseOption(userEvent, screen.getByLabelText("Ngành học"), "major1");
  await userEvent.type(screen.getByLabelText("Mã môn học"), "AI");
  await userEvent.type(
    screen.getByLabelText("Tên môn học"),
    "Trí tuệ nhân tạo",
  );
  await userEvent.click(screen.getByRole("button", { name: "Lưu môn học" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Subject code already exists",
  );
  expect(saved).not.toHaveBeenCalled();
});
