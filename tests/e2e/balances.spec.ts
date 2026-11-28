import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  admin,
  mealsChosenUpToToday,
  messIdByName,
  previousMonth,
} from "./admin";
import { messWithTwo, signUpWithMess } from "./helpers";

test("balances and the math page agree for a small month, and a settled member can leave", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { manager, other: member, email } = await messWithTwo(browser);
  mealsChosenUpToToday(email);

  // Both ate breakfast and dinner today (4 meals). ৳1,000 bazar from mess cash → rate ৳250 → ৳500 each.
  // Each deposited ৳500 → everyone is settled and the manager holds ৳0.
  await manager.goto("/en/add/bazar");
  await manager.getByLabel("Amount (৳)").fill("1000");
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(manager).toHaveURL(/\/en\/money\/costs$/);
  for (const name of ["Rafi Ahmed", "Karim Hossain"]) {
    await manager.goto("/en/add/deposit");
    await manager
      .getByLabel("Member", { exact: true })
      .selectOption({ label: name });
    await manager.getByLabel("Amount (৳)").fill("500");
    await manager.getByRole("button", { name: "Save" }).click();
    await expect(manager).toHaveURL(/\/en\/money\/deposits$/);
  }

  await manager.goto("/en/money/balances");
  const table = manager.getByRole("table");
  await expect(table.getByRole("row", { name: /Karim Hossain/ })).toContainText(
    "৳500",
  );
  await expect(table.getByRole("row", { name: /Karim Hossain/ })).toContainText(
    "all settled",
  );
  await expect(
    manager.getByText(
      "All balances add up to ৳0, the same as the cash with the manager.",
    ),
  ).toBeVisible();

  await manager.goto("/en/money/math");
  await expect(
    manager.getByText("Meal rate = bazar ৳1,000 ÷ 4 meals = ৳250"),
  ).toBeVisible();
  await expect(manager.getByText("They match.")).toBeVisible();

  // Karim is settled, so he can leave.
  await member.goto("/en/mess");
  await member.getByRole("button", { name: "Leave this mess" }).click();
  await member.getByRole("button", { name: "Leave the mess" }).click();
  await expect(
    member.getByText("Today is your last day in Nirala Mess"),
  ).toBeVisible();
});

test("someone who still owes can't leave", async ({ browser }) => {
  const { manager, other: member } = await messWithTwo(browser);
  await manager.goto("/en/add/bazar");
  await manager.getByLabel("Amount (৳)").fill("800");
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(manager).toHaveURL(/\/en\/money\/costs$/);

  await member.goto("/en/mess");
  await member.getByRole("button", { name: "Leave this mess" }).click();
  await member.getByRole("button", { name: "Leave the mess" }).click();
  await expect(
    member.getByText(
      "Your balance isn't ৳0 yet. Settle up with a manager first.",
    ),
  ).toBeVisible();
});

test("a manager closes a finished month and reopens it with a reason", async ({
  page,
}) => {
  const name = `Close test ${randomUUID().slice(0, 6)}`;
  await signUpWithMess(page, name);
  const prev = previousMonth();
  const { error } = await admin.from("months").insert({
    mess_id: await messIdByName(name),
    year: prev.year,
    month: prev.month,
  });
  expect(error).toBeNull();

  await page.goto(`/en/money?month=${prev.key}`);
  await page.getByRole("button", { name: /^Close / }).click();
  await page.getByRole("button", { name: "Close the month" }).click();
  await expect(page.getByText(/ is closed$/).first()).toBeVisible();
  await expect(page.getByText(/ is closed\.$/)).toBeVisible();

  await page.getByRole("button", { name: /^Reopen / }).click();
  await page.getByLabel("Reason").fill("Forgot the gas bill");
  await page.getByRole("button", { name: "Reopen", exact: true }).click();
  await expect(page.getByText(/ reopened$/)).toBeVisible();

  await page.goto("/en/mess/activity?kind=mess");
  await expect(
    page.getByText(/Rafi Ahmed reopened .*: Forgot the gas bill/),
  ).toBeVisible();
  await expect(page.getByText(/Rafi Ahmed closed /)).toBeVisible();
});
