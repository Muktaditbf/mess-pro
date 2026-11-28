import "server-only";
import ExcelJS from "exceljs";
import type { SheetRows } from "@/lib/month-report/sheet";

/** An .xlsx file with one tab per entry (rows as built for the Google Sheet), headings styled. */
export async function monthWorkbook(
  tabs: { name: string; sheet: SheetRows }[],
): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  book.creator = "Mess Pro";
  for (const tab of tabs) addTab(book, tab.name, tab.sheet);
  return Buffer.from(await book.xlsx.writeBuffer());
}

function addTab(
  book: ExcelJS.Workbook,
  name: string,
  { rows, headings, tableHeaders }: SheetRows,
) {
  const sheet = book.addWorksheet(name);
  sheet.addRows(rows);
  for (const i of headings) sheet.getRow(i + 1).font = { bold: true, size: 13 };
  for (const i of tableHeaders) {
    const row = sheet.getRow(i + 1);
    row.font = { bold: true };
    row.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE3E6F0" },
      };
    });
  }
  sheet.columns.forEach((column, i) => {
    column.width = i === 0 ? 24 : 16;
  });
}
