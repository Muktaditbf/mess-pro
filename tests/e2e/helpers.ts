import { randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";

// Local Supabase sends sign-in emails to Mailpit; read the 6-digit code from its API.
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export function uniqueEmail(name: string) {
  return `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@test.local`;
}

export async function latestCode(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    );
    const { messages } = (await search.json()) as {
      messages: { ID: string }[];
    };
    if (messages.length > 0) {
      const message = await fetch(
        `${MAILPIT}/api/v1/message/${messages[0].ID}`,
      );
      const { Text, HTML } = (await message.json()) as {
        Text: string;
        HTML: string;
      };
      const code = `${Text} ${HTML}`.match(/\b(\d{6})\b/)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No sign-in code arrived for ${email}`);
}

/** Signs in through the real email-code flow. Starts from the login page (optionally with ?next=). */
export async function signIn(page: Page, email: string, next?: string) {
  await page.goto(
    `/en/login${next ? `?next=${encodeURIComponent(next)}` : ""}`,
  );
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(
    page.getByText(`We sent a code to ${email}.`, { exact: false }),
  ).toBeVisible();
  await page.getByLabel("6-digit code").fill(await latestCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** New user who creates a mess and lands on Today. */
export async function signUpWithMess(
  page: Page,
  messName = "Nirala Mess",
  displayName = "Rafi Ahmed",
) {
  await signIn(page, uniqueEmail("manager"), "/welcome/create");
  await page.getByLabel("Mess name").fill(messName);
  await page.getByLabel("Your name in the mess").fill(displayName);
  await page.getByRole("button", { name: "Create mess" }).click();
  await expect(page).toHaveURL(/\/en\/today$/);
  await expect(
    page.getByRole("heading", { level: 1, name: messName }),
  ).toBeVisible();
}

/** A manager's mess plus a second person added by email (role as given), both signed in. */
export async function messWithTwo(
  browser: Browser,
  role: "member" | "manager" = "member",
) {
  const manager = await (await browser.newContext()).newPage();
  await signUpWithMess(manager, "Nirala Mess", "Rafi Ahmed");
  const email = uniqueEmail("karim");
  await manager.goto("/en/mess");
  const invite = manager.getByRole("region", { name: "Add by email" });
  await invite.getByLabel("Email").fill(email);
  await invite.getByLabel("Name").fill("Karim Hossain");
  await invite
    .getByRole("radio", { name: role === "manager" ? "Manager" : "Member" })
    .check();
  await invite.getByRole("button", { name: "Add to mess" }).click();
  await expect(
    manager.getByText(`${email} will join when they sign in`),
  ).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await signIn(other, email);
  await expect(
    other.getByRole("heading", { level: 1, name: "Nirala Mess" }),
  ).toBeVisible();
  return { manager, other, email };
}

/** Pages fade in: wait until that's over before judging colours. */
export async function fadeDone(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (a) =>
            a.timeline === document.timeline &&
            a.effect?.getComputedTiming().endTime !== Infinity,
        )
        .map((a) => a.finished.catch(() => {})),
    ),
  );
}
