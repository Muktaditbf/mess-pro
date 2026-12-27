import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { fadeDone, messWithTwo } from "./helpers";

test("guest view: people with the code see the month without an account; turning it off locks them out", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { manager, other } = await messWithTwo(browser);

  // Only managers get the switch.
  await other.goto("/en/mess");
  await expect(other.getByRole("region", { name: "Guest view" })).toHaveCount(
    0,
  );

  await manager.goto("/en/mess");
  const card = manager.getByRole("region", { name: "Guest view" });
  await card.getByRole("button", { name: "Turn on guest view" }).click();
  await expect(manager.getByText("Guest view is on")).toBeVisible();
  const code = (await card.locator("p[aria-live]").innerText()).trim();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);

  // Someone with no account types it (lower case, with a space) on the sign-in page's link.
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/en/login");
  await guest.getByRole("link", { name: /Got a guest view code/ }).click();
  await guest
    .getByLabel("Guest view code")
    .fill(`${code.slice(0, 5).toLowerCase()} ${code.slice(5)}`);
  await guest.getByRole("button", { name: "Open" }).click();
  await expect(guest).toHaveURL(new RegExp(`/en/view\\?code=`));
  await expect(
    guest.getByRole("heading", { level: 1, name: "Nirala Mess" }),
  ).toBeVisible();
  await expect(
    guest.getByText(/you can look, not change anything/),
  ).toBeVisible();
  await expect(
    guest.getByRole("heading", { name: "Meal sheet" }),
  ).toBeVisible();
  await expect(
    guest.getByRole("rowheader", { name: "Karim Hossain" }).first(),
  ).toBeVisible();
  await expect(guest.getByRole("columnheader", { name: /TrxID/ })).toHaveCount(
    0,
  );
  for (const scheme of ["light", "dark"] as const) {
    await guest.emulateMedia({ colorScheme: scheme });
    await fadeDone(guest);
    const results = await new AxeBuilder({ page: guest })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      results.violations.map((v) => `${scheme}: ${v.id} ${v.nodes[0]?.target}`),
    ).toEqual([]);
  }

  // A wrong code gets a clear message, not someone else's mess.
  await guest.goto("/en/view?code=ABCDEFGHJK");
  await expect(
    guest.getByRole("heading", { name: "Code not found" }),
  ).toBeVisible();

  // Turned off: the old link stops working.
  await manager.goto("/en/mess");
  await card.getByRole("button", { name: "Turn off" }).click();
  await expect(manager.getByText(/Guest view is off/)).toBeVisible();
  await guest.goto(`/en/view?code=${code}`);
  await expect(
    guest.getByRole("heading", { name: "Code not found" }),
  ).toBeVisible();
});
