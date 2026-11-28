import { describe, expect, it } from "vitest";
import tab from "../fixtures/mess-sheet-nov.json";
import { toGrid } from "@/lib/sheets/hand-edits";
import { cellAt, readLayout } from "@/lib/sheets/layout";

// The mess's own November tab as Google hands it to the app (names made up, phone numbers removed).
const grid = toGrid(tab as unknown[][]);

describe("the mess's sheet layout", () => {
  const layout = readLayout(grid)!;

  it("finds the month and the meal grid: 6 people, 30 days, totals below", () => {
    expect(layout.month).toBe("2026-11");
    expect(layout.meals.people.map((p) => p.name)).toEqual([
      "Ana",
      "Bilu",
      "Chan",
      "Dipu",
      "Emon",
      "Faru",
    ]);
    expect(layout.meals.days).toHaveLength(30); // the "1 Dec" row of zeros isn't November's
    expect(layout.meals.days[0]).toEqual({ row: 2, date: "2026-11-01" });
    expect(cellAt(grid, layout.meals.grandTotal)).toBe(293);
  });

  it("finds the deposit rounds with their first days and the total", () => {
    expect(layout.deposits.rounds.map((r) => r.firstDay)).toEqual([1, 9, 17]);
    expect(layout.deposits.people.map((p) => p.name)).toEqual([
      "Ana",
      "Bilu",
      "Chan",
      "Dipu",
      "Emon",
      "Faru",
    ]);
    expect(cellAt(grid, layout.deposits.total)).toBe(15277);
  });

  it("finds the bazar list (31 rows) and its total", () => {
    expect(layout.bazar.rows).toHaveLength(31);
    expect(cellAt(grid, layout.bazar.total)).toBe(14277);
    const first = layout.bazar.rows[0];
    expect(grid[first][layout.bazar.amountCol]).toBe(1074);
    expect(grid[first][layout.bazar.noteCol]).toBe(
      "fortun rice bran oil 5 liter",
    );
  });

  it("finds the four bill blocks with their collectors", () => {
    expect(
      layout.bills.map((b) => [b.key, b.collector, b.people.length]),
    ).toEqual([
      ["rent", "Chan", 6],
      ["internet", "Chan", 6],
      ["electricity", "Faru", 6],
      ["cook", "Faru", 6],
    ]);
  });

  it("finds the sheet's own results: meal rate, cash, each person's balance", () => {
    expect(Number(cellAt(grid, layout.results.mealRate))).toBeCloseTo(
      48.72696,
      4,
    );
    expect(cellAt(grid, layout.results.cash)).toBe(1000);
    expect(layout.results.personal.map((p) => p.name)).toEqual([
      "Ana",
      "Bilu",
      "Chan",
      "Dipu",
      "Emon",
      "Faru",
    ]);
    expect(
      Number(cellAt(grid, layout.results.personal[0].balance)),
    ).toBeCloseTo(-215.0785, 3);
  });

  it("isn't fooled by a sheet that isn't the mess's", () => {
    expect(readLayout([["hello"], [1, 2]])).toBeNull();
  });
});
