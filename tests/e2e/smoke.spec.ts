import { expect, test } from "@playwright/test";
import { uniqueEmail } from "./helpers";

test("landing loads in both languages without console errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on(
    "console",
    (m) =>
      m.type() === "error" && errors.push(`${m.text()} ${m.location().url}`),
  );
  page.on("pageerror", (e) => errors.push(e.message));

  for (const locale of ["bn", "en"]) {
    const response = await page.goto(`/${locale}`);
    expect(response?.ok()).toBe(true);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("root redirects to a language (from the browser, else Bangla)", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/(bn|en)$/);
});

test("signed-out visitors are sent to sign in and come back after", async ({
  page,
}) => {
  await page.goto("/en/mess");
  await expect(page).toHaveURL(/\/en\/login\?next=%2Fmess$/);
});

test("the landing preview tiles toggle", async ({ page }) => {
  await page.goto("/en");
  const dinner = page.getByRole("button", { name: /^Dinner Today/ });
  await expect(dinner).toHaveAttribute("aria-pressed", "false");
  await dinner.click();
  await expect(dinner).toHaveAttribute("aria-pressed", "true");
});

test("the emailed sign-in link also signs you in (same browser)", async ({
  page,
}) => {
  const email = uniqueEmail("link");
  await page.goto("/en/login?next=%2Fwelcome%2Fcreate");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByText(/You can also tap the link/)).toBeVisible();

  const mailpit = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
  let link: string | undefined;
  for (let i = 0; i < 40 && !link; i++) {
    const { messages } = (await (
      await fetch(
        `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
      )
    ).json()) as { messages: { ID: string }[] };
    if (messages[0]) {
      const { HTML } = (await (
        await fetch(`${mailpit}/api/v1/message/${messages[0].ID}`)
      ).json()) as { HTML: string };
      link = HTML.match(
        /href="([^"]+\/auth\/v1\/verify[^"]+)"/,
      )?.[1]?.replaceAll("&amp;", "&");
    }
    if (!link) await new Promise((r) => setTimeout(r, 250));
  }
  expect(link).toBeTruthy();
  await page.goto(link!);
  await expect(page).toHaveURL(/\/en\/welcome\/create$/);
});
