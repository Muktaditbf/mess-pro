import { expect, test } from "@playwright/test";
import {
  latestCode,
  messWithTwo,
  signUpWithMess,
  uniqueEmail,
} from "./helpers";

// Visited pages are kept in the browser and open at once (staleTimes in next.config.ts). They must never hide a change.
test("a page opened again is instant, but shows what changed since", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { manager, other } = await messWithTwo(browser);
  const go = (name: string) =>
    manager
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name, exact: true })
      .click();
  const deposits = manager
    .locator("dl > div")
    .filter({ has: manager.getByText("Deposits", { exact: true }) })
    .locator("dd");

  await manager.goto("/en/today");
  await go("Money");
  await expect(deposits).toHaveText("৳0");
  await go("Overview");
  await expect(
    manager.getByRole("heading", { name: /balances/i }),
  ).toBeVisible();

  // Nothing changed: Money opens without asking the server for the page.
  let asked = 0;
  manager.on("request", (r) => {
    if (r.url().includes("/en/money") && r.headers()["rsc"]) asked++;
  });
  await manager.waitForTimeout(1000);
  asked = 0;
  await go("Money");
  await expect(deposits).toHaveText("৳0");
  await manager.waitForTimeout(500);
  expect(asked).toBe(0);

  // Someone else asks for something: the kept page catches up by itself.
  await go("Overview");
  await other.goto("/en/add/deposit");
  await other.getByLabel("Amount (৳)").fill("700");
  await other.getByRole("button", { name: "Send for approval" }).click();
  await expect(other).toHaveURL(/\/en\/money\/deposits$/);
  await go("Money");
  const approvals = manager.getByRole("region", {
    name: "Waiting for approval",
  });
  await expect(approvals.getByText("৳700")).toBeVisible();

  // Our own answer: every kept page has the new number straight away.
  await approvals.getByRole("button", { name: /^Approve: / }).click();
  await expect(deposits).toHaveText("৳700");
  await go("Overview");
  await expect(
    manager.getByRole("listitem").filter({ hasText: "Karim Hossain" }).first(),
  ).toContainText("+৳700");
});

test("the next person on the same phone never sees the last person's pages", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const dock = (name: string) =>
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name, exact: true })
      .click();
  await signUpWithMess(page, "First Mess", "Anik Roy");
  await dock("Money");
  await expect(
    page.getByText("First Mess").filter({ visible: true }).last(),
  ).toBeVisible();
  await dock("Mess");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/en$/);

  await expect(page.getByText(/First Mess|Anik Roy/)).toHaveCount(0); // not even hidden
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/login/);
  await page.goto("/en");

  await page.getByRole("link", { name: "Create your mess" }).click();
  const email = uniqueEmail("next");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("Mess name").fill("Second Mess");
  await page.getByLabel("Your name in the mess").fill("Tania Islam");
  await page.getByRole("button", { name: "Create mess" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Second Mess" }),
  ).toBeVisible();
  for (const name of ["Money", "Mess", "Overview"]) {
    await dock(name);
    await expect(
      page.getByText("Second Mess").filter({ visible: true }).last(),
    ).toBeVisible();
    await expect(page.getByText(/First Mess|Anik Roy/)).toHaveCount(0);
  }
});

test("the app opens straight on Overview, with the other pages already loaded", async ({
  page,
}) => {
  await signUpWithMess(page, "Fast Mess", "Anik Roy");
  const stops: string[] = [];
  page.on("response", (r) => {
    if (r.request().isNavigationRequest() && r.status() === 307)
      stops.push(r.url());
  });
  await page.goto("/"); // what the installed app opens
  await expect(page).toHaveURL(/\/(en|bn)\/today$/);
  expect(stops).toHaveLength(1);

  await page.goto("/en/today");
  await page.waitForLoadState("networkidle");
  await page.context().setOffline(true); // so only what is already in the browser can show
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Money", exact: true })
    .click();
  await expect(
    page.locator("dl").getByText("Deposits", { exact: true }),
  ).toBeVisible();
});
