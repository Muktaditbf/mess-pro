import "server-only";
import { sheets } from "@googleapis/sheets";
import ExcelJS from "exceljs";
import { googleAuth } from "@/lib/sheets/google";
import type { Cell, Grid } from "./detect";

export type Tab = { name: string; grid: Grid };

const MAX_TABS = 12;
const MAX_ROWS = 2000;
const MAX_COLS = 60;

/** An Excel cell's value as text, a number or an ISO date (formulas give their last result). */
function excelCell(value: ExcelJS.CellValue): Cell {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number" || typeof value === "string") return value;
  if (typeof value === "boolean") return null;
  if ("result" in value) return excelCell(value.result as ExcelJS.CellValue);
  if ("richText" in value) return value.richText.map((t) => t.text).join("");
  if ("text" in value && typeof value.text === "string") return value.text;
  return null; // errors and anything else
}

/** Every tab of an uploaded .xlsx file, as grids. */
export async function tabsFromExcel(file: ArrayBuffer): Promise<Tab[]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(file);
  return book.worksheets.slice(0, MAX_TABS).map((sheet) => {
    const grid: Grid = [];
    sheet.eachRow({ includeEmpty: false }, (row, r) => {
      if (r > MAX_ROWS) return;
      const cells: Cell[] = [];
      row.eachCell({ includeEmpty: false }, (cell, c) => {
        if (c <= MAX_COLS) cells[c - 1] = excelCell(cell.value);
      });
      grid[r - 1] = Array.from(cells, (v) => v ?? null);
    });
    return { name: sheet.name, grid: Array.from(grid, (row) => row ?? []) };
  });
}

/** Every tab of a Google Sheet shared with the service account (dates arrive as day numbers). */
export async function tabsFromGoogle(spreadsheetId: string): Promise<Tab[]> {
  const auth = googleAuth(
    "https://www.googleapis.com/auth/spreadsheets.readonly",
  );
  if (!auth) throw new Error("google_not_configured");
  const api = sheets({ version: "v4", auth });
  const meta = await api.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties.title",
  });
  const titles = (meta.data.sheets ?? [])
    .map((s) => s.properties?.title ?? "")
    .filter(Boolean)
    .slice(0, MAX_TABS);
  const values = await api.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: titles.map((t) => `'${t.replace(/'/g, "''")}'`),
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER",
  });
  return (values.data.valueRanges ?? []).map((range, i) => ({
    name: titles[i],
    grid: (range.values ?? [])
      .slice(0, MAX_ROWS)
      .map((row) =>
        row
          .slice(0, MAX_COLS)
          .map((v): Cell =>
            typeof v === "number" || (typeof v === "string" && v !== "")
              ? v
              : null,
          ),
      ),
  }));
}
