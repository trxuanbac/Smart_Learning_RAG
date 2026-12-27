import { expect, it } from "vitest";
import { translateViToEn } from "./enDictionary";

it("translates timed sets, review schedule and class group strings", () => {
  expect(translateViToEn("Nộp bài (còn 3 câu chưa làm)")).toBe(
    "Hand in (3 unanswered)",
  );
  expect(translateViToEn("Còn 4:05")).toBe("4:05 left");
  expect(translateViToEn("45 phút")).toBe("45 min");
  expect(translateViToEn("Hạn 20/12 23:59")).toBe("Due 20/12 23:59");
  expect(translateViToEn("Hạn hoàn thành")).toBe("Due date");
  expect(translateViToEn("2 câu đến hạn ôn lại hôm nay.")).toBe(
    "2 questions are due for review today.",
  );
  expect(translateViToEn("Trong nhóm (12)")).toBe("In the group (12)");
  expect(translateViToEn("Thêm Trần An vào nhóm")).toBe(
    "Add Trần An to the group",
  );
  expect(translateViToEn("· Mức độ: Vận dụng")).toBe("· Level: Apply");
  expect(translateViToEn("Kết quả: 1/1 câu đúng")).not.toMatch(/Results for/);
  expect(translateViToEn("1 môn học")).toBe("1 subject");
  expect(translateViToEn("2 môn học")).toBe("2 subjects");
  expect(translateViToEn("Bấm để mở sách")).toBe("Click to open book");
  expect(translateViToEn("Bấm để gấp sách")).toBe("Click to close book");
  expect(translateViToEn("Mục lục học phần")).toBe("Subject contents");
});
