"use server";

import { refreshPages } from "@/lib/changed";
import { getSession } from "@/lib/auth";
import { errorKey, fail, ok, type ActionResult } from "@/lib/errors";
import { bestTab } from "@/lib/import/best-tab";
import { tabsFromGoogle } from "@/lib/import/read";
import { connectNow } from "@/lib/sheets/connect";
import { googleSheetsApi, sheetsErrorKind } from "@/lib/sheets/google";
import { extractSpreadsheetId } from "@/lib/sheets/tab";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Connect the mess's Google Sheet (optional). If the sheet already holds a month of numbers the app recognises,
 * nothing is written to it yet: the manager first reviews what would come in (the import preview), and the sheet
 * is connected when they apply it. An empty sheet is connected at once, and the app writes its own tab.
 */
export async function connectSheet(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.member?.isManager) return fail("not_manager");
  const sheetId = extractSpreadsheetId(String(form.get("link") ?? ""));
  if (!sheetId) return fail("invalid_sheet_link");
  if (!googleSheetsApi()) return fail("sheets_not_configured");
  const { messId } = session.member;

  let tabs;
  try {
    tabs = await tabsFromGoogle(sheetId);
  } catch (error) {
    if (sheetsErrorKind(error) === "no_access") return fail("sheet_no_access");
    console.error("reading the sheet to connect failed", error);
    return fail("unexpected");
  }
  const best = bestTab(tabs, null);
  const hasNumbers =
    best?.found.month &&
    best.score > 0 &&
    (await monthIsOpen(messId, best.found.month));
  if (!best || !hasNumbers) return connectNow(messId, session.userId, sheetId);

  const { data: draft, error } = await createAdminClient()
    .from("import_drafts")
    .insert({
      mess_id: messId,
      created_by: session.userId,
      source: "google",
      plan: { found: best.found, connect: sheetId } as never,
    })
    .select("id")
    .single();
  if (error) return fail(errorKey(error));
  return { ok: true, review: draft.id };
}

/** A month the sheet describes can be imported unless the app already closed it. */
async function monthIsOpen(messId: string, key: string) {
  const [year, month] = key.split("-").map(Number);
  const { data } = await createAdminClient()
    .from("months")
    .select("status")
    .eq("mess_id", messId)
    .eq("year", year)
    .eq("month", month)
    .maybeSingle();
  return data?.status !== "closed";
}

export async function disconnectSheet(): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.member?.isManager) return fail("not_manager");
  const { error } = await createAdminClient().rpc("set_mess_sheet", {
    p_mess_id: session.member.messId,
    p_actor: session.userId,
  });
  if (error) return fail(errorKey(error));
  refreshPages();
  return ok();
}
