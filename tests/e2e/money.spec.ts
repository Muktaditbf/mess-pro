import { expect, test } from "@playwright/test";
import { messWithTwo, signUpWithMess } from "./helpers";

// A valid 1×1 PNG, enough for the browser to resize and upload as a receipt.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

test("bazar, deposit and bill: members submit, managers approve, totals update", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { manager, other: member } = await messWithTwo(browser);

  // Member adds bazar from the + sheet, paid with their own money, with a receipt photo.
  await member.getByRole("button", { name: "Add", exact: true }).click();
  await member.getByRole("link", { name: /^Bazar/ }).click();
  await member.getByLabel("Amount (৳)").fill("১২৫০");
  await member.getByLabel("What was bought").fill("Rice and oil");
  await member
    .getByLabel("Whose money was used?")
    .selectOption({ label: "Karim Hossain's own money" });
  await member
    .locator('input[type="file"]')
    .setInputFiles({ name: "r.png", mimeType: "image/png", buffer: PNG });
  await member.getByRole("button", { name: "Send for approval" }).click();
  await expect(
    member.getByText("Saved. A manager will approve it."),
  ).toBeVisible();
  await expect(member).toHaveURL(/\/en\/money\/costs$/);
  const bazar = member.getByRole("region", { name: "Bazar", exact: true });
  await expect(bazar.getByText("Rice and oil")).toBeVisible();
  await expect(bazar.getByText("Waiting")).toBeVisible();
  await expect(bazar.getByRole("button", { name: "Receipt" })).toBeVisible();
  await expect(
    member.getByRole("region", { name: "Waiting for approval" }),
  ).toHaveCount(0);

  // Member adds a deposit by bKash.
  await member.goto("/en/add/deposit");
  await member.getByLabel("Amount (৳)").fill("3000");
  await member.getByLabel("How it was paid").selectOption("bkash");
  await member.getByLabel("Transaction ID (TrxID)").fill("9XK2L4");
  await member.getByRole("button", { name: "Send for approval" }).click();
  await expect(
    member.getByText("Saved. A manager will approve it."),
  ).toBeVisible();

  // Manager approves both.
  await manager.goto("/en/money");
  const approvals = manager.getByRole("region", {
    name: "Waiting for approval",
  });
  // Two things to approve: the bazar and the deposit. The bazar's own-money deposit isn't a third.
  await expect(approvals.getByRole("listitem")).toHaveCount(2);
  await approvals
    .getByRole("button", { name: "Approve: Rice and oil" })
    .click();
  await expect(manager.getByText("Approved").first()).toBeVisible();
  await approvals.getByRole("button", { name: /^Approve: Deposit/ }).click();
  await expect(approvals).toHaveCount(0);
  await expect(manager.getByText("৳1,250").first()).toBeVisible();
  // The own-money bazar became a deposit for Karim, labelled and not editable.
  await manager.goto("/en/money/deposits");
  await expect(manager.getByText("From bazar")).toBeVisible();

  // Manager adds a recurring rent bill and a refund.
  await manager.goto("/en/add/bill");
  await manager.getByLabel("Bill type").selectOption({ label: "Rent" });
  await manager.getByLabel("Amount (৳)").fill("10000");
  await manager.getByLabel("Add this bill every month").check();
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(manager).toHaveURL(/\/en\/money\/bills$/);
  const bills = manager.getByRole("region", { name: "Bills", exact: true });
  await expect(bills.getByText("Rent")).toBeVisible();
  await expect(bills.getByText("Every month")).toBeVisible();

  // Bills are collected separately (the default): the manager records Karim's rent share as received.
  const board = manager.getByRole("region", { name: "Bills: who has paid" });
  await board
    .getByRole("button", { name: /^Karim Hossain, Rent: .*not paid$/ })
    .click();
  await manager
    .getByRole("dialog")
    .getByRole("button", { name: /^Mark ৳.* as received$/ })
    .click();
  await expect(manager.getByText("Payment recorded")).toBeVisible();
  await expect(
    board.getByRole("button", { name: /^Karim Hossain, Rent: .*, paid$/ }),
  ).toBeVisible();

  await manager.goto("/en/add/deposit");
  await manager
    .getByLabel("Member", { exact: true })
    .selectOption({ label: "Karim Hossain" });
  await manager.getByRole("radio", { name: "Refund to the member" }).check();
  await manager.getByLabel("Amount (৳)").fill("500");
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(
    manager
      .getByRole("region", { name: "Deposits and refunds" })
      .getByText("Refund", { exact: true }),
  ).toBeVisible();

  // Manager changes the bazar amount; the activity log shows before and after.
  await manager.goto("/en/money/costs");
  await manager.getByRole("button", { name: /^Change: Rice and oil/ }).click();
  await manager.getByRole("dialog").getByLabel("Amount (৳)").fill("1300");
  await manager
    .getByRole("dialog")
    .getByRole("button", { name: "Save" })
    .click();
  await expect(
    manager
      .getByRole("region", { name: "Bazar", exact: true })
      .getByText("৳1,300"),
  ).toBeVisible();
  await manager.goto("/en/mess/activity?kind=money");
  await expect(manager.getByText(/from ৳1,250 to ৳1,300/)).toBeVisible();
  await expect(
    manager.getByText(/Rafi Ahmed approved bazar of ৳1,250/),
  ).toBeVisible();

  // The member can't change an approved entry any more.
  await member.goto("/en/money/costs");
  await expect(
    member.getByRole("button", { name: /^Change: Rice and oil/ }),
  ).toHaveCount(0);
});

test("managers assign bazar duty and it shows on Today", async ({
  browser,
}) => {
  const { manager, other: member } = await messWithTwo(browser);
  await manager.goto("/en/money/costs");
  const tomorrow = manager
    .getByRole("combobox", { name: /^Bazar duty on / })
    .nth(1);
  await tomorrow.selectOption({ label: "Karim Hossain" });
  await expect(manager.getByText("Bazar duty saved")).toBeVisible();
  await member.goto("/en/today");
  await expect(member.getByText(/^Next: Karim Hossain,/)).toBeVisible();
});

test("bill types can be added and removed in settings", async ({ page }) => {
  await signUpWithMess(page);
  await page.goto("/en/mess/settings");
  await page.getByLabel("Add a bill type").fill("Water");
  await page.getByRole("button", { name: "Add a bill type" }).click();
  await expect(page.getByText("Bill type added")).toBeVisible();
  await page.getByRole("button", { name: "Remove Water" }).click();
  await expect(page.getByText("Bill type removed")).toBeVisible();
});

test("members can't add bills", async ({ browser }) => {
  const { other } = await messWithTwo(browser);
  await other.goto("/en/add/bill");
  await expect(other.getByText("Only a manager can add bills.")).toBeVisible();
});
