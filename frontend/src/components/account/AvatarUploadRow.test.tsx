import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { AvatarUploadRow } from "./AvatarUploadRow";
import { authApi } from "../../api/authApi";
import { squareAvatar } from "../../utils/avatarImage";

const refreshUser = vi.fn();
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ refreshUser }),
}));
vi.mock("../../api/authApi", () => ({
  authApi: {
    uploadAvatar: vi.fn(),
    removeAvatar: vi.fn(),
    avatar: vi.fn(),
  },
}));
vi.mock("../../utils/avatarImage", async (original) => ({
  ...(await original<typeof import("../../utils/avatarImage")>()),
  squareAvatar: vi.fn(),
}));

const user = {
  id: "u1",
  full_name: "Nguyễn An",
  email: "an@example.com",
  role: "STUDENT" as const,
  is_active: true,
  created_at: "",
  updated_at: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  refreshUser.mockResolvedValue(user);
  vi.mocked(authApi.avatar).mockResolvedValue(new Blob(["x"]));
});

test("a picked photo is squared, uploaded and the profile refreshed", async () => {
  const squared = new Blob(["small"], { type: "image/webp" });
  vi.mocked(squareAvatar).mockResolvedValue(squared);
  vi.mocked(authApi.uploadAvatar).mockResolvedValue(user);
  render(<AvatarUploadRow user={user} />);
  expect(screen.queryByRole("button", { name: /Gỡ ảnh/ })).toBeNull();
  const file = new File(["big"], "me.jpg", { type: "image/jpeg" });
  await userEvent.upload(screen.getByLabelText("Chọn tệp ảnh đại diện"), file);
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Đã cập nhật ảnh đại diện.",
  );
  expect(squareAvatar).toHaveBeenCalledWith(file);
  expect(authApi.uploadAvatar).toHaveBeenCalledWith(squared);
  expect(refreshUser).toHaveBeenCalled();
});

test("an unreadable image explains the problem without uploading", async () => {
  const { AvatarImageError } = await import("../../utils/avatarImage");
  vi.mocked(squareAvatar).mockRejectedValue(
    new AvatarImageError("Hãy chọn một tệp ảnh (JPG, PNG hoặc WebP)."),
  );
  render(<AvatarUploadRow user={user} />);
  await userEvent.upload(
    screen.getByLabelText("Chọn tệp ảnh đại diện"),
    new File(["x"], "a.png", { type: "image/png" }),
  );
  expect(await screen.findByText(/Hãy chọn một tệp ảnh/)).toBeVisible();
  expect(authApi.uploadAvatar).not.toHaveBeenCalled();
});

test("an existing photo can be removed", async () => {
  vi.mocked(authApi.removeAvatar).mockResolvedValue(user);
  render(
    <AvatarUploadRow
      user={{ ...user, avatar_updated_at: "2026-12-19T00:00:00Z" }}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: /Gỡ ảnh/ }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Đã gỡ ảnh đại diện.",
  );
  expect(authApi.removeAvatar).toHaveBeenCalled();
  expect(refreshUser).toHaveBeenCalled();
});
