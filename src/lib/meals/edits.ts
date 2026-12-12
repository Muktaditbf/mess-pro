// A manager's taps on the meal sheet, shown at once: the cells and every total change before the server answers.
// Pure, so it's tested on its own (tests/unit/meal-edits.test.ts).

type Meal = "breakfast" | "dinner";
export type SheetCell = {
  breakfast: number;
  dinner: number;
  guestBreakfast: number;
  guestDinner: number;
  /** Not counted yet: nobody chose it and it hasn't locked (see buildMonthReport). */
  open: { breakfast: boolean; dinner: boolean };
};
export type SheetTotals = {
  breakfast: number;
  dinner: number;
  guests: number;
  total: number;
};
/** Keyed by `${memberId}|${date}`: the meals changed on that day, as now shown. */
export type MealEdits = Record<
  string,
  Partial<Record<Meal, { value: number; guests: number }>>
>;

const GUESTS = { breakfast: "guestBreakfast", dinner: "guestDinner" } as const;

/**
 * The sheet as it looks with the edits applied. A meal a manager sets counts straight away (it's chosen), like
 * on the server, so once the refreshed data arrives the same edit changes nothing.
 */
export function withEdits<M extends { id: string; meals: SheetTotals }>(
  sheet: {
    members: M[];
    grid: Record<string, Record<string, SheetCell>>;
    dayTotals: Record<string, SheetTotals>;
    totals: SheetTotals;
  },
  edits: MealEdits,
) {
  const keys = Object.keys(edits);
  if (keys.length === 0) return sheet;
  const grid = { ...sheet.grid };
  const dayTotals = { ...sheet.dayTotals };
  const byMember: Record<string, SheetTotals> = {};
  const totals = { ...sheet.totals };
  const add = (sum: SheetTotals, d: SheetTotals) => {
    sum.breakfast += d.breakfast;
    sum.dinner += d.dinner;
    sum.guests += d.guests;
    sum.total += d.total;
  };
  for (const key of keys) {
    const [memberId, date] = key.split("|");
    const old = sheet.grid[memberId]?.[date];
    if (!old) continue;
    const cell: SheetCell = { ...old, open: { ...old.open } };
    const delta: SheetTotals = { breakfast: 0, dinner: 0, guests: 0, total: 0 };
    for (const meal of ["breakfast", "dinner"] as const) {
      const edit = edits[key][meal];
      if (!edit) continue;
      const counted = old.open[meal] ? 0 : old[meal];
      delta[meal] += edit.value - counted;
      delta.guests += edit.guests - old[GUESTS[meal]];
      cell[meal] = edit.value;
      cell[GUESTS[meal]] = edit.guests;
      cell.open[meal] = false;
    }
    delta.total = delta.breakfast + delta.dinner + delta.guests;
    grid[memberId] = { ...grid[memberId], [date]: cell };
    dayTotals[date] = { ...dayTotals[date] };
    add(dayTotals[date], delta);
    byMember[memberId] ??= { breakfast: 0, dinner: 0, guests: 0, total: 0 };
    add(byMember[memberId], delta);
    add(totals, delta);
  }
  const members = sheet.members.map((m) => {
    if (!byMember[m.id]) return m;
    const meals = { ...m.meals };
    add(meals, byMember[m.id]);
    return { ...m, meals };
  });
  return { members, grid, dayTotals, totals };
}
