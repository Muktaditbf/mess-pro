// Telling a person's edits in the app's tab apart from what the app wrote itself.
import { detect, type Found, type Grid } from "@/lib/import/detect";
import { nameKey } from "@/lib/import/match";

export const toGrid = (values: unknown[][]): Grid =>
  values.map((row) =>
    row.map((v) =>
      typeof v === "number" || (typeof v === "string" && v !== "") ? v : null,
    ),
  );

/**
 * What the edited tab holds, keeping only the meal cells that differ from what the app last wrote. The tab shows
 * meals as counted when it was written (before a day's dinner locks, only its breakfast), so taking every cell
 * back would turn real meals into those partial numbers — what happened on 26 Nov 2026.
 */
export function changedMeals(
  edited: unknown[][],
  lastWritten: unknown[][],
): Found {
  const found = detect(toGrid(edited));
  const before = new Map(
    detect(toGrid(lastWritten)).meals.map((m) => [
      `${nameKey(m.name)}|${m.date}`,
      m.total,
    ]),
  );
  return {
    ...found,
    meals: found.meals.filter(
      (m) => before.get(`${nameKey(m.name)}|${m.date}`) !== m.total,
    ),
  };
}

export type MoneyRefs = Record<
  string,
  { kind: "bazar" | "deposit"; id: string }
>;
export type MoneyEdit = {
  kind: "bazar" | "deposit";
  id: string;
  date: string;
  amount: number; // poisha
  note?: string | null;
};

// Columns of the app's tab (see buildSheetRows). Editable: what a manager may correct in the sheet. Fixed: what
// must stay the same, or the row isn't the entry we wrote there (rows were moved).
const COLUMNS = {
  bazar: { date: 0, amount: 1, note: 2, fixed: [3, 4, 5] },
  deposit: { date: 0, amount: 3, note: null, fixed: [1, 2, 4, 5, 6] },
} as const;

const norm = (v: unknown) =>
  typeof v === "number"
    ? Number(v.toFixed(6))
    : typeof v === "string"
      ? v.trim()
      : "";
const sameRow = (a: unknown[] = [], b: unknown[] = []) => {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (norm(a[i]) !== norm(b[i])) return false;
  return true;
};
const trimEnd = (rows: unknown[][]) => {
  const out = [...rows];
  while (out.length && out[out.length - 1].every((v) => norm(v) === ""))
    out.pop();
  return out;
};

/** "2026-11-25", or a date Google Sheets turned into a day number (days since 30 Dec 1899). */
function readDate(v: unknown): string | null {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()))
    return v.trim();
  if (typeof v === "number" && Number.isInteger(v) && v > 40000 && v < 80000)
    return new Date(Date.UTC(1899, 11, 30) + v * 86_400_000)
      .toISOString()
      .slice(0, 10);
  return null;
}
/** Taka → poisha; null if it isn't a sensible amount. */
function readAmount(v: unknown): number | null {
  const n =
    typeof v === "number"
      ? v
      : typeof v === "string" && /^[\d,]+(\.\d+)?$/.test(v.trim())
        ? Number(v.trim().replace(/,/g, ""))
        : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) return null;
  return Math.round(n * 100);
}

/**
 * Money a manager corrected in the app's tab: the date, amount and description of an existing bazar row, the
 * date and amount of an existing deposit row. Applied only when the tab's layout is exactly as written: a row
 * added or removed shifts the rows under it, and then an amount could land on the wrong entry. `ignored` is true
 * when some money change couldn't be taken (layout changed, or a value that isn't a date or an amount); the
 * rewrite that follows puts the app's numbers back there.
 */
export function changedMoney(
  edited: unknown[][],
  lastWritten: unknown[][],
  refs: MoneyRefs,
  { month, today }: { month: string; today: string },
): { edits: MoneyEdit[]; ignored: boolean } {
  const now = trimEnd(edited);
  const before = trimEnd(lastWritten);
  const changedRefs = Object.keys(refs)
    .map(Number)
    .filter((i) => !sameRow(now[i], before[i]));
  if (changedRefs.length === 0) return { edits: [], ignored: false };
  const layoutChanged = () => {
    if (now.length !== before.length) return true;
    // Every other row keeps its first cell (labels, names, meal dates): nothing moved.
    for (let i = 0; i < before.length; i++)
      if (!(String(i) in refs) && norm(now[i]?.[0]) !== norm(before[i]?.[0]))
        return true;
    for (const i of changedRefs) {
      const c = COLUMNS[refs[i].kind];
      if (c.fixed.some((k) => norm(now[i]?.[k]) !== norm(before[i]?.[k])))
        return true;
      // A row that now holds its neighbour's old content: rows moved up or down.
      if (sameRow(now[i], before[i - 1]) || sameRow(now[i], before[i + 1]))
        return true;
    }
    return false;
  };
  if (layoutChanged()) return { edits: [], ignored: true };

  const edits: MoneyEdit[] = [];
  let ignored = false;
  for (const i of changedRefs) {
    const { kind, id } = refs[i];
    const c = COLUMNS[kind];
    const date = readDate(now[i][c.date]);
    const amount = readAmount(now[i][c.amount]);
    const note = c.note === null ? undefined : norm(now[i][c.note]).toString();
    if (
      !date ||
      date.slice(0, 7) !== month ||
      date > today ||
      amount === null ||
      (note !== undefined && note.length > 300)
    ) {
      ignored = true;
      continue;
    }
    edits.push({
      kind,
      id,
      date,
      amount,
      ...(note !== undefined ? { note: note || null } : {}),
    });
  }
  return { edits, ignored };
}
