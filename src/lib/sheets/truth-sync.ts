import "server-only";
// Syncing a month with the mess's own Google Sheet layout, the source of truth (see truth.ts for the rules).
// Order every time: read the sheet → bring what changed there into the app → write the app's cells back. So an
// edit in the sheet always wins over the app's older value, and nothing is lost when both change in a minute.
import { loadMonth, monthKey, type MonthRow } from "@/lib/data";
import { dhakaToday } from "@/lib/format";
import { toGrid } from "@/lib/sheets/hand-edits";
import { readLayout, type SheetLayout } from "@/lib/sheets/layout";
import { matchNames } from "@/lib/import/match";
import { buildMonthReport, countedTotal, notYet } from "@/lib/month-report";
import type { BillKey, Grid } from "@/lib/import/detect";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { SheetsApi } from "./tab";
import {
  appCells,
  changeCount,
  checkResults,
  locate,
  planChanges,
  serial,
  sheetCells,
  type AppMonth,
  type AppTotals,
  type BazarRefs,
  type Cells,
  type SheetChanges,
  type Value,
} from "./truth";

type Admin = ReturnType<typeof createAdminClient>;
type Month = MonthRow & { id: string; mess_id: string };
export type TruthTab = {
  title: string;
  sheetId: number;
  grid: Grid;
  layout: SheetLayout;
};
/** Saved after each sync: what the sheet held (by meaning) and which bazar row is which entry. */
type Snapshot = { cells: Record<string, Value>; bazar: BazarRefs };

export const monthTitle = (m: { year: number; month: number }) =>
  new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(m.year, m.month - 1, 15)));

const cellRequest = (sheetId: number, r: number, c: number, v: Value) => ({
  updateCells: {
    range: {
      sheetId,
      startRowIndex: r,
      endRowIndex: r + 1,
      startColumnIndex: c,
      endColumnIndex: c + 1,
    },
    fields: "userEnteredValue",
    rows: [
      {
        values: [
          v === null
            ? {}
            : {
                userEnteredValue:
                  typeof v === "number"
                    ? { numberValue: v }
                    : { stringValue: v },
              },
        ],
      },
    ],
  },
});

async function readTab(
  api: SheetsApi,
  spreadsheetId: string,
  title: string,
  sheetId: number,
) {
  const grid = toGrid(await api.values(spreadsheetId, title));
  const layout = readLayout(grid);
  return layout ? { title, sheetId, grid, layout } : null;
}

/**
 * This month's tab in the mess's own layout. On the first sync of a new month it's made from last month's tab
 * (copied with its formulas and look, inputs cleared, new dates), once: an existing tab is never copied again.
 * "wait": the sheet is in the mess's layout but this month hasn't started (its tab comes on the 1st).
 * Null: the sheet isn't in the mess's layout (the app then keeps its own tab format).
 */
export async function truthTab(
  api: SheetsApi,
  spreadsheetId: string,
  month: Month,
  title = monthTitle(month),
  { create = true, today = dhakaToday() } = {},
): Promise<TruthTab | "wait" | null> {
  const tabs = await api.tabs(spreadsheetId);
  const existing = tabs.find((t) => t.title === title);
  if (existing) {
    const tab = await readTab(api, spreadsheetId, title, existing.sheetId);
    return tab && tab.layout.month === monthKey(month) ? tab : null;
  }
  if (month.status !== "open") return null;
  const prevMonth =
    month.month === 1
      ? { year: month.year - 1, month: 12 }
      : { year: month.year, month: month.month - 1 };
  const prev = tabs.find((t) => t.title === monthTitle(prevMonth));
  if (!prev) return null;
  const source = await readTab(api, spreadsheetId, prev.title, prev.sheetId);
  if (!source) return null;
  // The new month's tab is made on its first day (Dhaka), not before; until then this month waits.
  if (today < `${monthKey(month)}-01`) return "wait";
  if (!create) return null;
  await api.batchUpdate(spreadsheetId, [
    {
      duplicateSheet: {
        sourceSheetId: prev.sheetId,
        insertSheetIndex: 0,
        newSheetName: title,
      },
    },
  ]);
  const copy = (await api.tabs(spreadsheetId)).find((t) => t.title === title)!;
  // Clear the inputs and write the new month's dates; formulas and everything else stay as they were.
  const { layout } = source;
  const requests: object[] = [];
  const first = layout.meals.days[0].row;
  const lastRow =
    (layout.meals.totalsRow ??
      layout.meals.days[layout.meals.days.length - 1].row + 1) - 1;
  const start = Date.UTC(month.year, month.month - 1, 1);
  for (let r = first; r <= lastRow; r++) {
    const day = new Date(start + (r - first) * 86_400_000)
      .toISOString()
      .slice(0, 10);
    requests.push(
      cellRequest(copy.sheetId, r, layout.meals.dateCol, serial(day)),
    );
    for (const p of layout.meals.people)
      requests.push(cellRequest(copy.sheetId, r, p.col, null));
  }
  for (const [k, at] of locate(layout))
    if (!k.startsWith("m|"))
      requests.push(cellRequest(copy.sheetId, at.r, at.c, null));
  await api.batchUpdate(spreadsheetId, requests);
  return readTab(api, spreadsheetId, title, copy.sheetId);
}

/** The app's month, shaped for the sheet (see AppMonth), and its totals for checking the sheet's formulas. */
async function appMonth(
  admin: Admin,
  month: Month,
  layout: SheetLayout,
  sheet: Cells,
  label: (c: { key: string | null; name: string | null }) => string,
): Promise<{ app: AppMonth; totals: AppTotals }> {
  const [raw, { data: aliasRows }, { data: billRows }] = await Promise.all([
    loadMonth(admin, month.mess_id, month, label),
    admin
      .from("member_aliases")
      .select("alias, member_id")
      .eq("mess_id", month.mess_id),
    admin
      .from("bills")
      .select("id, bill_categories(key)")
      .eq("month_id", month.id),
  ]);
  const report = buildMonthReport(raw, { now: new Date() });
  const aliases = Object.fromEntries(
    (aliasRows ?? []).map((a) => [a.alias, a.member_id]),
  );
  const staying = raw.members.filter(
    (m) => !m.leftOn || m.leftOn >= `${monthKey(month)}-01`,
  );
  const names = [
    ...layout.meals.people.map((p) => p.name),
    ...layout.deposits.people.map((p) => p.name),
    ...layout.bills.flatMap((b) => b.people.map((p) => p.name)),
    ...layout.results.personal.map((p) => p.name),
    ...[...sheet]
      .filter(([k, v]) => k.endsWith("|name") && typeof v === "string")
      .flatMap(([, v]) =>
        String(v)
          .split(/\/|,|&|\+|\band\b/i)
          .map((t) => t.trim()),
      ),
  ].filter(Boolean);
  const matched = matchNames([...new Set(names)], staying, aliases);
  const memberOf = (name: string) =>
    name in matched
      ? matched[name]
      : (matchNames([name], staying, aliases)[name] ?? null);
  const spelling = new Map<string, string>();
  for (const p of layout.meals.people) {
    const m = memberOf(p.name);
    if (m && !spelling.has(m)) spelling.set(m, p.name);
  }
  const keyOf = new Map(
    (billRows ?? []).map((b) => [
      b.id,
      ((b.bill_categories as { key: string | null } | null)?.key ??
        null) as BillKey | null,
    ]),
  );
  const app: AppMonth = {
    month: monthKey(month),
    memberOf,
    nameOf: (id) =>
      spelling.get(id) ?? raw.members.find((m) => m.id === id)?.name ?? "",
    meals: (id, date) => {
      const c = report.grid[id]?.[date];
      if (!c) return undefined;
      return notYet(c) ? null : countedTotal(c);
    },
    deposits: raw.deposits
      .filter((d) => d.status === "approved")
      .map((d) => ({
        id: d.id,
        memberId: d.memberId,
        date: d.date,
        amount: d.amount,
        type: d.type,
      })),
    opening: (id) => raw.openingBalances[id] ?? 0,
    bazar: raw.bazar
      .filter((b) => b.status === "approved")
      .map((b) => ({
        id: b.id,
        date: b.date,
        amount: b.amount,
        note: b.note,
        shopperIds: b.shopperIds,
      })),
    bills: report.bills.map((b, i) => ({
      id: b.id,
      key: keyOf.get(b.id) ?? null,
      shares: Object.fromEntries(
        Object.entries(report.billBoard[i]).map(([m, s]) => [m, s.share]),
      ),
    })),
  };
  const { ledger } = report;
  const totals: AppTotals = {
    meals: ledger.totalMeals,
    bazar: ledger.totalBazar,
    deposits: ledger.members.reduce((a, m) => a + m.credits, 0),
    mealRate: ledger.mealRate / 100,
    cash: ledger.cashInHand,
    balances: Object.fromEntries(
      report.members.map((m) => [m.id, m.ledger.credits - m.ledger.mealCost]),
    ),
  };
  return { app, totals };
}

export type TruthResult = {
  changes: SheetChanges;
  notes: string[];
  writes: number;
  check: string[] | null; // null: not checked this time (something changed; checked next minute)
};

/**
 * One month: sheet → app, then app → sheet. `dry`: only work out the changes (nothing written anywhere), for
 * reviewing what connecting a sheet would do.
 */
export async function syncTruth(
  admin: Admin,
  api: SheetsApi,
  spreadsheetId: string,
  month: Month,
  tab: TruthTab,
  saved: { last_rows: unknown; last_refs: unknown } | null,
  label: (c: { key: string | null; name: string | null }) => string,
  { dry = false } = {},
): Promise<TruthResult> {
  let { grid, layout } = tab;
  const now = sheetCells(grid, layout);
  let { app, totals } = await appMonth(admin, month, layout, now, label);
  const snapshot =
    (saved?.last_refs as { engine?: string } | null)?.engine === "truth"
      ? (saved!.last_rows as Snapshot | null)
      : null;
  // First time with this sheet: compare with the app itself, so wherever the sheet differs, the sheet wins.
  let refs: BazarRefs;
  let before: Cells;
  if (snapshot) {
    refs = snapshot.bazar;
    before = new Map(Object.entries(snapshot.cells));
  } else {
    const first = appCells(layout, app, {}, now);
    refs = first.refs;
    before = first.cells;
  }
  const plan = planChanges(layout, now, before, refs, app, {
    first: !snapshot,
  });
  if (dry)
    return { changes: plan.changes, notes: plan.notes, writes: 0, check: null };

  refs = plan.refs;
  const changed = changeCount(plan.changes) > 0;
  if (changed) {
    const { data, error } = await admin.rpc("apply_sheet_sync", {
      p_mess_id: month.mess_id,
      p_month_id: month.id,
      p_changes: plan.changes as never,
    });
    if (error) throw new Error(`apply_sheet_sync: ${error.message}`);
    const inserted =
      (data as { bazar?: Record<string, string> } | null)?.bazar ?? {};
    for (const [row, id] of Object.entries(inserted)) refs[Number(row)] = id;
    ({ app, totals } = await appMonth(admin, month, layout, now, label));
  }

  let render = appCells(layout, app, refs, now);
  if (render.overflow > 0) {
    // The bazar list is full: add rows inside it (so its Total formula grows with it), then read it again.
    const lastRow = layout.bazar.rows[layout.bazar.rows.length - 1];
    await api.batchUpdate(spreadsheetId, [
      {
        insertDimension: {
          range: {
            sheetId: tab.sheetId,
            dimension: "ROWS",
            startIndex: lastRow,
            endIndex: lastRow + render.overflow + 5,
          },
          inheritFromBefore: true,
        },
      },
    ]);
    const fresh = await readTab(api, spreadsheetId, tab.title, tab.sheetId);
    if (!fresh) throw new Error("sheet layout lost after adding bazar rows");
    ({ grid, layout } = fresh);
    render = appCells(layout, app, refs, sheetCells(grid, layout));
  }
  const current = sheetCells(grid, layout);
  const where = locate(layout);
  const requests: object[] = [];
  for (const [k, v] of render.cells)
    if ((current.get(k) ?? null) !== v) {
      const at = where.get(k);
      if (at) requests.push(cellRequest(tab.sheetId, at.r, at.c, v));
    }
  if (requests.length > 0) await api.batchUpdate(spreadsheetId, requests);

  // What the sheet holds now, for next time.
  const held: Record<string, Value> = Object.fromEntries(current);
  for (const [k, v] of render.cells) held[k] = v;
  const next: Snapshot = { cells: held, bazar: render.refs };
  await admin
    .from("sheet_sync_state")
    .update({
      last_rows: next as never,
      last_refs: { engine: "truth" } as never,
      last_hash: null,
    })
    .eq("month_id", month.id);

  // The sheet's formulas are checked when nothing changed this time (the values read are then final).
  const check =
    !changed && requests.length === 0
      ? checkResults(grid, layout, totals, app.memberOf)
      : null;
  return {
    changes: plan.changes,
    notes: plan.notes,
    writes: requests.length,
    check,
  };
}
