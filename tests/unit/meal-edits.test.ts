import { describe, expect, it } from "vitest";
import { withEdits, type SheetCell } from "@/lib/meals/edits";

const cell = (over: Partial<SheetCell> = {}): SheetCell => ({
  breakfast: 1,
  dinner: 1,
  guestBreakfast: 0,
  guestDinner: 0,
  open: { breakfast: false, dinner: false },
  ...over,
});
const t = (b: number, d: number, g: number) => ({
  breakfast: b,
  dinner: d,
  guests: g,
  total: b + d + g,
});
const sheet = () => ({
  members: [
    { id: "A", name: "A", meals: t(2, 2, 0) },
    { id: "B", name: "B", meals: t(1, 1, 0) },
  ],
  grid: {
    A: {
      "2026-12-01": cell(),
      "2026-12-02": cell({ open: { breakfast: true, dinner: false } }),
    },
    B: { "2026-12-01": cell() },
  },
  dayTotals: { "2026-12-01": t(2, 2, 0), "2026-12-02": t(0, 1, 0) },
  totals: t(3, 3, 0),
});

describe("meal sheet edits shown before the server answers", () => {
  it("turning a counted meal off takes it out of the person's, the day's and the month's totals", () => {
    const r = withEdits(sheet(), {
      "A|2026-12-01": { breakfast: { value: 0, guests: 0 } },
    });
    expect(r.grid.A["2026-12-01"].breakfast).toBe(0);
    expect(r.members[0].meals).toEqual(t(1, 2, 0));
    expect(r.members[1].meals).toEqual(t(1, 1, 0)); // untouched
    expect(r.dayTotals["2026-12-01"]).toEqual(t(1, 2, 0));
    expect(r.totals).toEqual(t(2, 3, 0));
  });

  it("setting a not-yet-counted meal counts it at once, with guests", () => {
    const r = withEdits(sheet(), {
      "A|2026-12-02": { breakfast: { value: 0.5, guests: 2 } },
    });
    expect(r.grid.A["2026-12-02"].open.breakfast).toBe(false);
    expect(r.dayTotals["2026-12-02"]).toEqual(t(0.5, 1, 2));
    expect(r.totals).toEqual(t(3.5, 3, 2));
  });

  it("changes nothing once the server already has the same values, and leaves the input alone", () => {
    const s = sheet();
    const r = withEdits(s, {
      "B|2026-12-01": { dinner: { value: 1, guests: 0 } },
    });
    expect(r.totals).toEqual(s.totals);
    expect(withEdits(s, {})).toBe(s);
    expect(s.grid.B["2026-12-01"].open.dinner).toBe(false);
    expect(
      withEdits(s, { "Z|2026-12-01": { dinner: { value: 0, guests: 0 } } })
        .totals,
    ).toEqual(s.totals);
  });
});
