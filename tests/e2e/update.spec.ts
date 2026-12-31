import { expect, test, type Page } from "@playwright/test";
import { messWithTwo, signUpWithMess } from "./helpers";

// The December 2026 update: hold to delete, undo, search and filters, approve all, drafts, double bills, the dock.

async function addBazar(page: Page, amount: string, note: string) {
  await page.goto("/en/add/bazar");
  await page.getByLabel("Amount (৳)").fill(amount);
  await page.getByLabel("What was bought").fill(note);
  await page
    .getByRole("button", { name: /^(Save|Send for approval)$/ })
    .click();
  await expect(page).toHaveURL(/\/en\/money\/costs$/);
}

test("a short press doesn't delete, a 2 second hold does, and Undo brings it back", async ({
  page,
}) => {
  await signUpWithMess(page);
  await addBazar(page, "750", "Fish");
  const list = page.getByRole("region", { name: "Bazar", exact: true });
  await list.getByRole("button", { name: /^Change: Fish/ }).click();
  const hold = page
    .getByRole("dialog")
    .getByRole("button", { name: "Hold to delete" });
  await hold.click({ delay: 600 });
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("Deleted")).toHaveCount(0);

  await hold.click({ delay: 2300 });
  await expect(page.getByText("Deleted")).toBeVisible();
  await expect(list.getByText("Fish")).toHaveCount(0);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Put back")).toBeVisible();
  await expect(list.getByText("Fish")).toBeVisible();
  await expect(list.getByText("৳750")).toBeVisible();
});

test("Delete also works by holding a key", async ({ page }) => {
  await signUpWithMess(page);
  await addBazar(page, "80", "Salt");
  await page.getByRole("button", { name: /^Change: Salt/ }).click();
  await page.getByRole("button", { name: "Hold to delete" }).focus();
  await page.keyboard.down("Enter");
  await expect(page.getByText("Deleted")).toBeVisible();
  await page.keyboard.up("Enter");
});

test("search and filters on Costs", async ({ page }) => {
  test.setTimeout(60_000);
  await signUpWithMess(page);
  for (const [amount, note] of [
    ["100", "Rice"],
    ["200", "Fish"],
    ["300", "Oil"],
    ["400", "Eggs"],
    ["500", "Onion"],
  ])
    await addBazar(page, amount, note);
  const list = page.getByRole("region", { name: "Bazar", exact: true });
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(5);
  const find = list.getByRole("searchbox");
  await find.fill("fis");
  await expect(rows).toHaveCount(1);
  await find.fill("৪০০");
  await expect(rows.getByText("Eggs")).toBeVisible();
  await find.fill("nothing like this");
  await expect(list.getByText("Nothing matches.")).toBeVisible();
  await list.getByRole("button", { name: "Show all" }).click();
  await expect(rows).toHaveCount(5);
  await list.getByRole("button", { name: "Own money" }).click();
  await expect(list.getByText("Nothing matches.")).toBeVisible();
  await list.getByRole("button", { name: "Mess cash" }).click();
  await expect(rows).toHaveCount(5);
});

test("Approve all, and Undo makes them wait again", async ({ browser }) => {
  test.setTimeout(90_000);
  const { manager, other } = await messWithTwo(browser);
  await addBazar(other, "100", "Rice");
  await addBazar(other, "200", "Fish");
  await manager.goto("/en/money");
  const approvals = manager.getByRole("region", {
    name: "Waiting for approval",
  });
  await expect(approvals.getByRole("listitem")).toHaveCount(2);
  await approvals.getByRole("button", { name: "Approve all" }).click();
  await expect(approvals).toHaveCount(0);
  await expect(manager.getByText("৳300").first()).toBeVisible();
  await manager.getByRole("button", { name: "Undo" }).click();
  await expect(approvals.getByRole("listitem")).toHaveCount(2);
});

test("a half-filled form is still there after coming back, until it is saved", async ({
  page,
}) => {
  await signUpWithMess(page);
  await page.goto("/en/add/bill");
  await page.getByLabel("Amount (৳)").fill("900");
  await page.getByLabel("Set each person's amount").check();
  await page.getByLabel("Rafi Ahmed's share (৳)").fill("900");
  await page.reload();
  await expect(page.getByText("We kept what you typed.")).toBeVisible();
  await expect(page.getByLabel("Amount (৳)")).toHaveValue("900");
  await expect(page.getByLabel("Rafi Ahmed's share (৳)")).toHaveValue("900");
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.getByLabel("Amount (৳)")).toHaveValue("");
  await page.reload();
  await expect(page.getByLabel("Amount (৳)")).toHaveValue("");
  await expect(page.getByText("We kept what you typed.")).toHaveCount(0);

  // Saving forgets it too; and the same bill again asks first.
  const save = page.getByRole("button", { name: "Save" });
  await page.getByLabel("Amount (৳)").fill("900");
  await save.click();
  await expect(page).toHaveURL(/\/en\/money\/bills$/);
  await page.goto("/en/add/bill");
  await expect(page.getByLabel("Amount (৳)")).toHaveValue("");
  await page.getByLabel("Amount (৳)").fill("900");
  await save.click();
  await expect(
    page.getByText("This month already has a bill of this type and amount."),
  ).toBeVisible();
  await save.click();
  await expect(page).toHaveURL(/\/en\/money\/bills$/);
});

test("the dock shows only the current page's name; removed themes fall back to Aurora", async ({
  page,
}) => {
  await signUpWithMess(page);
  const dock = page.getByRole("navigation", { name: "Main" });
  const name = (text: string) => dock.locator("span", { hasText: text });
  await expect(name("Overview")).toHaveCSS("opacity", "1");
  await expect(name("Money")).toHaveCSS("opacity", "0");
  await dock.getByRole("link", { name: "Money" }).click();
  await expect(page).toHaveURL(/\/en\/money$/);
  await expect(name("Money")).toHaveCSS("opacity", "1");
  await expect(name("Overview")).toHaveCSS("opacity", "0");

  await page.evaluate(() => {
    localStorage.setItem("mp-theme", "midnight");
    localStorage.setItem("mp-accent", "blue");
  });
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await expect(page.locator("html")).toHaveAttribute("data-accent", "blue");
});

test("sign-in cookies can't be read by the page", async ({ page }) => {
  await signUpWithMess(page);
  const cookies = (await page.context().cookies()).filter((c) =>
    c.name.startsWith("sb-"),
  );
  expect(cookies.length).toBeGreaterThan(0);
  expect(cookies.every((c) => c.httpOnly)).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("sb-");
});

test("a previous due starts someone's balance below zero, and 0 removes it", async ({
  page,
}) => {
  await signUpWithMess(page);
  await page.goto("/en/money/balances");
  await page.getByRole("link", { name: "Add a previous due" }).click();
  await expect(page.getByLabel("They owed money")).toBeChecked();
  await page.getByLabel("Amount (৳)").fill("500");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/en\/money\/balances\?month=/);
  const mine = page.getByRole("row", { name: /Rafi Ahmed/ });
  await expect(mine).toContainText("−৳500");
  await expect(mine).toContainText("owe");

  // 1000 paid in on top of the due: 500 left, on Deposits and as the balance.
  await page.goto("/en/add/deposit");
  await page.getByLabel("Amount (৳)").fill("1000");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/en\/money\/deposits$/);
  for (const name of [/^Rafi Ahmed/, /^Total/])
    await expect(
      page.getByRole("row", { name }).getByRole("cell").last(),
    ).toHaveText("৳500");
  await page.goto("/en/money/balances");
  await expect(mine).toContainText("+৳500");

  // What is saved shows again; the activity page tells everyone.
  await page.getByRole("link", { name: "Add a previous due" }).click();
  await expect(page.getByLabel("Amount (৳)")).toHaveValue("500");
  await page.getByLabel("Amount (৳)").fill("0");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/en\/money\/balances\?month=/);
  await expect(mine).toContainText("+৳1,000");
  await page.goto("/en/mess/activity");
  await expect(
    page.getByText("Rafi Ahmed set Rafi Ahmed's previous due to ৳500"),
  ).toBeVisible();
});
