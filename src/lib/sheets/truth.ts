// The mess's own Google Sheet is the source of truth (the user's rule, 27 Nov 2026). Pure functions, no I/O:
//   appCells:     what the app would write into the sheet's input cells (meals, deposit rounds, bazar, bills)
//   planChanges:  what changed in the sheet since the app last saw it (or, the first time, where the sheet differs
//                 from the app) and how to change the app's entries in place to match
//   checkResults: the sheet's own formula results against the app's
// sync.ts reads the sheet and the database, calls these, applies the changes and writes the cells.
import { dateIn, numberIn, type BillKey, type Grid } from "@/lib/import/detect";
import { splitTotal } from "@/lib/import/plan";
import type { SheetLayout } from "./layout";

export type Value = string | number | null;
/**
 * Cells by what they mean, not where they are, so rows a manager inserts above a block don't make everything
 * look changed: "m|Ana|2026-11-25" meals, "d|Ana|2" deposit round 3, "b|<bill>|Ana" a bill share, "z|7|amount"
 * the 8th bazar row's amount. `locate` gives their positions in a tab.
 */
export type Cells = Map<string, Value>;
export const mealKey = (name: string, date: string) => `m|${name}|${date}`;
export const depositKey = (name: string, round: number) => `d|${name}|${round}`;
export const billKey = (title: string, name: string) => `b|${title}|${name}`;
const BAZAR_FIELDS = ["date", "name", "note", "amount"] as const;
type BazarField = (typeof BAZAR_FIELDS)[number];
export const bazarKey = (i: number, field: BazarField) => `z|${i}|${field}`;

/** Where each input cell is in this tab. */
export function locate(layout: SheetLayout) {
  const at = new Map<string, { r: number; c: number }>();
  for (const day of layout.meals.days)
    for (const p of layout.meals.people)
      at.set(mealKey(p.name, day.date), { r: day.row, c: p.col });
  for (const p of layout.deposits.people)
    layout.deposits.rounds.forEach((round, i) =>
      at.set(depositKey(p.name, i), { r: p.row, c: round.col }),
    );
  for (const block of layout.bills)
    for (const p of block.people)
      at.set(billKey(block.title, p.name), { r: p.row, c: block.amountCol });
  const { bazar } = layout;
  const cols: Record<BazarField, number> = {
    date: bazar.dateCol,
    name: bazar.nameCol,
    note: bazar.noteCol,
    amount: bazar.amountCol,
  };
  bazar.rows.forEach((row, i) => {
    for (const f of BAZAR_FIELDS)
      at.set(bazarKey(i, f), { r: row, c: cols[f] });
  });
  return at;
}

/** What the app holds for the month, already shaped for the sheet. Amounts in poisha. */
export type AppMonth = {
  month: string; // "2026-11"
  memberOf: (sheetName: string) => string | null;
  nameOf: (memberId: string) => string; // the sheet's spelling
  /** Counted meals that day; null = not counted yet; undefined = the person has no day there (not staying). */
  meals: (memberId: string, date: string) => number | null | undefined;
  deposits: {
    id: string;
    memberId: string;
    date: string;
    amount: number;
    type: "deposit" | "refund";
  }[]; // approved
  opening: (memberId: string) => number; // last month's balance, shown in round 1
  bazar: {
    id: string;
    date: string;
    amount: number;
    note: string | null;
    shopperIds: string[];
  }[]; // approved
  bills: { id: string; key: BillKey | null; shares: Record<string, number> }[];
};

export type BazarRefs = Record<number, string>; // bazar list row (0 = first) → bazar entry id

const taka = (poisha: number) => Math.round(poisha) / 100;
const poisha = (t: number) => Math.round(t * 100);
export const norm = (v: unknown): Value =>
  typeof v === "number"
    ? Number(v.toFixed(6))
    : typeof v === "string" && v.trim() !== ""
      ? v.trim()
      : null;
const DAY0 = Date.UTC(1899, 11, 30);
/** The sheet's date number for "2026-11-25" (the bazar date cells are real dates). */
export const serial = (iso: string) =>
  Math.round((Date.parse(`${iso}T00:00:00Z`) - DAY0) / 86_400_000);
const lastDayOf = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
/** A date in the sheet's month: anything outside goes to its first or last day (the sheet is one month). */
const inMonth = (date: string, month: string) =>
  date.slice(0, 7) === month
    ? date
    : date < `${month}-01`
      ? `${month}-01`
      : lastDayOf(month);

/** Which deposit round a date falls in: the last round whose first day is on or before it. */
export function roundOf(date: string, rounds: { firstDay: number }[]) {
  const day = Number(date.slice(8, 10));
  let index = 0;
  rounds.forEach((r, i) => {
    if (r.firstDay <= day) index = i;
  });
  return index;
}

const signed = (d: { amount: number; type: "deposit" | "refund" }) =>
  d.type === "deposit" ? d.amount : -d.amount;
const sameSet = (a: string[], b: string[]) =>
  [...a].sort().join() === [...b].sort().join();

/** Names in a bazar row ("arif/tanvir") → member ids. */
function shoppersIn(text: Value, app: AppMonth): string[] {
  if (typeof text !== "string") return [];
  const ids = text
    .split(/\/|,|&|\+|\band\b/i)
    .map((t) => app.memberOf(t.trim()))
    .filter((id): id is string => Boolean(id));
  return [...new Set(ids)];
}

// ---------------------------------------------------------------------------------------------- app → sheet
/**
 * The input cells as the app would write them. Bazar entries keep the rows they're in (`refs`); new ones take
 * the first free rows. `overflow`: entries that found no row (the list needs more rows). With `sheet`, a bazar
 * row's wording of who shopped stays when it names the same people.
 */
export function appCells(
  layout: SheetLayout,
  app: AppMonth,
  refs: BazarRefs,
  sheet?: Cells,
): { cells: Cells; refs: BazarRefs; overflow: number } {
  const cells: Cells = new Map();
  // Meals: only people the app knows and days they stay; the rest of the grid is left to the sheet.
  for (const day of layout.meals.days)
    for (const p of layout.meals.people) {
      const member = app.memberOf(p.name);
      if (!member) continue;
      const v = app.meals(member, day.date);
      if (v !== undefined) cells.set(mealKey(p.name, day.date), v);
    }
  // Deposit rounds (round 1 also holds last month's balance).
  for (const p of layout.deposits.people) {
    const member = app.memberOf(p.name);
    if (!member) continue;
    layout.deposits.rounds.forEach((_, i) => {
      const sum =
        app.deposits
          .filter(
            (d) =>
              d.memberId === member &&
              roundOf(d.date, layout.deposits.rounds) === i,
          )
          .reduce((a, d) => a + signed(d), 0) +
        (i === 0 ? app.opening(member) : 0);
      cells.set(depositKey(p.name, i), sum === 0 ? null : taka(sum));
    });
  }
  // Bazar rows.
  const byId = new Map(app.bazar.map((b) => [b.id, b]));
  const slots = layout.bazar.rows.map((_, i) => i);
  const kept: BazarRefs = {};
  const used = new Set<string>();
  for (const [i, id] of Object.entries(refs))
    if (byId.has(id) && Number(i) < slots.length && !used.has(id)) {
      kept[Number(i)] = id;
      used.add(id);
    }
  const free = slots.filter((i) => !(i in kept));
  const waiting = app.bazar
    .filter((b) => !used.has(b.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  let overflow = 0;
  for (const b of waiting) {
    const i = free.shift();
    if (i === undefined) overflow++;
    else kept[i] = b.id;
  }
  for (const i of slots) {
    const b = i in kept ? byId.get(kept[i])! : null;
    const written = sheet?.get(bazarKey(i, "name")) ?? null;
    // The sheet's own date stays when it means the same day of this month (a "1 Dec" row in November's
    // list is November's 30th: the list ran out of room).
    const writtenDate = sheet?.get(bazarKey(i, "date")) ?? null;
    const sheetDay = writtenDate === null ? null : dateIn(writtenDate);
    cells.set(
      bazarKey(i, "date"),
      !b
        ? null
        : sheetDay && inMonth(sheetDay, layout.month) === b.date
          ? writtenDate
          : serial(b.date),
    );
    cells.set(
      bazarKey(i, "name"),
      !b
        ? null
        : sameSet(shoppersIn(written, app), b.shopperIds)
          ? written
          : norm(b.shopperIds.map(app.nameOf).join("/")),
    );
    cells.set(bazarKey(i, "note"), b ? norm(b.note ?? "") : null);
    cells.set(bazarKey(i, "amount"), b ? taka(b.amount) : null);
  }
  // Bills: a block maps to the month's one bill of that kind.
  for (const block of layout.bills) {
    const bills = app.bills.filter((b) => b.key && b.key === block.key);
    if (bills.length !== 1) continue;
    for (const p of block.people) {
      const member = app.memberOf(p.name);
      if (member)
        cells.set(
          billKey(block.title, p.name),
          taka(bills[0].shares[member] ?? 0),
        );
    }
  }
  return { cells, refs: kept, overflow };
}

/** Every input cell's value in the sheet. */
export function sheetCells(grid: Grid, layout: SheetLayout): Cells {
  const cells: Cells = new Map();
  for (const [k, p] of locate(layout))
    cells.set(k, norm(grid[p.r]?.[p.c] ?? null));
  return cells;
}

// ---------------------------------------------------------------------------------------------- sheet → app
export type SheetChanges = {
  meals: {
    member: string;
    date: string;
    b: number;
    d: number;
    gb: number;
    gd: number;
  }[];
  bazar_update: {
    id: string;
    date: string;
    amount: number;
    note: string;
    shoppers: string[];
  }[];
  bazar_insert: {
    key: string;
    date: string;
    amount: number;
    note: string;
    shoppers: string[];
  }[];
  bazar_delete: string[];
  deposit_update: { id: string; amount: number }[];
  deposit_insert: {
    member: string;
    date: string;
    amount: number;
    type: "deposit" | "refund";
    note: string;
  }[];
  deposit_delete: string[];
  bill_shares: { bill_id: string; shares: Record<string, number> }[];
  bill_insert: {
    key: BillKey | null;
    title: string;
    collector: string | null;
    shares: Record<string, number>;
  }[];
};
export const emptyChanges = (): SheetChanges => ({
  meals: [],
  bazar_update: [],
  bazar_insert: [],
  bazar_delete: [],
  deposit_update: [],
  deposit_insert: [],
  deposit_delete: [],
  bill_shares: [],
  bill_insert: [],
});
export const changeCount = (c: SheetChanges) =>
  Object.values(c).reduce((a, list) => a + list.length, 0);

type BazarRow = {
  row: number;
  date: string | null;
  names: Value;
  note: string;
  amount: number | null;
  filled: boolean;
  valid: boolean;
};
function bazarRows(cells: Cells): BazarRow[] {
  const rows: BazarRow[] = [];
  for (let row = 0; cells.has(bazarKey(row, "amount")); row++) {
    const get = (f: BazarField) => cells.get(bazarKey(row, f)) ?? null;
    const amountCell = get("amount");
    const amount = amountCell === null ? null : numberIn(amountCell);
    const dateCell = get("date");
    const filled = BAZAR_FIELDS.some((f) => get(f) !== null);
    rows.push({
      row,
      date: dateCell === null ? null : dateIn(dateCell),
      names: get("name"),
      note: String(get("note") ?? "").trim(),
      amount,
      filled,
      valid: filled && amount !== null && amount > 0 && amount <= 10_000_000,
    });
  }
  return rows;
}
const sameRow = (a: BazarRow, b: BazarRow) =>
  a.date === b.date &&
  norm(a.names) === norm(b.names) &&
  a.note === b.note &&
  a.amount === b.amount;
const notePrefix = (n: string) =>
  n.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 12);

/**
 * How to change the app so it matches the sheet. `before` is what the sheet held last time (or, the first time,
 * the app's own cells: then wherever the sheet differs, the sheet wins). Only cells that differ are taken.
 * `first`: the first sync with this sheet. A blank there means "not written yet", not zero, so it never wipes
 * the app's meals or deposits, and app bazar entries missing from the sheet are written in, not deleted.
 */
export function planChanges(
  layout: SheetLayout,
  now: Cells,
  before: Cells,
  refs: BazarRefs,
  app: AppMonth,
  { first = false } = {},
): { changes: SheetChanges; refs: BazarRefs; notes: string[] } {
  const changes = emptyChanges();
  const notes: string[] = [];
  const changed = (k: string) =>
    before.has(k) && (now.get(k) ?? null) !== (before.get(k) ?? null);
  const month = layout.month;

  // Meals.
  for (const day of layout.meals.days)
    for (const p of layout.meals.people) {
      const k = mealKey(p.name, day.date);
      if (!changed(k)) continue;
      const member = app.memberOf(p.name);
      if (!member) continue;
      const cell = now.get(k) ?? null;
      if (first && cell === null) continue;
      const value = cell === null ? 0 : numberIn(cell);
      if (value === null || value < 0 || value > 30 || (value * 2) % 1 !== 0) {
        notes.push(`meal ${p.name} ${day.date}: "${cell}" isn't a meal count`);
        continue;
      }
      const counted = app.meals(member, day.date);
      if (counted === undefined) continue; // not staying that day
      if (counted === value) continue;
      if (counted === null && cell === null) continue; // both blank: nobody chose yet
      const s = splitTotal(value);
      changes.meals.push({
        member,
        date: day.date,
        b: s.b,
        d: s.d,
        gb: s.gb,
        gd: s.gd,
      });
    }

  // Deposit rounds: the sheet's sum per person per round.
  const rounds = layout.deposits.rounds;
  for (const p of layout.deposits.people) {
    const member = app.memberOf(p.name);
    if (!member) continue;
    rounds.forEach((round, i) => {
      const k = depositKey(p.name, i);
      if (!changed(k)) return;
      const cell = now.get(k) ?? null;
      if (first && cell === null) return;
      const target = cell === null ? 0 : numberIn(cell);
      if (target === null) {
        notes.push(
          `deposit ${p.name} round ${i + 1}: "${cell}" isn't an amount`,
        );
        return;
      }
      const entries = app.deposits.filter(
        (d) => d.memberId === member && roundOf(d.date, rounds) === i,
      );
      const opening = i === 0 ? app.opening(member) : 0;
      const want = poisha(target) - opening; // what the round's entries should add up to
      const have = entries.reduce((a, d) => a + signed(d), 0);
      if (want === have) return;
      const date = `${month}-${String(round.firstDay).padStart(2, "0")}`;
      if (entries.length === 1 && entries[0].type === "deposit") {
        if (want > 0)
          changes.deposit_update.push({ id: entries[0].id, amount: want });
        else {
          changes.deposit_delete.push(entries[0].id);
          if (want < 0)
            changes.deposit_insert.push({
              member,
              date,
              amount: -want,
              type: "refund",
              note: "",
            });
        }
      } else if (entries.length === 0) {
        changes.deposit_insert.push({
          member,
          date,
          amount: Math.abs(want),
          type: want > 0 ? "deposit" : "refund",
          note: "",
        });
      } else {
        const delta = want - have;
        changes.deposit_insert.push({
          member,
          date,
          amount: Math.abs(delta),
          type: delta > 0 ? "deposit" : "refund",
          note: "Google Sheet",
        });
      }
    });
  }

  // Bills: a block that changed sets that bill's shares.
  for (const block of layout.bills) {
    if (!block.people.some((p) => changed(billKey(block.title, p.name))))
      continue;
    const bills = app.bills.filter((b) => b.key && b.key === block.key);
    const shares: Record<string, number> = {};
    for (const p of block.people) {
      const member = app.memberOf(p.name);
      const amount =
        numberIn(now.get(billKey(block.title, p.name)) ?? null) ?? 0;
      if (member && amount > 0)
        shares[member] = (shares[member] ?? 0) + poisha(amount);
    }
    if (bills.length === 0) {
      // Bills aren't copied into a new month: the first amounts typed in a block create its bill.
      if (Object.keys(shares).length > 0)
        changes.bill_insert.push({
          key: block.key,
          title: block.title,
          collector: block.collector ? app.memberOf(block.collector) : null,
          shares,
        });
      continue;
    }
    if (bills.length > 1) {
      notes.push(
        `bill "${block.title}": the app has ${bills.length} bills of this kind`,
      );
      continue;
    }
    const same =
      Object.keys(shares).length === Object.keys(bills[0].shares).length &&
      Object.entries(shares).every(([m, a]) => bills[0].shares[m] === a);
    if (Object.keys(shares).length > 0 && !same)
      changes.bill_shares.push({ bill_id: bills[0].id, shares });
  }

  // Bazar rows: matched to entries. Moved rows keep their entry, edited rows change it, new rows add one,
  // cleared rows remove theirs.
  const newRefs: BazarRefs = {};
  const bazarChanged = [...before.keys()].some(
    (k) => k.startsWith("z|") && changed(k),
  );
  if (!bazarChanged) Object.assign(newRefs, refs);
  else {
    const rowsNow = bazarRows(now);
    const rowsBefore = bazarRows(before);
    const byId = new Map(app.bazar.map((b) => [b.id, b]));
    // Rows still being typed (something filled in, no amount yet) wait for the next check; their entry stays.
    const half = new Set(
      rowsNow.filter((r) => r.filled && !r.valid).map((r) => r.row),
    );
    for (const row of half)
      notes.push(`bazar row ${row + 1} of the list: no amount yet`);
    const linked = rowsBefore.filter(
      (r) => refs[r.row] && byId.has(refs[r.row]) && r.valid,
    );
    const open = rowsNow.filter((r) => r.valid);
    const pairs: { now: BazarRow; id: string }[] = [];
    const take = (match: (a: BazarRow, b: BazarRow) => boolean) => {
      for (const b of [...linked]) {
        const i = open.findIndex((a) => match(a, b));
        if (i < 0) continue;
        pairs.push({ now: open[i], id: refs[b.row] });
        open.splice(i, 1);
        linked.splice(linked.indexOf(b), 1);
      }
    };
    take((a, b) => a.row === b.row && sameRow(a, b)); // untouched
    take(sameRow); // moved up or down
    take(
      (a, b) =>
        notePrefix(a.note) !== "" && notePrefix(a.note) === notePrefix(b.note),
    ); // edited, same items
    take((a, b) => a.date === b.date && a.amount === b.amount); // edited description
    take((a, b) => a.row === b.row); // rewritten in place
    for (const { now: r, id } of pairs) {
      newRefs[r.row] = id;
      const entry = byId.get(id)!;
      const date = inMonth(r.date ?? entry.date, month);
      const amount = poisha(r.amount!);
      const shoppers = shoppersIn(r.names, app);
      if (
        entry.date !== date ||
        entry.amount !== amount ||
        (entry.note ?? "") !== r.note ||
        !sameSet(entry.shopperIds, shoppers)
      )
        changes.bazar_update.push({ id, date, amount, note: r.note, shoppers });
    }
    for (const r of open)
      changes.bazar_insert.push({
        key: String(r.row),
        date: inMonth(r.date ?? `${month}-01`, month),
        amount: poisha(r.amount!),
        note: r.note,
        shoppers: shoppersIn(r.names, app),
      });
    for (const b of linked) {
      if (half.has(b.row))
        newRefs[b.row] = refs[b.row]; // still being typed: keep it
      else if (!first) changes.bazar_delete.push(refs[b.row]); // first time: written into a free row instead
    }
  }
  return { changes, refs: newRefs, notes };
}

// ---------------------------------------------------------------------------------------------- checking
export type AppTotals = {
  meals: number;
  bazar: number; // poisha
  deposits: number; // poisha, incl. last month's balances
  mealRate: number; // taka
  cash: number; // poisha
  balances: Record<string, number>; // member id → poisha (deposits − meal cost)
};
/** Where the sheet's own formulas give a different result from the app (more than ৳0.01). Empty = they agree. */
export function checkResults(
  grid: Grid,
  layout: SheetLayout,
  app: AppTotals,
  memberOf: (name: string) => string | null,
): string[] {
  const out: string[] = [];
  const read = (p: { r: number; c: number } | null) =>
    p ? numberIn(grid[p.r]?.[p.c] ?? null) : null;
  const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;
  const totals: [string, number | null, number, number][] = [
    ["meals", read(layout.meals.grandTotal), app.meals, 0.001],
    ["bazar", read(layout.bazar.total), taka(app.bazar), 0.011],
    ["deposits", read(layout.deposits.total), taka(app.deposits), 0.011],
    ["meal rate", read(layout.results.mealRate), app.mealRate, 0.011],
    ["cash", read(layout.results.cash), taka(app.cash), 0.011],
  ];
  for (const [label, sheet, mine, d] of totals)
    if (sheet !== null && !near(sheet, mine, d))
      out.push(
        `${label}: sheet ${Number(sheet.toFixed(2))}, app ${Number(mine.toFixed(2))}`,
      );
  for (const p of layout.results.personal) {
    const member = memberOf(p.name);
    const sheet = read(p.balance);
    if (!member || sheet === null || !(member in app.balances)) continue;
    const mine = taka(app.balances[member]);
    // A person's balance may differ by a poisha or two: the app keeps whole poisha, the sheet every decimal.
    if (!near(sheet, mine, 0.02))
      out.push(`${p.name}: sheet ${Number(sheet.toFixed(2))}, app ${mine}`);
  }
  return out;
}
