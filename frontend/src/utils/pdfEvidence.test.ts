import { describe, expect, it } from "vitest";
import { matchEvidenceText } from "./pdfEvidence";

describe("matching source excerpts to actual PDF text", () => {
  it("maps one Vietnamese excerpt across lines without removing accents", () => {
    const result = matchEvidenceText(
      [
        { str: "Chương 2" },
        { str: "Máy chủ lưu trữ" },
        { str: "dữ liệu và cung cấp dịch vụ." },
        { str: "Phần tiếp theo" },
      ],
      "Máy chủ lưu trữ\n dữ liệu và cung cấp dịch vụ.",
    );
    expect(result).toEqual({ status: "matched", itemIndexes: [1, 2] });
  });
  it("normalizes Unicode composition and whitespace only for matching", () => {
    expect(
      matchEvidenceText(
        [{ str: "Trí tuệ nhân tạo".normalize("NFD") }],
        "Trí tuệ nhân tạo",
      ),
    ).toEqual({ status: "matched", itemIndexes: [0] });
    expect(
      matchEvidenceText([{ str: "May chu mang" }], "Máy chủ mạng").status,
    ).toBe("not-found");
  });
  it("refuses to guess between duplicate excerpts", () => {
    expect(
      matchEvidenceText(
        [{ str: "Kiến thức nền tảng" }, { str: "Kiến thức nền tảng" }],
        "Kiến thức nền tảng",
      ),
    ).toEqual({ status: "ambiguous", itemIndexes: [] });
  });
  it("does not invent highlighting for scans, short labels or unmatched numbers", () => {
    expect(matchEvidenceText([], "Máy chủ mạng").status).toBe("not-found");
    expect(matchEvidenceText([{ str: "DNS" }], "DNS").status).toBe(
      "unavailable",
    );
    expect(
      matchEvidenceText([{ str: "Địa chỉ 192.168.1.1" }], "Địa chỉ 192.168.1.2")
        .status,
    ).toBe("not-found");
  });
});
