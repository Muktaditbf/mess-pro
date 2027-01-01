import "server-only";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { getSession } from "@/lib/auth";
import { syncDirtyMonths } from "@/lib/sheets/sync";

/**
 * Shows the change everywhere in this person's browser: re-renders the page and drops every page it kept or loaded
 * early. (Next's refresh() leaves the early-loaded ones, with the old numbers. No data on the server has this tag.)
 */
export const refreshPages = () => updateTag("pages");

/**
 * Call after a successful write in a Server Action: re-renders the page and, after the response
 * is sent, copies the change to the mess's Google Sheet. A sheet failure never affects the user.
 */
export async function changed() {
  refreshPages();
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
