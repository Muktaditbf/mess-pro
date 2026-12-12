import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { messWithTwo, signIn, signUpWithMess } from "./helpers";

async function expectAccessible(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const problems = results.violations.map(
    (v) => `${label}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`,
  );
  expect(problems).toEqual([]);
}

test("public pages pass automated accessibility checks in both themes", async ({
  page,
}) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const path of ["/en", "/bn", "/en/login"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectAccessible(page, `${scheme} ${path}`);
    }
  }
});

test("signed-in pages pass automated accessibility checks in both themes", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { manager } = await messWithTwo(browser);
  await manager.goto("/en/add/bazar");
  await manager.getByLabel("Amount (৳)").fill("500");
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(manager).toHaveURL(/\/en\/money\/costs$/);
  for (const scheme of ["light", "dark"] as const) {
    await manager.emulateMedia({ colorScheme: scheme });
    for (const path of [
      "/en/today",
      "/en/meals",
      "/en/meals/sheet",
      "/en/money",
      "/en/money/deposits",
      "/en/money/costs",
      "/en/money/bills",
      "/en/money/balances",
      "/en/money/math",
      "/en/money/statement",
      "/en/mess",
      "/en/mess/settings",
      "/en/mess/activity",
      "/en/mess/import",
      "/en/add/deposit",
    ]) {
      await manager.goto(path);
      await expect(manager.getByRole("heading", { level: 1 })).toBeVisible();
      await expectAccessible(manager, `${scheme} ${path}`);
    }
  }
});

test("Ctrl+K opens the search and jumps to a page", async ({ page }, info) => {
  test.skip(
    info.project.name !== "desktop",
    "keyboard shortcut is for laptops",
  );
  await signUpWithMess(page);
  // Opening once by click proves the page is interactive; then the shortcut toggles it.
  await page.getByRole("button", { name: "Search (Ctrl+K)" }).click();
  await expect(page.getByPlaceholder("Search pages and actions")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Search pages and actions").fill("math");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/en\/money\/math$/);
});

test("a settled member can delete their account", async ({ browser }) => {
  const { other } = await messWithTwo(browser);
  await other.goto("/en/mess");
  await other.getByRole("button", { name: "Delete my account" }).click();
  await other
    .getByRole("dialog")
    .getByRole("button", { name: "Delete my account" })
    .click();
  await expect(other).toHaveURL(/\/en$/);
  await other.goto("/en/today");
  await expect(other).toHaveURL(/\/en\/login/);
});

test("only super admins can open the admin page", async ({ page, browser }) => {
  await signUpWithMess(page);
  // The page streams, so a refused visitor gets the not-found screen (status can't change mid-stream).
  await page.goto("/en/admin");
  await expect(page.getByRole("heading", { name: "Super admin" })).toHaveCount(
    0,
  );

  const owner = await (await browser.newContext()).newPage();
  await signIn(owner, "superadmin@test.local", "/admin");
  await expect(
    owner.getByRole("heading", { name: "Super admin" }),
  ).toBeVisible();
  await expect(
    owner.getByRole("button", { name: /Disable|Enable/ }).first(),
  ).toBeVisible();
});

test("security headers are sent", async ({ request }) => {
  const response = await request.get("/en");
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("no page scrolls sideways on a small phone, even with six people", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "phone", "phone layout only");
  test.setTimeout(120_000);
  await signUpWithMess(page);
  await page.goto("/en/mess");
  const add = page.getByRole("region", { name: "Add someone without a phone" });
  for (const name of [
    "Sajed Uddin",
    "Rakib Hasan",
    "Tanveer Rahman",
    "Nabil Ali",
    "Adv Habib Alam",
  ]) {
    await add.getByLabel("Name").fill(name);
    await add.getByRole("button", { name: "Add member" }).click();
    await expect(page.getByText(`${name} added`)).toBeVisible();
  }
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of [
    "/en/today",
    "/en/meals",
    "/en/meals/sheet",
    "/en/money",
    "/en/money/deposits",
    "/en/money/costs",
    "/en/money/bills",
    "/en/money/balances",
    "/en/money/statement",
    "/en/money/math",
    "/en/mess",
    "/en/mess/activity",
    "/en/mess/import",
    "/en/mess/settings",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const width = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    expect(width[0], path).toBeLessThanOrEqual(width[1]);
  }
});

test("every accent colour keeps text readable in both themes, and the choice is remembered", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { manager } = await messWithTwo(browser);
  for (const scheme of ["light", "dark"] as const) {
    await manager.emulateMedia({ colorScheme: scheme });
    for (const accent of ["green", "blue", "orange", "mint"]) {
      await manager.goto("/en/today");
      await manager.evaluate(
        (a) => document.documentElement.setAttribute("data-accent", a),
        accent,
      );
      await expect(manager.getByRole("heading", { level: 1 })).toBeVisible();
      await expectAccessible(manager, `${scheme} ${accent} /en/today`);
      await manager.goto("/en/money/balances");
      await manager.evaluate(
        (a) => document.documentElement.setAttribute("data-accent", a),
        accent,
      );
      await expectAccessible(manager, `${scheme} ${accent} balances`);
    }
  }

  // The theme presets bring their own colours (and set light or dark themselves).
  for (const [theme, scheme] of [
    ["pearl", "light"],
    ["emerald", "light"],
    ["midnight", "dark"],
  ] as const) {
    await manager.emulateMedia({ colorScheme: scheme });
    for (const path of ["/en/today", "/en/money/balances", "/en/meals/sheet"]) {
      await manager.goto(path);
      await manager.evaluate((t) => {
        document.documentElement.setAttribute("data-theme", t);
        document.documentElement.removeAttribute("data-accent");
      }, theme);
      await expect(manager.getByRole("heading", { level: 1 })).toBeVisible();
      await expectAccessible(manager, `${theme} ${path}`);
    }
  }

  // Choosing from the Appearance menu sticks across pages and reloads.
  await manager.emulateMedia({ colorScheme: "light" });
  await manager.goto("/en/today");
  const menu = manager.getByRole("button", { name: "Appearance" });
  await menu.click();
  await manager.getByRole("radio", { name: "Blue" }).click();
  await expect(manager.locator("html")).toHaveAttribute("data-accent", "blue");
  await manager.goto("/en/meals");
  await expect(manager.locator("html")).toHaveAttribute("data-accent", "blue");
  await menu.click();
  await manager.getByRole("radio", { name: "Midnight Gold" }).click();
  await expect(manager.locator("html")).toHaveAttribute(
    "data-theme",
    "midnight",
  );
  await expect(manager.locator("html")).toHaveClass(/dark/);
  await manager.reload();
  await expect(manager.locator("html")).toHaveAttribute(
    "data-theme",
    "midnight",
  );
  await expect(manager.locator("html")).not.toHaveAttribute("data-accent");
  await menu.click();
  await manager.getByRole("radio", { name: "Aurora" }).click();
  await expect(manager.locator("html")).not.toHaveAttribute("data-theme");
  await expect(manager.locator("html")).toHaveAttribute("data-accent", "blue");
});
