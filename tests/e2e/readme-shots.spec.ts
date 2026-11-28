// README screenshots and the demo GIF, from the made-up "Nirala Mess" (npm run seed && npm run demo:month).
// Local only: npx playwright test readme-shots --project=desktop
import { expect, test, type Browser, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const dir = "docs/screenshots";
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

async function session(
  browser: Browser,
  size: { width: number; height: number },
  scheme: "light" | "dark",
  video?: string,
) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 2,
    colorScheme: scheme,
    ...(video ? { recordVideo: { dir: video, size } } : {}),
  });
  const page = await context.newPage();
  await signIn(page, "rafi@demo.local");
  await expect(page).toHaveURL(/\/en\/today$/);
  return page;
}

async function shot(page: Page, path: string, name: string, full = false) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: full });
}

test("README screenshots", async ({ browser }) => {
  test.setTimeout(240_000);
  const light = await session(browser, phone, "light");
  await shot(light, "/en/today", "today-phone-light");
  await shot(light, "/bn/today", "today-phone-bn");
  await light.goto("/en/today");
  await light.getByRole("button", { name: /^Tomorrow.s Dinner/ }).click();
  await light.waitForTimeout(600);
  await light.screenshot({ path: `${dir}/meal-sheet-phone.png` });
  await shot(light, "/en/money/math", "math-phone");

  const dark = await session(browser, phone, "dark");
  await shot(dark, "/en/today", "today-phone-dark");
  await shot(dark, "/en/money/balances", "balances-phone-dark");

  const wide = await session(browser, desktop, "light");
  await shot(wide, "/en/today", "today-desktop");
  await shot(wide, "/en/meals/sheet", "meal-sheet-desktop");
  await shot(wide, "/en/money/deposits", "deposits-desktop");
  await shot(wide, "/en/money/statement", "statement-desktop");

  // The landing page as a visitor sees it (signed-in people go straight to Today).
  const visitor = await (
    await browser.newContext({
      viewport: desktop,
      deviceScaleFactor: 2,
      colorScheme: "light",
    })
  ).newPage();
  await shot(visitor, "/en", "landing-desktop");

  const wideDark = await session(browser, desktop, "dark");
  await shot(wideDark, "/en/money/balances", "balances-desktop-dark");
});

test("demo GIF: turning tomorrow's dinner off", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await session(
    browser,
    phone,
    "light",
    "test-results/demo-video",
  );
  await page.goto("/en/today");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: /^Tomorrow.s Dinner/ }).click();
  await page.waitForTimeout(900);
  await page.getByRole("radio", { name: "Off" }).click();
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(1800);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(1600);
  await page.context().close(); // writes the video
});
