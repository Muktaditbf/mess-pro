// The mess's own Google Sheet as the source of truth: a full sync against the local database, with a fake Google
// Sheets API holding a tab in the mess's layout (deposit rounds, a meal grid, a bazar list).
import { beforeAll, describe, expect, it } from "vitest";
import { syncTruth, truthTab, monthTitle } from "@/lib/sheets/truth-sync";
import { serial } from "@/lib/sheets/truth";
import type { SheetsApi } from "@/lib/sheets/tab";
import { admin, dhakaToday, newUser, type Client } from "./helpers";

const today = dhakaToday();
const ym = today.slice(0, 7);
const [year, monthNo] = ym.split("-").map(Number);
const days = new Date(Date.UTC(year, monthNo, 0)).getUTCDate();
const day = (n: number) => `${ym}-${String(n).padStart(2, "0")}`;

// A tab like the mess's: deposits A–F, meals H–J (Ana, Bilu), bazar D–I below. Empty cells are "" as Google sends.
const BAZAR_ROWS = 4;
export function sheetGrid(): unknown[][] {
  const width = 10;
  const blank = () => Array.from({ length: width }, () => "");
  const g: unknown[][] = [];
  const row = (i: number) => (g[i] ??= blank());
  row(0)[0] = "Deposit";
  Object.assign(row(1), [
    "Sl",
    "Name",
    "dep1(1-8)",
    "dep2(9-16)",
    "dep3(17-21)",
    "Total",
    "",
    "Date",
    "Ana",
    "Bilu",
  ]);
  Object.assign(row(2), [1, "Ana", 1000, "", "", 1000]);
  Object.assign(row(3), [2, "Bilu", "", "", "", 0]);
  row(4)[0] = "Total Deposit";
  row(4)[5] = 1000;
  for (let i = 0; i < days; i++) row(2 + i)[7] = serial(day(i + 1));
  row(2)[8] = 1; // Ana on the 1st: one meal
  row(2 + days)[7] = "Sub Total Meal";
  row(3 + days)[7] = "Total Meal";
  const head = 5 + days;
  Object.assign(row(head), [
    "",
    "",
    "",
    "Date",
    "Name",
    "Description",
    "",
    "",
    "Amount",
    "",
  ]);
  Object.assign(row(head + 1), [
    "",
    "",
    "",
    serial(day(1)),
    "Ana",
    "chal",
    "",
    "",
    500,
    "",
  ]);
  for (let i = 2; i <= BAZAR_ROWS; i++) row(head + i);
  Object.assign(row(head + BAZAR_ROWS + 1), [
    "",
    "",
    "",
    "Total Cost",
    "",
    "",
    "",
    "",
    500,
    "",
  ]);
  for (let i = 0; i < g.length; i++) row(i); // Google sends empty rows, never gaps
  return g;
}

/** A fake Google Sheets API over one tab; batchUpdate applies single-cell writes like Google does. */
function fakeSheets(title: string, grid: unknown[][]) {
  const writes: { r: number; c: number; v: unknown }[] = [];
  const api: SheetsApi = {
    tabs: async () => [{ title, sheetId: 7 }],
    values: async () => grid.map((r) => [...r]),
    batchUpdate: async (_id, requests) => {
      for (const req of requests as {
        updateCells?: {
          range: { startRowIndex: number; startColumnIndex: number };
          rows: {
            values: {
              userEnteredValue?: { numberValue?: number; stringValue?: string };
            }[];
          }[];
        };
      }[]) {
        if (!req.updateCells)
          throw new Error(`unexpected request ${Object.keys(req)}`);
        const { startRowIndex: r, startColumnIndex: c } = req.updateCells.range;
        const u = req.updateCells.rows[0].values[0].userEnteredValue;
        const v = u ? (u.numberValue ?? u.stringValue ?? "") : "";
        (grid[r] ??= [])[c] = v;
        writes.push({ r, c, v });
      }
    },
  };
  return { api, writes };
}

let manager: { id: string; client: Client };
let messId: string;
let month: {
  id: string;
  mess_id: string;
  year: number;
  month: number;
  status: "open" | "closed";
};
let ana: string;
let bilu: string;
const label = (c: { key: string | null; name: string | null }) =>
  c.name ?? c.key ?? "";

beforeAll(async () => {
  manager = await newUser("Ana");
  const created = await manager.client.rpc("create_mess", {
    p_name: "Truth Mess",
    p_display_name: "Ana",
  });
  if (created.error) throw created.error;
  messId = created.data;
  const { data: rows } = await admin
    .from("mess_members")
    .select("id")
    .eq("mess_id", messId);
  ana = rows![0].id;
  // Both stay the whole month, so every day has a meal row.
  await manager.client
    .from("mess_members")
    .update({ joined_on: day(1) })
    .eq("id", ana)
    .throwOnError();
  const { data: b } = await manager.client
    .from("mess_members")
    .insert({ mess_id: messId, display_name: "Bilu", joined_on: day(1) })
    .select("id")
    .single()
    .throwOnError();
  bilu = b!.id;
  const { data: m } = await admin
    .from("months")
    .select("id, mess_id, year, month, status")
    .eq("mess_id", messId)
    .eq("year", year)
    .eq("month", monthNo)
    .single()
    .throwOnError();
  month = m as typeof month;
  await admin
    .from("messes")
    .update({ sheet_id: "test-sheet-truth-123456" })
    .eq("id", messId);
  await admin
    .from("sheet_sync_state")
    .upsert({ month_id: month.id, mess_id: messId });
});

async function sync(api: SheetsApi) {
  const tab = (await truthTab(api, "s", month, monthTitle(month))) as Exclude<
    Awaited<ReturnType<typeof truthTab>>,
    "wait" | null
  >;
  const { data: state } = await admin
    .from("sheet_sync_state")
    .select("last_rows, last_refs")
    .eq("month_id", month.id)
    .single();
  return syncTruth(admin, api, "s", month, tab, state, label);
}
const meal = async (member: string, date: string) =>
  (
    await admin
      .from("meals")
      .select("breakfast, dinner, breakfast_set")
      .eq("member_id", member)
      .eq("date", date)
      .single()
  ).data;

describe("syncing with the mess's own sheet", () => {
  const grid = sheetGrid();
  const { api, writes } = fakeSheets(
    monthTitle({ year, month: monthNo }),
    grid,
  );
  let chalId: string;

  it("the first sync takes the sheet's numbers into the app, and writes the app's counted meals back", async () => {
    const result = await sync(api);
    expect(result.changes.meals).toContainEqual(
      expect.objectContaining({ member: ana, date: day(1), b: 0, d: 1 }),
    );
    expect(result.changes.deposit_insert).toEqual([
      { member: ana, date: day(1), amount: 100000, type: "deposit", note: "" },
    ]);
    expect(result.changes.bazar_insert).toEqual([
      expect.objectContaining({ amount: 50000, note: "chal", shoppers: [ana] }),
    ]);
    expect(await meal(ana, day(1))).toEqual({
      breakfast: 0,
      dinner: 1,
      breakfast_set: true,
    });
    const { data: bazar } = await admin
      .from("bazar_entries")
      .select("id, amount_poisha")
      .eq("mess_id", messId);
    expect(bazar).toHaveLength(1);
    chalId = bazar![0].id;
    // Bilu's untouched 1st is counted (2) after its cutoff, and that's written into the sheet.
    expect(grid[2][9]).toBe(2);
    expect(writes.length).toBeGreaterThan(0);
  });

  it("a second sync with nothing changed changes nothing and writes nothing", async () => {
    writes.length = 0;
    const result = await sync(api);
    expect(result.changes).toEqual(
      expect.objectContaining({
        meals: [],
        bazar_insert: [],
        bazar_update: [],
        deposit_insert: [],
      }),
    );
    expect(writes).toEqual([]);
  });

  it("an amount corrected in the sheet changes the same entry (not a new one)", async () => {
    grid[6 + days][8] = 650;
    await sync(api);
    const { data: bazar } = await admin
      .from("bazar_entries")
      .select("id, amount_poisha")
      .eq("mess_id", messId);
    expect(bazar).toEqual([{ id: chalId, amount_poisha: 65000 }]);
  });

  it("a bazar entry made in the app is written into the next free row of the list", async () => {
    await manager.client
      .from("bazar_entries")
      .insert({
        mess_id: messId,
        date: today,
        amount_poisha: 30000,
        note: "dim",
      })
      .throwOnError();
    await sync(api);
    expect(grid[7 + days].slice(3, 9)).toEqual([
      serial(today),
      "",
      "dim",
      "",
      "",
      300,
    ]);
  });

  it("meals written in the sheet for a later day count now (future meals)", async () => {
    const last = days; // the month's last day
    test(last > Number(today.slice(8)));
    grid[1 + last][9] = 2; // Bilu, last day of the month
    await sync(api);
    expect(await meal(bilu, day(last))).toEqual({
      breakfast: 1,
      dinner: 1,
      breakfast_set: true,
    });
  });
});

function test(condition: boolean) {
  if (!condition)
    console.warn(
      "today is the month's last day: the future-meal case can't be checked today",
    );
}
