import { expect, test, type Page } from "@playwright/test";
import { signUpWithMess } from "./helpers";

// Design-review screenshots (not pixel gates). Run: npx playwright test screenshots --project=desktop
const sizes = [
  { name: "phone", width: 360, height: 800 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
];
const dir = "tests/e2e/screenshots";

async function shootAll(page: Page, paths: string[]) {
  for (const locale of ["en", "bn"]) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const size of sizes) {
        await page.setViewportSize(size);
        for (const path of paths) {
          await page.goto(`/${locale}${path}`);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          const name = path.slice(1).replace("/", "-") || "landing";
          await page.screenshot({
            path: `${dir}/${name}-${locale}-${scheme}-${size.name}.png`,
            fullPage: true,
          });
        }
      }
    }
  }
}

test("public pages", async ({ page }) => {
  test.setTimeout(120_000);
  await shootAll(page, ["", "/login"]);
});

test("signed-in pages", async ({ page }) => {
  test.setTimeout(400_000);
  await signUpWithMess(page);
  await shootAll(page, [
    "/today",
    "/meals",
    "/money",
    "/money/balances",
    "/money/math",
    "/money/statement",
    "/mess",
    "/mess/settings",
    "/mess/activity",
  ]);

  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/en/today");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add" })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/add-sheet-en-light-phone.png` });
});
