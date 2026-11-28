// The mess's own Google Sheet layout (the source of truth since 27 Nov 2026), found by its labels so moved or
// resized blocks still work:
//   - meal grid: "Date" and one column per person, one row per day; a "Sub Total"/"Total Meal" row below.
//   - deposit rounds: "Name" then "dep1(1-8)", "dep2(9-16)", "dep3(17-21)", then "Total"; a "Total Deposit" row.
//   - bazar list: Date, Name, Description, Amount; a "Total Cost" row.
//   - bill blocks: "basa bara (rakib)" over name/amount rows and a "Total" row.
//   - formula results: Current Meal Rate, Personal Calculation (Name, Deposit, Cost, Calculation), Cash In Hand.
// The app writes only input cells (meal numbers, deposit rounds, bazar rows, bill amounts) and only reads the
// formula cells, to check that the sheet's results equal the app's.
import {
  BILL_TITLE,
  CATEGORY_WORDS,
  ROUND,
  WORDS,
  clean,
  dateIn,
  isWord,
  looksLikeName,
  numberIn,
  startsTotal,
  type BillKey,
  type Cell,
  type Grid,
} from "@/lib/import/detect";

export type At = { r: number; c: number };
export type SheetLayout = {
  month: string; // "2026-11"
  meals: {
    dateCol: number;
    people: { col: number; name: string }[];
    days: { row: number; date: string }[]; // this month's days only
    totalsRow: number | null; // per-person totals (formulas)
    grandTotal: At | null; // all meals (formula)
  };
  deposits: {
    nameCol: number;
    rounds: { col: number; firstDay: number }[];
    people: { row: number; name: string }[];
    total: At | null; // all deposits (formula)
  };
  bazar: {
    dateCol: number;
    nameCol: number;
    noteCol: number;
    amountCol: number;
    rows: number[]; // every row of the list, filled or empty
    total: At | null; // formula
  };
  bills: {
    title: string;
    key: BillKey | null;
    collector: string | null;
    nameCol: number;
    amountCol: number;
    people: { row: number; name: string }[];
  }[];
  results: {
    mealRate: At | null;
    cash: At | null;
    personal: { name: string; deposit: At; cost: At; balance: At }[];
  };
};

const at = (g: Grid, r: number, c: number): Cell => g[r]?.[c] ?? null;
// reduce skips missing rows (a spread of a sparse array would give NaN).
const width = (g: Grid) =>
  g.reduce((w, row) => Math.max(w, row?.length ?? 0), 0);
const text = (v: Cell) => clean(v);
const has = (v: Cell, ...words: string[]) => words.includes(text(v));

function findMeals(
  g: Grid,
): { month: string; grid: SheetLayout["meals"] } | null {
  for (let r = 0; r < g.length; r++)
    for (let c = 0; c < (g[r]?.length ?? 0); c++) {
      if (!isWord(at(g, r, c), WORDS.date)) continue;
      const people: { col: number; name: string }[] = [];
      for (let k = c + 1; k < width(g); k++) {
        const v = at(g, r, k);
        if (v === null || startsTotal(v) || !looksLikeName(v)) break;
        people.push({ col: k, name: String(v).trim() });
      }
      if (people.length < 2) continue;
      const rows: { row: number; date: string }[] = [];
      let k = r + 1;
      for (; k < g.length; k++) {
        const date = dateIn(at(g, k, c));
        if (!date) break;
        rows.push({ row: k, date });
      }
      if (rows.length < 3) continue;
      // Meal counts are small; a grid of money is something else.
      const values = rows.flatMap(({ row }) =>
        people
          .map((p) => numberIn(at(g, row, p.col)))
          .filter((v): v is number => v !== null),
      );
      if (values.some((v) => v < 0 || v > 30)) continue;
      const counts = new Map<string, number>();
      for (const x of rows)
        counts.set(
          x.date.slice(0, 7),
          (counts.get(x.date.slice(0, 7)) ?? 0) + 1,
        );
      const month = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      // Below the days: "Sub Total Meal" (per person) and "Total Meal" (everyone).
      let totalsRow: number | null = null;
      let grandTotal: At | null = null;
      for (let t = k; t < Math.min(g.length, k + 4); t++) {
        const label = text(at(g, t, c));
        if (label.startsWith("sub total")) totalsRow = t;
        else if (startsTotal(at(g, t, c)))
          grandTotal = { r: t, c: people[0].col };
      }
      return {
        month,
        grid: {
          dateCol: c,
          people,
          days: rows.filter((x) => x.date.startsWith(month)),
          totalsRow,
          grandTotal,
        },
      };
    }
  return null;
}

function findDeposits(g: Grid): SheetLayout["deposits"] | null {
  for (let r = 0; r < g.length; r++)
    for (let c = 0; c < (g[r]?.length ?? 0); c++) {
      if (!isWord(at(g, r, c), WORDS.name)) continue;
      const rounds: { col: number; firstDay: number }[] = [];
      let k = c + 1;
      for (; k < width(g); k++) {
        const head = at(g, r, k);
        if (head === null || !ROUND.test(text(head))) break;
        const range = /\(\s*(\d{1,2})\s*-/.exec(text(head));
        rounds.push({ col: k, firstDay: range ? Number(range[1]) : 1 });
      }
      if (rounds.length === 0) continue;
      const people: { row: number; name: string }[] = [];
      let t = r + 1;
      for (; t < g.length; t++) {
        const name = at(g, t, c);
        if (name === null || startsTotal(name) || !looksLikeName(name)) break;
        people.push({ row: t, name: String(name).trim() });
      }
      // "Total Deposit" row: its sum sits in the block's Total column (the one after the rounds).
      const totalCol = startsTotal(at(g, r, k)) ? k : null;
      let total: At | null = null;
      for (let x = t; x < Math.min(g.length, t + 3); x++)
        if (
          [0, c - 1, c].some((col) => text(at(g, x, col)).startsWith("total"))
        ) {
          if (totalCol !== null) total = { r: x, c: totalCol };
          break;
        }
      return { nameCol: c, rounds, people, total };
    }
  return null;
}

function findBazar(g: Grid): SheetLayout["bazar"] | null {
  for (let r = 0; r < g.length; r++) {
    const row = g[r] ?? [];
    const col = (words: string[]) =>
      row.findIndex((v) => v !== null && isWord(v, words));
    const dateCol = col(WORDS.date);
    const noteCol = col(WORDS.description);
    const amountCol = col(WORDS.amount);
    const nameCol = col(WORDS.name);
    if ([dateCol, noteCol, amountCol, nameCol].some((x) => x < 0)) continue;
    if (!(dateCol < noteCol && noteCol < amountCol)) continue;
    const rows: number[] = [];
    let total: At | null = null;
    for (let t = r + 1; t < g.length; t++) {
      if (startsTotal(at(g, t, dateCol))) {
        total = { r: t, c: amountCol };
        break;
      }
      rows.push(t);
    }
    if (!total) continue; // a list without its "Total Cost" row isn't the bazar list
    return { dateCol, nameCol, noteCol, amountCol, rows, total };
  }
  return null;
}

/**
 * Bill blocks: a title like "basa bara (rakib)" over names with an amount beside each (blank in a new month).
 * Only known bill kinds, never inside the bazar list (its notes can end in brackets too).
 */
function findBills(
  g: Grid,
  bazar: SheetLayout["bazar"] | null,
): SheetLayout["bills"] {
  const bills: SheetLayout["bills"] = [];
  const inBazar = (r: number) =>
    bazar !== null && r >= bazar.rows[0] - 1 && r <= (bazar.total?.r ?? r);
  for (let r = 0; r < g.length; r++)
    for (let c = 0; c < (g[r]?.length ?? 0); c++) {
      const cell = at(g, r, c);
      if (typeof cell !== "string" || (c > 0 && at(g, r, c - 1) === cell))
        continue; // merged-cell copies
      const title = BILL_TITLE.exec(cell.trim());
      if (!title || inBazar(r)) continue;
      const what = clean(title[1]);
      const key = CATEGORY_WORDS.find(([, re]) => re.test(what))?.[0] ?? null;
      if (!key) continue;
      const rows: number[] = [];
      for (let k = r + 1; k < g.length; k++) {
        const name = at(g, k, c);
        if (name === null || startsTotal(name) || !looksLikeName(name)) break;
        rows.push(k);
      }
      // The amount column: the first one beside the names with a number, else the one right next to them.
      const amountCol =
        [c + 1, c + 2].find((x) =>
          rows.some((k) => numberIn(at(g, k, x)) !== null),
        ) ?? c + 1;
      const people = rows
        .filter(
          (k) =>
            at(g, k, amountCol) === null ||
            numberIn(at(g, k, amountCol)) !== null,
        )
        .map((k) => ({ row: k, name: String(at(g, k, c)).trim() }));
      if (people.length < 2 || people.length !== rows.length) continue;
      bills.push({
        title: title[1].trim(),
        key,
        collector: title[2].trim() || null,
        nameCol: c,
        amountCol,
        people,
      });
    }
  return bills;
}

function findResults(g: Grid): SheetLayout["results"] {
  let mealRate: At | null = null;
  let cash: At | null = null;
  const personal: SheetLayout["results"]["personal"] = [];
  for (let r = 0; r < g.length; r++)
    for (let c = 0; c < (g[r]?.length ?? 0); c++) {
      const label = text(at(g, r, c));
      // Labels are merged over several cells: the value is under the label's first cell.
      if (!mealRate && label === "current meal rate")
        mealRate = { r: r + 1, c };
      if (!cash && label === "cash in hand with other cost")
        cash = { r: r + 1, c };
      if (
        personal.length === 0 &&
        has(at(g, r, c), "name") &&
        has(at(g, r, c + 1), "deposit") &&
        has(at(g, r, c + 2), "cost")
      ) {
        for (let k = r + 1; k < g.length; k++) {
          const name = at(g, k, c);
          if (name === null || !looksLikeName(name)) break;
          personal.push({
            name: String(name).trim(),
            deposit: { r: k, c: c + 1 },
            cost: { r: k, c: c + 2 },
            balance: { r: k, c: c + 3 },
          });
        }
      }
    }
  return { mealRate, cash, personal };
}

/** The layout of one month's tab, or null when it isn't the mess's sheet (no meal grid, deposits or bazar). */
export function readLayout(g: Grid): SheetLayout | null {
  const meals = findMeals(g);
  const deposits = findDeposits(g);
  const bazar = findBazar(g);
  if (!meals || !deposits || !bazar) return null;
  return {
    month: meals.month,
    meals: meals.grid,
    deposits,
    bazar,
    bills: findBills(g, bazar),
    results: findResults(g),
  };
}

export const cellAt = (g: Grid, p: At | null) => (p ? at(g, p.r, p.c) : null);
