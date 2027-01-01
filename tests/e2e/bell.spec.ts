import { expect, test, type Page } from "@playwright/test";
import { admin, previousMonth } from "./admin";
import { messWithTwo, signIn, uniqueEmail } from "./helpers";

/** Opens the bell and presses the notification. */
async function press(page: Page, count: number, name: RegExp) {
  await page
    .getByRole("button", { name: `Notifications: ${count} waiting` })
    .click();
  await page.getByRole("link", { name }).click();
}
const quiet = (page: Page) =>
  expect(
    page.getByRole("button", { name: "Notifications", exact: true }),
  ).toBeVisible();

test("every notification leads to the place where it can be answered", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { manager, other } = await messWithTwo(browser);

  // A meal change. The member's own notification leads to it.
  await other.getByRole("button", { name: /^Tomorrow.s Dinner/ }).click();
  await other.getByRole("radio", { name: "Off" }).click();
  await other.getByRole("button", { name: "Send for approval" }).click();
  await expect(
    other.getByText("Sent. A manager will approve it."),
  ).toBeVisible();
  await press(other, 1, /1 Your meal changes/);
  await expect(other.getByRole("button", { name: "Take back" })).toBeInViewport(
    { ratio: 1 },
  );

  // The manager's: from the top of Overview itself, again after scrolling away, and from another page.
  const approve = manager.getByRole("button", {
    name: /^Approve Karim Hossain/,
  });
  await manager.goto("/en/today");
  await expect(approve).not.toBeInViewport();
  for (let i = 0; i < 2; i++) {
    await press(manager, 1, /1 Meal changes to approve/);
    await expect(approve).toBeInViewport({ ratio: 1 });
    await manager.evaluate(() => window.scrollTo(0, 0));
  }
  await manager.goto("/en/money");
  await press(manager, 1, /1 Meal changes to approve/);
  await expect(manager).toHaveURL(/\/en\/today#/);
  await expect(approve).toBeInViewport({ ratio: 1 });
  await approve.click();
  await quiet(manager); // the number goes as soon as it's answered

  // Bazar still waiting in last month: the links open that month, not the running one.
  await manager.goto("/en/mess");
  const code = (
    await manager
      .getByRole("region", { name: "Invite people" })
      .locator("p[aria-live]")
      .innerText()
  ).trim();
  const { data: me } = await admin
    .from("mess_members")
    .select("mess_id, messes!inner(invite_code)")
    .eq("messes.invite_code", code)
    .eq("display_name", "Karim Hossain")
    .single()
    .throwOnError();
  const prev = previousMonth();
  await admin
    .from("months")
    .insert({ mess_id: me.mess_id, year: prev.year, month: prev.month })
    .throwOnError();
  await other.goto("/en/add/bazar");
  await other.getByLabel("Amount (৳)").fill("450");
  await other.getByLabel("What was bought").fill("Old fish");
  await other.getByLabel("Date").fill(`${prev.key}-20`);
  await other.getByRole("button", { name: "Send for approval" }).click();
  await expect(other).toHaveURL(/\/en\/money\/costs/);
  await other.goto("/en/today");
  await press(other, 1, /1 Your bazar and deposits/);
  await expect(other).toHaveURL(
    new RegExp(`/en/money/costs\\?month=${prev.key}#`),
  );
  await expect(
    other.getByRole("button", { name: /^Change: .*Old fish/ }),
  ).toBeInViewport();
  await manager.goto("/en/today");
  await press(manager, 1, /1 Bazar and deposits to approve/);
  await expect(manager).toHaveURL(new RegExp(`/en/money\\?month=${prev.key}#`));
  const fish = manager.getByRole("button", { name: "Approve: Old fish" });
  await expect(fish).toBeInViewport({ ratio: 1 });
  await fish.click();
  await quiet(manager);

  // Someone asks to join.
  const guest = await (await browser.newContext()).newPage();
  await signIn(guest, uniqueEmail("guest"), `/join?code=${code}`);
  await guest.getByLabel("Your name in the mess").fill("Sifat Rahman");
  await guest.getByRole("button", { name: "Send request" }).click();
  await expect(guest.getByText(/^Request sent to/)).toBeVisible();
  await manager.goto("/en/money");
  await press(manager, 1, /1 People asking to join/);
  const letIn = manager.getByRole("button", { name: "Approve" });
  await expect(letIn).toBeInViewport({ ratio: 1 });
  await letIn.click();
  await quiet(manager);
});
