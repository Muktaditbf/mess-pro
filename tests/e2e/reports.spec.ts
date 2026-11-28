import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import {
  admin,
  mealsChosenUpToToday,
  messIdByName,
  previousMonth,
} from "./admin";
import { messWithTwo, signUpWithMess } from "./helpers";

test("monthly statement, per-person statement, WhatsApp text and Excel download", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { manager, email } = await messWithTwo(browser);
  mealsChosenUpToToday(email);
  await manager.goto("/en/add/bazar");
  await manager.getByLabel("Amount (৳)").fill("1000");
  await manager.getByLabel("What was bought").fill("Fish");
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(manager).toHaveURL(/\/en\/money\/costs$/);

  await manager.getByRole("link", { name: "Statement", exact: true }).click();
  await expect(manager.getByText("Meal rate: ৳250")).toBeVisible();
  await expect(manager.getByText(/: ৳1,000, Fish$/)).toBeVisible();

  const share = manager.getByRole("link", { name: "Share on WhatsApp" });
  const href = decodeURIComponent((await share.getAttribute("href")) ?? "");
  expect(href).toContain("Nirala Mess");
  expect(href).toContain("Karim Hossain: −৳500 owes");

  const [download] = await Promise.all([
    manager.waitForEvent("download"),
    manager.getByRole("link", { name: "Download Excel" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^mess-pro-\d{4}-\d{2}\.xlsx$/);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(await download.path());
  // Tabs: "Our sheet" (the mess-sheet layout), then the detailed month.
  expect(book.worksheets.map((w) => w.name)[0]).toBe("Our sheet");
  const detailed = book.worksheets.find((w) => /^\d{4}-\d{2}$/.test(w.name))!;
  const values = detailed.getSheetValues().flat().map(String);
  expect(values).toContain("Meal sheet");
  expect(values).toContain("Karim Hossain");
  expect(values).toContain("Fish");

  await manager.getByRole("link", { name: "Karim Hossain" }).click();
  await expect(
    manager.getByRole("heading", { name: "Karim Hossain's statement" }),
  ).toBeVisible();
  await expect(manager.getByText(/= −৳500 owes/)).toBeVisible();
});

test("a closed month's statement carries the stamp", async ({ page }) => {
  const name = `Stamp test ${randomUUID().slice(0, 6)}`;
  await signUpWithMess(page, name);
  const prev = previousMonth();
  await admin.from("months").insert({
    mess_id: await messIdByName(name),
    year: prev.year,
    month: prev.month,
  });
  await page.goto(`/en/money?month=${prev.key}`);
  await page.getByRole("button", { name: /^Close / }).click();
  await page.getByRole("button", { name: "Close the month" }).click();
  await expect(page.getByText(/ is closed\.$/)).toBeVisible();

  await page.goto(`/en/money/statement?month=${prev.key}`);
  await expect(page.locator(".stamp")).toContainText("হিসাব বন্ধ");
});
