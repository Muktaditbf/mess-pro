import { describe, expect, it } from "vitest";
import { formatCount, formatTaka, formatTime } from "@/lib/format";

describe("formatTaka", () => {
  it("formats whole taka with lakh grouping", () => {
    expect(formatTaka(124000, "en")).toBe("৳1,240");
    expect(formatTaka(10000000, "en")).toBe("৳1,00,000");
  });

  it("shows paisa only when there are any", () => {
    expect(formatTaka(4820, "en")).toBe("৳48.20");
  });

  it("uses a real minus sign and an optional plus sign", () => {
    expect(formatTaka(-32000, "en")).toBe("−৳320");
    expect(formatTaka(50000, "en", { sign: true })).toBe("+৳500");
    expect(formatTaka(0, "en", { sign: true })).toBe("৳0");
  });

  it("uses Bangla digits in Bangla", () => {
    expect(formatTaka(124000, "bn")).toBe("৳১,২৪০");
    expect(formatCount(14, "bn")).toBe("১৪");
  });
});

describe("formatTime", () => {
  it("formats Dhaka time regardless of the machine time zone", () => {
    expect(formatTime("22:00", "en")).toMatch(/10:00\s?pm/i);
  });

  it("puts the Bangla time of day first", () => {
    expect(formatTime("22:00", "bn")).toBe("রাত্রি ১০:০০");
    expect(formatTime("15:00", "bn")).toBe("দুপুর ৩:০০");
  });
});
