import "server-only";
import { errorKey, fail, ok, type ActionResult } from "@/lib/errors";
import { googleSheetsApi } from "@/lib/sheets/google";
import { syncMonth } from "@/lib/sheets/sync";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Connects the mess's Google Sheet and fills every open month. The first sync doubles as the access test: if it
 * fails, the sheet is disconnected again.
 */
export async function connectNow(
  messId: string,
  userId: string,
  sheetId: string,
): Promise<ActionResult> {
  const api = googleSheetsApi();
  if (!api) return fail("sheets_not_configured");
  const admin = createAdminClient();
  const { error } = await admin.rpc("set_mess_sheet", {
    p_mess_id: messId,
    p_actor: userId,
    p_sheet_id: sheetId,
  });
  if (error) return fail(errorKey(error));
  const { data: months } = await admin
    .from("months")
    .select("id")
    .eq("mess_id", messId)
    .eq("status", "open");
  for (const month of months ?? []) {
    const result = await syncMonth(month.id, api);
    if (result === "no_access" || result === "error") {
      await admin.rpc("set_mess_sheet", { p_mess_id: messId, p_actor: userId });
      return fail(result === "no_access" ? "sheet_no_access" : "unexpected");
    }
  }
  return ok();
}
