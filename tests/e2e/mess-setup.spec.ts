import { expect, test } from "@playwright/test";
import { messWithTwo, signIn, signUpWithMess, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

test("create a mess, invite someone, approve them", async ({ browser }) => {
  const managerPage = await (await browser.newContext()).newPage();
  await signUpWithMess(managerPage, "Nirala Mess", "Rafi Ahmed");

  await managerPage.goto("/en/mess");
  const code = (
    await managerPage
      .getByRole("region", { name: "Invite people" })
      .locator("p[aria-live]")
      .innerText()
  ).trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);

  // A new person follows the invite link, signs in and asks to join.
  const memberPage = await (await browser.newContext()).newPage();
  await signIn(memberPage, uniqueEmail("member"), `/join?code=${code}`);
  await expect(memberPage).toHaveURL(new RegExp(`/en/join\\?code=${code}$`));
  await memberPage.getByLabel("Your name in the mess").fill("Karim Hossain");
  await memberPage.getByRole("button", { name: "Send request" }).click();
  await expect(
    memberPage.getByText("Request sent to Nirala Mess."),
  ).toBeVisible();

  // Until approved they wait on the welcome page and can't open Today.
  await memberPage.goto("/en/today");
  await expect(memberPage).toHaveURL(/\/en\/welcome$/);
  await expect(
    memberPage.getByText("Waiting for Nirala Mess to let you in."),
  ).toBeVisible();

  // The manager's bell counts the request and leads to the Mess page.
  await managerPage.goto("/en/today");
  await managerPage
    .getByRole("button", { name: "Notifications: 1 waiting" })
    .click();
  await managerPage
    .getByRole("link", { name: /1 People asking to join/ })
    .click();
  await expect(managerPage).toHaveURL(/\/en\/mess#/);

  // The manager approves.
  await managerPage.getByRole("button", { name: "Approve" }).click();
  await expect(
    managerPage.getByText("Karim Hossain joined the mess"),
  ).toBeVisible();
  await expect(
    managerPage
      .getByRole("region", { name: "Members" })
      .getByText("Karim Hossain"),
  ).toBeVisible();

  // Taps the logo on the welcome page they were left on: it must not remember "no mess yet".
  await memberPage.getByRole("link", { name: "Mess Pro" }).click();
  await expect(
    memberPage.getByRole("heading", { level: 1, name: "Nirala Mess" }),
  ).toBeVisible();

  // Members don't see manager tools.
  await memberPage.goto("/en/mess");
  await expect(
    memberPage.getByRole("region", { name: "Invite people" }),
  ).toHaveCount(0);
});

test("a manager adds someone without a phone and changes settings", async ({
  page,
}) => {
  await signUpWithMess(page);
  await page.goto("/en/mess");
  const offline = page.getByRole("region", {
    name: "Add someone without a phone",
  });
  await offline.getByLabel("Name").fill("Uncle Jalal");
  await offline.getByRole("button", { name: "Add member" }).click();
  await expect(page.getByText("Uncle Jalal added")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Members" }).getByText("No phone"),
  ).toBeVisible();

  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByLabel("Dinner locks the same day at").fill("16:30");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Dinner locks the same day at")).toHaveValue(
    "16:30",
  );
});

test("a manager can't step down while they're the only manager", async ({
  page,
}) => {
  await signUpWithMess(page);
  await page.goto("/en/mess");
  await page.getByRole("button", { name: "Change Rafi Ahmed" }).click();
  await page.getByRole("button", { name: "Remove as manager" }).click();
  await expect(
    page.getByText(
      "Make someone else a manager first. A mess always needs one.",
    ),
  ).toBeVisible();
});

test("a wrong invite code shows a clear error", async ({ page }) => {
  await signIn(page, uniqueEmail("lost"), "/join");
  await page.getByLabel("Mess code").fill("ZZZZZZ");
  await page.getByLabel("Your name in the mess").fill("Lost Person");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(
    page.getByText(
      "That code doesn't match any mess. Check it with your manager.",
    ),
  ).toBeVisible();
});

test("a manager removes a member who has nothing recorded", async ({
  browser,
}) => {
  const { manager } = await messWithTwo(browser);
  await manager.goto("/en/mess");
  await manager.getByRole("button", { name: "Change Karim Hossain" }).click();
  manager.once("dialog", (d) => d.accept());
  await manager.getByRole("button", { name: "Remove from mess" }).click();
  await expect(manager.getByText("Karim Hossain removed")).toBeVisible();
});
