import { describe, expect, it } from "vitest";
import { parseTaka, takaInputValue } from "@/lib/money";

describe("parseTaka", () => {
  it("reads plain, grouped and decimal amounts", () => {
    expect(parseTaka("1250")).toBe(125000);
    expect(parseTaka("1,00,000")).toBe(10000000);
    expect(parseTaka("48.5")).toBe(4850);
    expect(parseTaka("48.05")).toBe(4805);
  });

  it("reads Bangla digits and a taka sign", () => {
    expect(parseTaka("১২৫০")).toBe(125000);
    expect(parseTaka("৳ ৩০০.৫০")).toBe(30050);
    expect(parseTaka("Tk 300")).toBe(30000);
  });

  it("rejects zero, negatives, too many decimals, words and huge numbers", () => {
    for (const bad of [
      "",
      "0",
      "-5",
      "12.345",
      "abc",
      "1e5",
      "10000001",
      "1.2.3",
    ]) {
      expect(parseTaka(bad)).toBeNull();
    }
  });
});

describe("takaInputValue", () => {
  it("shows whole taka without decimals and keeps poisha otherwise", () => {
    expect(takaInputValue(125000)).toBe("1250");
    expect(takaInputValue(4850)).toBe("48.50");
  });
});
