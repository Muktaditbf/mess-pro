import "server-only";
import { refresh } from "next/cache";
import { after } from "next/server";
import { getSession } from "@/lib/auth";
import { syncDirtyMonths } from "@/lib/sheets/sync";

/**
 * Call after a successful write in a Server Action: re-renders the page and, after the response
 * is sent, copies the change to the mess's Google Sheet. A sheet failure never affects the user.
 */
export async function changed() {
  refresh();
  const session = await getSession();
  const messId = session?.member?.messId;
  if (messId) {
    after(async () => {
      try {
        await syncDirtyMonths(messId);
      } catch (error) {
        console.error("Sheet sync after a change failed", error);
      }
    });
  }
}
