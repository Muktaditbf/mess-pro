// Features added from the user's November sheet.
import { expect, test } from "@playwright/test";
import { messWithTwo } from "./helpers";

test("half meals: a member asks for a half portion of tomorrow's dinner", async ({
  browser,
}) => {
  const { other } = await messWithTwo(browser);
  const card = () => other.getByRole("button", { name: /^Tomorrow.s Dinner/ });
  await card().click();
  await other.getByRole("radio", { name: "Half" }).click();
  await other.getByRole("button", { name: "Send for approval" }).click();
  await expect(card().getByText("Half", { exact: true })).toBeVisible();
  // Shown at once; saved in the background (the confirmation says when it's sent).
  await expect(
    other.getByText("Sent. A manager will approve it."),
  ).toBeVisible();
  await other.reload();
  await expect(card().getByText("Half", { exact: true })).toBeVisible();
});

test("custom bill shares must add up before saving, then show per person", async ({
  browser,
}) => {
  const { manager } = await messWithTwo(browser);
  await manager.goto("/en/add/bill");
  await manager.getByLabel("Bill type").selectOption({ label: "Rent" });
  await manager.getByLabel("Amount (৳)").fill("1000");
  await manager
    .getByRole("radio", { name: "Set each person's amount" })
    .check();
  await manager.getByLabel("Rafi Ahmed's share (৳)").fill("600");
  await manager.getByLabel("Karim Hossain's share (৳)").fill("300");
  await expect(manager.getByText("Still to share: ৳100")).toBeVisible();
  await expect(manager.getByRole("button", { name: "Save" })).toBeDisabled();
  await manager.getByLabel("Karim Hossain's share (৳)").fill("400");
  await expect(
    manager.getByText("The shares add up to the bill"),
  ).toBeVisible();
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(manager).toHaveURL(/\/en\/money\/bills$/);
  await expect(
    manager
      .getByRole("region", { name: "Bills", exact: true })
      .getByText("Set per person"),
  ).toBeVisible();

  await manager.goto("/en/money/balances");
  await expect(
    manager.getByRole("row", { name: /Karim Hossain/ }),
  ).toContainText("৳400");
  await expect(manager.getByRole("row", { name: /Rafi Ahmed/ })).toContainText(
    "৳600",
  );
});

test("who did the bazar is recorded and counted", async ({ browser }) => {
  const { manager } = await messWithTwo(browser);
  await manager.goto("/en/add/bazar");
  await manager.getByLabel("Amount (৳)").fill("410");
  await manager.getByLabel("What was bought").fill("lau, alu, peyaj");
  await manager.getByRole("checkbox", { name: "Karim Hossain" }).check();
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(manager).toHaveURL(/\/en\/money\/costs$/);
  await expect(
    manager.getByText(/Shopped by Rafi Ahmed, Karim Hossain/),
  ).toBeVisible();
  // Who did the bazar: one trip each, and no money amounts.
  const shoppers = manager.getByRole("region", { name: "Who did the bazar" });
  await expect(
    shoppers.getByRole("row", { name: /^Karim Hossain 1$/ }),
  ).toBeVisible();
  await expect(
    shoppers.getByRole("row", { name: /^Rafi Ahmed 1$/ }),
  ).toBeVisible();
  await expect(shoppers.getByText("৳")).toHaveCount(0);
});

test("useful numbers: the cook's number is saved with a WhatsApp link, and members can only look", async ({
  browser,
}) => {
  const { manager, other } = await messWithTwo(browser);
  await manager.goto("/en/mess");
  const numbers = manager.getByRole("region", { name: "Useful numbers" });
  await numbers.getByLabel("Whose number").fill("Khala");
  await numbers.getByLabel("Phone").fill("1711-000111");
  await numbers.getByRole("checkbox", { name: /This is our cook/ }).check();
  await numbers.getByRole("button", { name: "Add number" }).click();
  await expect(manager.getByText("Number added")).toBeVisible();
  await expect(
    numbers.getByRole("link", { name: "WhatsApp Khala" }),
  ).toHaveAttribute("href", "https://wa.me/8801711000111");

  // The Kitchen card: today's cooking count, tomorrow's (except on a month's last day, when tomorrow is next month).
  await other.goto("/en/today");
  const kitchen = other.getByRole("region", { name: "Kitchen" });
  await expect(kitchen.getByText("Cooking today")).toBeVisible();
  const dhaka = new Date(Date.now() + 6 * 3600_000);
  const lastDay =
    new Date(dhaka.getTime() + 86_400_000).getUTCMonth() !==
    dhaka.getUTCMonth();
  await expect(kitchen.getByText("Cooking tomorrow")).toHaveCount(
    lastDay ? 0 : 1,
  );
  // Money comes first: everyone's balances sit above the meal cards, and the dock's Meals opens the month sheet.
  const balances = other.getByRole("region", { name: "Everyone's balances" });
  await expect(balances.getByText("Karim Hossain")).toBeVisible();
  const balancesTop = (await balances.boundingBox())!.y;
  const mealsTop = (await other
    .getByRole("region", { name: "Your meals" })
    .boundingBox())!.y;
  expect(balancesTop).toBeLessThan(mealsTop);
  await expect(
    other.getByRole("link", { name: "Overview", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    other.getByRole("link", { name: "Meals", exact: true }),
  ).toHaveAttribute("href", "/en/meals/sheet");
  await expect(other.getByText("Send to cook")).toHaveCount(0);
  await expect(other.getByText("MUKTADI")).toBeVisible();
  // Members see the numbers but can't change them.
  await other.goto("/en/mess");
  await expect(
    other.getByRole("link", { name: "WhatsApp Khala" }),
  ).toHaveAttribute("href", "https://wa.me/8801711000111");
  await expect(other.getByRole("button", { name: "Remove Khala" })).toHaveCount(
    0,
  );
});

test("managers set the member order and it's used on the meal sheet", async ({
  browser,
}) => {
  const { manager } = await messWithTwo(browser);
  await manager.goto("/en/mess");
  await manager.getByRole("button", { name: "Change Karim Hossain" }).click();
  await manager.getByRole("button", { name: "Move up" }).click();
  await expect(manager.getByText("Order saved")).toBeVisible();
  await manager.keyboard.press("Escape");

  await manager.goto("/en/meals/sheet");
  const headers = manager
    .getByRole("region", { name: "Meal sheet" })
    .getByRole("columnheader");
  await expect(headers.nth(1)).toHaveText("Karim Hossain");
  await expect(headers.nth(2)).toHaveText("Rafi Ahmed");
});
