"use server";

import { refresh } from "next/cache";
import { getSession } from "@/lib/auth";
import { errorKey, fail, ok, type ActionResult } from "@/lib/errors";
import { googleSheetsApi } from "@/lib/sheets/google";
import { syncMonth } from "@/lib/sheets/sync";
import { extractSpreadsheetId } from "@/lib/sheets/tab";
import { createAdminClient } from "@/lib/supabase/admin";

/** Connect the mess's Google Sheet: save it, then do a test write of this month. */
export async function connectSheet(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.member?.isManager) return fail("not_manager");
  const sheetId = extractSpreadsheetId(String(form.get("link") ?? ""));
  if (!sheetId) return fail("invalid_sheet_link");
  const api = googleSheetsApi();
  if (!api) return fail("sheets_not_configured");

  const admin = createAdminClient();
  const { messId } = session.member;
  const { error } = await admin.rpc("set_mess_sheet", {
    p_mess_id: messId,
    p_actor: session.userId,
    p_sheet_id: sheetId,
  });
  if (error) return fail(errorKey(error));

  // Fill every open month now; the first one doubles as the access test.
  const { data: months } = await admin
    .from("months")
    .select("id")
    .eq("mess_id", messId)
    .eq("status", "open");
  for (const month of months ?? []) {
    const result = await syncMonth(month.id, api);
    if (result === "no_access" || result === "error") {
      await admin.rpc("set_mess_sheet", {
        p_mess_id: messId,
        p_actor: session.userId,
      });
      return fail(result === "no_access" ? "sheet_no_access" : "unexpected");
    }
  }
  refresh();
  return ok();
}

export async function disconnectSheet(): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.member?.isManager) return fail("not_manager");
  const { error } = await createAdminClient().rpc("set_mess_sheet", {
    p_mess_id: session.member.messId,
    p_actor: session.userId,
  });
  if (error) return fail(errorKey(error));
  refresh();
  return ok();
}
