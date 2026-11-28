import { describe, expect, it } from "vitest";
import {
  addDays,
  dhakaDate,
  isLocked,
  lockTime,
  nextOpenDate,
} from "@/lib/meals/cutoff";

const cutoffs = { breakfast: "22:00", dinner: "15:00:00" };
const at = (dhakaLocal: string) => new Date(`${dhakaLocal}+06:00`);

describe("lock times", () => {
  it("locks breakfast at 10 PM the night before and dinner at 3 PM the same day", () => {
    expect(lockTime("2026-11-21", "breakfast", cutoffs).toISOString()).toBe(
      "2026-11-20T16:00:00.000Z",
    );
    expect(lockTime("2026-11-21", "dinner", cutoffs).toISOString()).toBe(
      "2026-11-21T09:00:00.000Z",
    );
  });

  it("handles month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(lockTime("2027-01-01", "breakfast", cutoffs).toISOString()).toBe(
      "2026-12-31T16:00:00.000Z",
    );
  });

  it("is locked exactly at the cutoff, not a second before", () => {
    expect(
      isLocked("2026-11-22", "breakfast", cutoffs, at("2026-11-21T21:59:59")),
    ).toBe(false);
    expect(
      isLocked("2026-11-22", "breakfast", cutoffs, at("2026-11-21T22:00:00")),
    ).toBe(true);
  });
});

describe("Dhaka date around midnight", () => {
  it("uses Dhaka's date, not UTC's", () => {
    // 00:30 in Dhaka on the 22nd is still the 21st in UTC.
    expect(dhakaDate(at("2026-11-22T00:30:00"))).toBe("2026-11-22");
    expect(dhakaDate(at("2026-11-21T23:59:00"))).toBe("2026-11-21");
  });
});

describe("next open day for the tiles", () => {
  it("shows tomorrow's breakfast before 10 PM and the day after once it locks", () => {
    expect(nextOpenDate("breakfast", cutoffs, at("2026-11-21T09:00:00"))).toBe(
      "2026-11-22",
    );
    expect(nextOpenDate("breakfast", cutoffs, at("2026-11-21T22:30:00"))).toBe(
      "2026-11-23",
    );
  });

  it("shows today's dinner until 3 PM, then tomorrow's", () => {
    expect(nextOpenDate("dinner", cutoffs, at("2026-11-21T14:59:00"))).toBe(
      "2026-11-21",
    );
    expect(nextOpenDate("dinner", cutoffs, at("2026-11-21T15:00:00"))).toBe(
      "2026-11-22",
    );
  });

  it("crosses midnight correctly", () => {
    expect(nextOpenDate("breakfast", cutoffs, at("2026-11-22T00:10:00"))).toBe(
      "2026-11-23",
    );
    expect(nextOpenDate("dinner", cutoffs, at("2026-11-22T00:10:00"))).toBe(
      "2026-11-22",
    );
  });
});
