import { expect, test } from "@playwright/test";
import { signUpWithMess } from "./helpers";

// Locally there is no Google service account, so the app must say so instead of failing.
test("settings explain when Google Sheets isn't set up", async ({ page }) => {
  await signUpWithMess(page);
  await page.goto("/en/mess/settings");
  const section = page.getByRole("region", { name: "Google Sheet" });
  await expect(
    section.getByText("Google Sheets isn't set up on this server yet."),
  ).toBeVisible();
});

test("the sheet retry job refuses callers without the secret", async ({
  request,
}) => {
  const response = await request.post("/api/cron/sheets");
  expect([403, 503]).toContain(response.status());
});

test("the month-closing job refuses callers without the secret", async ({
  request,
}) => {
  const wrong = await request.post("/api/cron/close", {
    headers: { "x-cron-secret": "nope" },
  });
  expect([403, 503]).toContain(wrong.status());
});
