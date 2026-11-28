import { describe, expect, it } from "vitest";
import tab from "../fixtures/mess-sheet-nov.json";
import { monthTitle, truthTab } from "@/lib/sheets/truth-sync";
import { bazarKey, depositKey, mealKey, sheetCells } from "@/lib/sheets/truth";
import type { SheetsApi } from "@/lib/sheets/tab";

/** A fake Google Sheets API over several tabs: duplicating a tab and single-cell writes, like Google. */
function fakeBook(tabs: Record<string, unknown[][]>) {
  const ids = new Map(Object.keys(tabs).map((t, i) => [t, i + 1]));
  let duplicates = 0;
  const api: SheetsApi = {
    tabs: async () => [...ids].map(([title, sheetId]) => ({ title, sheetId })),
    values: async (_id, title) => tabs[title].map((r) => [...r]),
    batchUpdate: async (_id, requests) => {
      type Req = {
        duplicateSheet?: { sourceSheetId: number; newSheetName: string };
        updateCells?: {
          range: {
            sheetId: number;
            startRowIndex: number;
            startColumnIndex: number;
          };
          rows: {
            values: {
              userEnteredValue?: { numberValue?: number; stringValue?: string };
            }[];
          }[];
        };
      };
      for (const req of requests as Req[]) {
        if (req.duplicateSheet) {
          const { sourceSheetId, newSheetName } = req.duplicateSheet;
          const source = [...ids].find(([, id]) => id === sourceSheetId)![0];
          tabs[newSheetName] = tabs[source].map((r) => [...r]);
          ids.set(newSheetName, ids.size + 1);
          duplicates++;
        } else if (req.updateCells) {
          const cells = req.updateCells;
          const title = [...ids].find(
            ([, id]) => id === cells.range.sheetId,
          )![0];
          const { startRowIndex: r, startColumnIndex: c } = cells.range;
          const u = cells.rows[0].values[0].userEnteredValue;
          (tabs[title][r] ??= [])[c] = u
            ? (u.numberValue ?? u.stringValue)
            : "";
        } else throw new Error(`unexpected ${Object.keys(req)}`);
      }
    },
  };
  return { api, tabs, duplicates: () => duplicates };
}

describe("a new month's tab", () => {
  const december = {
    id: "dec",
    mess_id: "m",
    year: 2026,
    month: 12,
    status: "open" as const,
  };
  const nov = JSON.parse(JSON.stringify(tab)) as unknown[][];

  it("is copied from last month's tab once: inputs cleared, December's dates, formulas and November untouched", async () => {
    const book = fakeBook({ "Nov 2026": nov });
    // Before 1 December it waits: nothing is copied early.
    expect(
      await truthTab(book.api, "s", december, undefined, {
        today: "2026-11-30",
      }),
    ).toBe("wait");
    expect(book.duplicates()).toBe(0);
    const made = (await truthTab(book.api, "s", december, undefined, {
      today: "2026-12-01",
    })) as Exclude<Awaited<ReturnType<typeof truthTab>>, "wait" | null>;
    expect(monthTitle(december)).toBe("Dec 2026");
    expect(made.title).toBe("Dec 2026");
    expect(made.layout.month).toBe("2026-12");
    expect(made.layout.meals.days).toHaveLength(31);
    const cells = sheetCells(made.grid, made.layout);
    expect(cells.get(mealKey("Ana", "2026-12-01"))).toBeNull();
    expect(cells.get(depositKey("Bilu", 2))).toBeNull();
    expect(cells.get(bazarKey(0, "amount"))).toBeNull();
    // The sheet's own labels and blocks are still there (formula results come from Google).
    expect(made.layout.results.personal.map((p) => p.name)).toHaveLength(6);
    expect(made.layout.bills).toHaveLength(4);
    // November is exactly as it was.
    expect(book.tabs["Nov 2026"]).toEqual(tab);
    // Running again (the job runs every minute) finds December and copies nothing.
    await truthTab(book.api, "s", december, undefined, { today: "2026-12-01" });
    expect(book.duplicates()).toBe(1);
  });

  it("isn't made for a closed month or without last month's tab", async () => {
    expect(
      await truthTab(fakeBook({ "Nov 2026": nov }).api, "s", {
        ...december,
        status: "closed",
      }),
    ).toBeNull();
    expect(
      await truthTab(fakeBook({ Sheet1: nov }).api, "s", december),
    ).toBeNull();
  });
});
