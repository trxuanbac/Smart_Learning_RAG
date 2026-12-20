import { describe, expect, test } from "vitest";
import { HELP_SECTIONS, fold, sectionsFor } from "./helpContent";

describe("help content", () => {
  test("search folding ignores Vietnamese accents and case", () => {
    expect(fold("Tài liệu Đã Sẵn sàng")).toBe("tai lieu da san sang");
  });

  test("each role only sees its own pages and steps", () => {
    const admin = sectionsFor("ADMIN").map((section) => section.id);
    expect(admin).not.toContain("ask");
    expect(admin).not.toContain("study");
    const student = sectionsFor("STUDENT");
    const lecturer = sectionsFor("LECTURER");
    const steps = (sections: typeof student) =>
      sections
        .find((section) => section.id === "quickstart")!
        .items.map((item) => item.id);
    expect(steps(student).every((id) => id.startsWith("qs-student"))).toBe(
      true,
    );
    expect(steps(lecturer).every((id) => id.startsWith("qs-lecturer"))).toBe(
      true,
    );
  });

  test("ids are unique and every line is bilingual", () => {
    const ids = HELP_SECTIONS.flatMap((section) =>
      section.items.map((item) => item.id),
    );
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of HELP_SECTIONS)
      for (const item of section.items) {
        expect(
          item.title.vi && item.title.en && item.body.vi && item.body.en,
        ).toBeTruthy();
      }
  });
});
