import { expect, it } from "vitest";
import { chatErrorDetail } from "./chatErrors";

it("shows the safe bounded-summary guidance without exposing arbitrary provider text", () => {
  const guidance =
    "Bản tóm tắt vượt giới hạn ký tự cho phép. Hãy chọn ít trang hoặc tài liệu hơn.";
  expect(chatErrorDetail(guidance)).toBe(guidance);
  expect(
    chatErrorDetail("provider returned private prompt or token"),
  ).toBeUndefined();
});
