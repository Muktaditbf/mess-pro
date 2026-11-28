// Writing one month into one tab of a Google Sheet. The API is injected so tests can fake it.
import { createHash } from "node:crypto";
import type { Cell, SheetRows } from "@/lib/month-report/sheet";

export type SheetsApi = {
  /** Tab titles and their numeric ids. */
  tabs(spreadsheetId: string): Promise<{ title: string; sheetId: number }[]>;
  /** spreadsheets.batchUpdate */
  batchUpdate(spreadsheetId: string, requests: object[]): Promise<void>;
  /** A tab's values, unformatted (numbers as numbers, our dates as the text we wrote). */
  values(spreadsheetId: string, title: string): Promise<unknown[][]>;
};

/**
 * A fingerprint of a tab's contents, the same for what we wrote and what we read back: text trimmed, numbers
 * to 6 decimals, empty cells, trailing blanks and empty rows at the end ignored.
 */
export function rowsHash(rows: unknown[][]): string {
  const norm = rows.map((row) => {
    const cells = row.map((v) =>
      typeof v === "number"
        ? Number(v.toFixed(6))
        : typeof v === "string"
          ? v.trim()
          : "",
    );
    while (cells.length && cells[cells.length - 1] === "") cells.pop();
    return cells;
  });
  while (norm.length && norm[norm.length - 1].length === 0) norm.pop();
  return createHash("sha256").update(JSON.stringify(norm)).digest("hex");
}

export class SheetsQuotaError extends Error {}

/** "https://docs.google.com/spreadsheets/d/<id>/edit#gid=0" → "<id>" (or a bare id). */
export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  const fromUrl = /\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,})/.exec(trimmed)?.[1];
  if (fromUrl) return fromUrl;
  return /^[a-zA-Z0-9-_]{20,}$/.test(trimmed) ? trimmed : null;
}

/** Stable numeric tab id per month, so a new tab can be created and filled in one request. */
export function tabIdFor(year: number, month: number) {
  return year * 100 + month;
}

function cellData(value: Cell, bold: boolean) {
  return {
    userEnteredValue:
      typeof value === "number"
        ? { numberValue: value }
        : { stringValue: value },
    userEnteredFormat: { textFormat: { bold } },
  };
}

/**
 * Rewrites the whole tab in a single batchUpdate (creating it if needed). Rewriting everything keeps
 * the tab exactly equal to the app and makes repeating a sync harmless.
 * With `lastHash` (what we wrote last time): if the tab no longer matches it, someone edited it by hand, so
 * nothing is written and the edited values come back for a manager to review.
 */
export async function writeMonthTab(
  api: SheetsApi,
  spreadsheetId: string,
  tab: { title: string; year: number; month: number },
  sheet: SheetRows,
  lastHash: string | null = null,
): Promise<{ hash: string; wrote: boolean } | { edited: unknown[][] }> {
  const existing = (await api.tabs(spreadsheetId)).find(
    (t) => t.title === tab.title,
  );
  if (existing && lastHash) {
    const now = await api.values(spreadsheetId, tab.title);
    if (rowsHash(now) !== lastHash) return { edited: now };
    // The tab already shows exactly this: nothing to write (the every-minute check costs one read).
    if (rowsHash(sheet.rows) === lastHash)
      return { hash: lastHash, wrote: false };
  }
  const sheetId = existing?.sheetId ?? tabIdFor(tab.year, tab.month);
  const bold = new Set([...sheet.headings, ...sheet.tableHeaders]);
  const width = Math.max(1, ...sheet.rows.map((r) => r.length));

  const requests: object[] = [];
  if (!existing) {
    requests.push({
      addSheet: {
        properties: {
          sheetId,
          title: tab.title,
          gridProperties: {
            rowCount: Math.max(200, sheet.rows.length + 20),
            columnCount: Math.max(26, width),
          },
        },
      },
    });
  }
  requests.push(
    {
      // A range of the whole tab: anything not written below is cleared.
      updateCells: {
        range: { sheetId },
        fields: "userEnteredValue,userEnteredFormat.textFormat.bold",
        rows: sheet.rows.map((row, i) => ({
          values: row.map((v) => cellData(v, bold.has(i))),
        })),
      },
    },
    {
      autoResizeDimensions: {
        dimensions: {
          sheetId,
          dimension: "COLUMNS",
          startIndex: 0,
          endIndex: width,
        },
      },
    },
  );
  await api.batchUpdate(spreadsheetId, requests);
  return { hash: rowsHash(sheet.rows), wrote: true };
}
