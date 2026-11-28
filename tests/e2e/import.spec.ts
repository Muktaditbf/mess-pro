import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { signUpWithMess } from "./helpers";

// A month sheet the way messes keep them by hand (made-up names), for this month.
async function handKeptSheet() {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
  }).format(new Date());
  const month = today.slice(0, 7);
  const day = (d: number) => new Date(`${month}-0${d}T00:00:00Z`);
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet("Sheet1");
  ws.getCell("A1").value = "Deposit";
  ["Sl", "Name", "dep1(1-8)", "dep2(9-16)", "Total"].forEach(
    (v, i) => (ws.getRow(2).getCell(i + 1).value = v),
  );
  ws.getRow(3).values = [1, "rafi", 1000, 500];
  ws.getRow(4).values = [2, "Karim vai", 800];
  ws.getCell("H2").value = "Date";
  ws.getCell("I2").value = "Rafi";
  ws.getCell("J2").value = "Karim";
  [
    [2, 1],
    [2, 2],
    [2, 1],
  ].forEach(([a, b], i) => {
    ws.getCell(`H${3 + i}`).value = day(i + 1);
    ws.getCell(`I${3 + i}`).value = a;
    ws.getCell(`J${3 + i}`).value = b;
  });
  ws.getCell("H6").value = "Sub Total Meal";
  ws.getCell("L2").value = "basa bara (rafi)";
  ws.getRow(3).getCell(12).value = "rafi";
  ws.getRow(3).getCell(13).value = 4000;
  ws.getRow(4).getCell(12).value = "karim vai";
  ws.getRow(4).getCell(13).value = 3500;
  ws.getRow(5).getCell(12).value = "Total";
  ws.getCell("C10").value = "Daily Bazer Cost";
  ["Date", "Name", "Description", "Amount"].forEach(
    (v, i) => (ws.getRow(11).getCell(3 + i).value = v),
  );
  ws.getRow(12).values = [null, null, day(1), "rafi/karim", "rice", 600];
  ws.getRow(13).values = [null, null, day(2), "karim", "fish", 400];
  ws.getRow(14).values = [null, null, "Total Cost", null, null, 1000];
  return Buffer.from(await book.xlsx.writeBuffer());
}

test("a manager imports a month from an Excel sheet, checking the preview first", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signUpWithMess(page, "Nirala Mess", "Rafi Ahmed");
  await page.goto("/en/mess");
  await page.getByRole("link", { name: /^Import and export/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Import and export" }),
  ).toBeVisible();

  await page.getByLabel("Excel file (.xlsx)").setInputFiles({
    name: "november.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await handKeptSheet(),
  });
  await page.getByRole("button", { name: "Read the sheet" }).click();

  const preview = page.getByRole("region", { name: /^Found / });
  await expect(preview).toBeVisible();
  // "rafi" is matched to Rafi Ahmed; Karim isn't a member yet: add him.
  await expect(preview.getByLabel("“Rafi”")).toHaveValue(/.+/);
  await preview
    .getByLabel("“Karim”")
    .selectOption({ label: "Add as a new member" });
  await expect(preview.getByText("2 entries, ৳1,000")).toBeVisible(); // bazar
  await expect(preview.getByText(/3 entries, ৳2,300/)).toBeVisible(); // deposits
  await expect(preview.getByText(/Karim is added as a member/)).toBeVisible();

  await preview.getByRole("button", { name: /^Import into / }).click();
  await expect(page).toHaveURL(/\/en\/money\?month=/);
  await expect(page.getByText("৳1,000").first()).toBeVisible(); // total bazar
  await page.getByRole("link", { name: "Bills", exact: true }).click();
  const board = page.getByRole("region", { name: "Bills: who has paid" });
  await expect(board.getByText("Everyone has paid")).toBeVisible();

  await page.goto("/en/mess/activity?kind=mess");
  await expect(page.getByText(/imported .* from a sheet/)).toBeVisible();

  // Importing the same sheet again updates; nothing is counted twice.
  await page.goto("/en/mess/import");
  await page.getByLabel("Excel file (.xlsx)").setInputFiles({
    name: "november.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await handKeptSheet(),
  });
  await page.getByRole("button", { name: "Read the sheet" }).click();
  const again = page.getByRole("region", { name: /^Found / });
  await expect(again.getByLabel("“Karim”")).not.toHaveValue("skip"); // remembered
  await expect(
    again.getByText("Replaces 2 entries from an earlier import."),
  ).toBeVisible();
  await again.getByRole("button", { name: /^Import into / }).click();
  await expect(page).toHaveURL(/\/en\/money\?month=/);
  await expect(page.getByText("৳1,000").first()).toBeVisible();
});
