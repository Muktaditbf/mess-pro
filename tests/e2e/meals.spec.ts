import { expect, test } from "@playwright/test";
import { messWithTwo, signUpWithMess } from "./helpers";

test("someone added by email joins as manager the moment they sign in", async ({
  browser,
}) => {
  const { other } = await messWithTwo(browser, "manager");
  await other.goto("/en/mess");
  await expect(
    other.getByRole("region", { name: "Invite people" }),
  ).toBeVisible(); // manager tools
});

test("a member asks to switch tomorrow's dinner off; it changes once a manager approves", async ({
  browser,
}) => {
  const { manager, other } = await messWithTwo(browser);
  // Tomorrow's dinner is always open (it locks at the dinner cutoff tomorrow), whatever time the test runs.
  const card = () => other.getByRole("button", { name: /^Tomorrow.s Dinner/ });
  await expect(card().getByText("On", { exact: true })).toBeVisible();
  await card().click();
  await other.getByRole("radio", { name: "Off" }).click();
  await other.getByRole("button", { name: "Send for approval" }).click();
  await expect(
    other.getByText("Sent. A manager will approve it."),
  ).toBeVisible();
  // The card shows what was asked, marked as waiting, also after a reload.
  await other.reload();
  await expect(card().getByText("Off", { exact: true })).toBeVisible();
  await expect(
    card().getByText("Waiting for a manager to approve"),
  ).toBeVisible();

  // The manager approves it on Today.
  await manager.goto("/en/today");
  const requests = manager.getByRole("region", {
    name: "Meal changes to approve",
  });
  await requests
    .getByRole("button", { name: /^Approve Karim Hossain/ })
    .click();
  await expect(manager.getByText("Approved", { exact: true })).toBeVisible();
  await expect(requests).toHaveCount(0);

  await other.reload();
  await expect(card().getByText("Off", { exact: true })).toBeVisible();
  await expect(other.getByText("Waiting for a manager to approve")).toHaveCount(
    0,
  );

  // The WhatsApp button carries the update in the mess's format.
  const [popup] = await Promise.all([
    other.waitForEvent("popup"),
    other.getByRole("button", { name: "Send on WhatsApp" }).click(),
  ]);
  const text = new URL(popup.url()).searchParams.get("text") ?? "";
  expect(text).toContain("*Meal Update*");
  expect(text).toContain("👤 Karim Hossain");
  expect(text).toContain("🌙 Dinner Off");
  await popup.close();

  await other.goto("/en/mess/activity");
  await expect(
    other.getByText(/Rafi Ahmed approved Karim Hossain’s meal change for/),
  ).toBeVisible();
  await expect(
    other.getByText("Karim Hossain signed in").first(),
  ).toBeVisible();
});

test("the meal sheet shows everyone's meals and totals; managers can change any day", async ({
  browser,
}) => {
  const { manager, other } = await messWithTwo(browser);
  await manager.goto("/en/meals/sheet");
  const sheet = manager.getByRole("region", { name: "Meal sheet" });
  await expect(
    sheet.getByRole("columnheader", { name: "Karim Hossain" }),
  ).toBeVisible();

  // Today's breakfast is locked for members, but the manager can turn it off.
  const totalBefore = Number(
    await sheet.locator("tfoot td").last().innerText(),
  );
  await sheet
    .getByRole("button", { name: /^Karim Hossain, .*breakfast on/ })
    .first()
    .click();
  // Rapid on/off taps change the tile at once but send one save, for the last choice (26 Nov 2026).
  const saves: string[] = [];
  manager.on("request", (r) => {
    if (r.method() === "POST" && r.headers()["next-action"])
      saves.push(r.url());
  });
  const tile = manager.getByRole("button", { name: /^Breakfast / });
  for (let i = 0; i < 5; i++) await tile.click(); // on → off → on → off → on → off
  await expect(tile).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => saves.length, { timeout: 5_000 }).toBe(1);
  await manager.waitForTimeout(1_500);
  expect(saves).toHaveLength(1);
  await manager.keyboard.press("Escape");
  await expect(sheet.locator("tfoot td").last()).toHaveText(
    String(totalBefore - 1),
  );

  // Members can't change other people's days.
  await other.goto("/en/meals/sheet");
  const theirSheet = other.getByRole("region", { name: "Meal sheet" });
  await expect(
    theirSheet.getByRole("button", { name: /^Rafi Ahmed, / }),
  ).toHaveCount(0);

  // "By person" view shows one person's days and total.
  await other.getByRole("button", { name: "By person" }).click();
  await expect(other.getByLabel("Person")).toHaveValue(/.+/);
});

test("going away turns off future meals", async ({ page }) => {
  await signUpWithMess(page);
  await page.goto("/en/meals");
  const inTwoDays = new Date(Date.now() + 6 * 3_600_000 + 2 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await page.getByLabel("From", { exact: true }).fill(inTwoDays);
  await page.getByLabel("To", { exact: true }).fill(inTwoDays);
  await page.getByRole("button", { name: "Turn meals off" }).click();
  await expect(page.getByText("Meals turned off for those days")).toBeVisible();
});

test("regular meals can be switched off", async ({ page }) => {
  await signUpWithMess(page);
  await page.goto("/en/meals");
  const breakfast = page.getByRole("switch", { name: /Breakfast/ });
  await expect(breakfast).toHaveAttribute("aria-checked", "true");
  await breakfast.click();
  await expect(page.getByText("Regular meals saved")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("switch", { name: /Breakfast/ })).toHaveAttribute(
    "aria-checked",
    "false",
  );
});

test("Send on WhatsApp copies the meal update and opens the mess's group link", async ({
  browser,
}) => {
  const { manager } = await messWithTwo(browser);
  const group = "https://chat.whatsapp.com/AbCdEfGh123?s=cl&p=a&iam=2";
  await manager.goto("/en/mess/settings");
  await manager.getByLabel("WhatsApp group link").fill(group);
  await manager
    .getByRole("button", { name: "Save", exact: true })
    .first()
    .click();
  await expect(manager.getByText("Settings saved")).toBeVisible();

  await manager
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"]);
  // Don't load WhatsApp itself in tests.
  await manager
    .context()
    .route("https://chat.whatsapp.com/**", (r) => r.fulfill({ body: "group" }));
  await manager.goto("/en/today");
  const [popup] = await Promise.all([
    manager.waitForEvent("popup"),
    manager.getByRole("button", { name: "Send on WhatsApp" }).click(),
  ]);
  await popup.waitForURL(/chat\.whatsapp\.com/);
  expect(popup.url()).toBe(group);
  await expect(
    manager.getByText("Message copied. Paste it in the group and send."),
  ).toBeVisible();
  const copied = await manager.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("*Meal Update*");
  expect(copied).toContain("👤 Rafi Ahmed");
});
