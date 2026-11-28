import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-next";

describe("safeNextPath", () => {
  it("keeps same-site paths with their query", () => {
    expect(safeNextPath("/join?code=AB12CD")).toBe("/join?code=AB12CD");
  });

  it("falls back to Today for anything that could leave the site", () => {
    for (const bad of [
      null,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "today",
      "/\t/evil.example",
      "/\n/evil.example",
    ]) {
      expect(safeNextPath(bad)).toBe("/today");
    }
  });
});
