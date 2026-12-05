"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { changed } from "@/lib/changed";
import { loadMonth, monthKey } from "@/lib/data";
import { errorKey, type ActionResult } from "@/lib/errors";
import { bestTab } from "@/lib/import/best-tab";
import type { Found } from "@/lib/import/detect";
import { matchNames, nameKey } from "@/lib/import/match";
import { buildPlan, spellings, type ImportChoices } from "@/lib/import/plan";
import { tabsFromExcel, tabsFromGoogle, type Tab } from "@/lib/import/read";
import type { RawMonth } from "@/lib/month-report";
import { connectNow } from "@/lib/sheets/connect";
import { sheetsErrorKind } from "@/lib/sheets/google";
import { extractSpreadsheetId } from "@/lib/sheets/tab";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_FILE = 900 * 1024; // under the 1 MB limit for Server Action uploads; a month sheet is ~15 KB
const no = (error: string) => ({ ok: false as const, error });

export type ImportDraft = {
  ok: true;
  draftId: string;
  source: "excel" | "google" | "sheet_edits";
  tabs: string[];
  tab: string;
  found: Found;
  /** Connecting a Google Sheet: it is connected once this import is applied (or the manager skips the import). */
  connect: boolean;
  /** The app's data for that month, so the preview can be worked out in the browser as choices change. */
  month: RawMonth;
  /** Each person in the sheet (keyed by nameKey) and who the app thinks they are. */
  names: { key: string; spelling: string; suggestion: string | null }[];
};
export type DraftState = ImportDraft | { ok: false; error: string } | null;

async function managerSession() {
  const session = await getSession();
  return session?.member?.isManager
    ? { ...session, member: session.member }
    : null;
}

async function monthData(
  session: NonNullable<Awaited<ReturnType<typeof managerSession>>>,
  key: string,
) {
  const admin = createAdminClient();
  const [year, month] = key.split("-").map(Number);
  let { data: row } = await admin
    .from("months")
    .select("id, year, month, status")
    .eq("mess_id", session.member.messId)
    .eq("year", year)
    .eq("month", month)
    .maybeSingle()
    .throwOnError();
  if (!row) {
    // An older month the app hasn't seen yet (importing past sheets): start it empty.
    ({ data: row } = await admin
      .from("months")
      .insert({ mess_id: session.member.messId, year, month })
      .select("id, year, month, status")
      .single()
      .throwOnError());
  }
  const tc = await getTranslations("categories");
  const raw = await loadMonth(
    session.supabase,
    session.member.messId,
    row!,
    (c) => (c.key ? tc(c.key as "rent") : (c.name ?? "")),
  );
  return { row: row!, raw };
}

/** Reads an uploaded Excel file or a Google Sheet link, finds the month in it and saves a draft for the preview. */
export async function readSheet(
  _prev: DraftState,
  form: FormData,
): Promise<DraftState> {
  const session = await managerSession();
  if (!session) return no("not_manager");
  const file = form.get("file");
  const link = String(form.get("link") ?? "").trim();
  const wanted = String(form.get("tab") ?? "") || null;

  let tabs: Tab[];
  let source: "excel" | "google";
  try {
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_FILE) return no("import_too_big");
      if (!/\.xlsx$/i.test(file.name)) return no("import_bad_file");
      tabs = await tabsFromExcel(await file.arrayBuffer());
      source = "excel";
    } else if (link) {
      const id = extractSpreadsheetId(link);
      if (!id) return no("invalid_sheet_link");
      tabs = await tabsFromGoogle(id);
      source = "google";
    } else return no("invalid");
  } catch (error) {
    if (error instanceof Error && error.message === "google_not_configured")
      return no("sheets_not_configured");
    if (sheetsErrorKind(error) === "no_access") return no("sheet_no_access");
    console.error("reading a sheet failed", error);
    return no("import_bad_file");
  }

  const best = bestTab(tabs, wanted);
  if (!best?.found.month) return no("import_nothing_found");
  const { row } = await monthData(session, best.found.month);
  if (row.status === "closed") return no("month_closed");

  const admin = createAdminClient();
  await admin
    .from("import_drafts")
    .delete()
    .eq("mess_id", session.member.messId)
    .neq("source", "sheet_edits")
    .lt("created_at", new Date(Date.now() - 86_400_000).toISOString());
  const { data: draft, error } = await admin
    .from("import_drafts")
    .insert({
      mess_id: session.member.messId,
      created_by: session.userId,
      source,
      plan: { found: best.found, monthId: row.id } as never,
    })
    .select("id")
    .single();
  if (error) return no(errorKey(error));
  return draftView(session, draft.id, source, best.found, {
    tabs: tabs.map((t) => t.name),
    tab: best.tab.name,
  });
}

/** What the preview needs: the found month, the app's data for it, and who each sheet name probably is. */
async function draftView(
  session: NonNullable<Awaited<ReturnType<typeof managerSession>>>,
  draftId: string,
  source: ImportDraft["source"],
  found: Found,
  tabs: { tabs: string[]; tab: string },
  connect = false,
): Promise<ImportDraft> {
  const { raw } = await monthData(session, found.month!);
  const { data: aliasRows } = await session.supabase
    .from("member_aliases")
    .select("alias, member_id")
    .eq("mess_id", session.member.messId);
  const aliases = Object.fromEntries(
    (aliasRows ?? []).map((a) => [a.alias, a.member_id]),
  );
  const people = spellings(found);
  const active = raw.members.filter(
    (m) => !m.leftOn || m.leftOn >= `${found.month}-01`,
  );
  const matched = matchNames(people, active, aliases);
  return {
    ok: true,
    draftId,
    source,
    connect,
    ...tabs,
    found,
    month: raw,
    names: people.map((spelling) => ({
      key: nameKey(spelling),
      spelling,
      suggestion: matched[spelling] ?? null,
    })),
  };
}

/** Opens a saved draft, e.g. hand edits found in the app's Google Sheet tab. */
export async function openDraft(draftId: string): Promise<DraftState> {
  const session = await managerSession();
  if (!session) return no("not_manager");
  if (!z.uuid().safeParse(draftId).success) return no("invalid");
  const { data: draft } = await createAdminClient()
    .from("import_drafts")
    .select("id, source, plan")
    .eq("id", draftId)
    .eq("mess_id", session.member.messId)
    .maybeSingle();
  if (!draft) return no("import_expired");
  const { found, connect } = draft.plan as unknown as {
    found: Found;
    connect?: string;
  };
  if (!found.month) return no("import_nothing_found");
  return draftView(
    session,
    draft.id,
    draft.source as ImportDraft["source"],
    found,
    {
      tabs: [],
      tab: "",
    },
    Boolean(connect),
  );
}

/**
 * After hand edits were applied or discarded: forget them, and let the app rewrite the month's tab
 * (no fingerprint, so the next sync writes without comparing).
 */
async function releaseSheet(messId: string, monthId: string) {
  const admin = createAdminClient();
  await admin
    .from("sheet_sync_state")
    .update({
      edits_draft_id: null,
      last_hash: null,
      dirty_since: new Date().toISOString(),
      next_try_at: null,
    })
    .eq("month_id", monthId);
  const { data: stillEdited } = await admin
    .from("sheet_sync_state")
    .select("month_id")
    .eq("mess_id", messId)
    .not("edits_draft_id", "is", null);
  if (!stillEdited?.length)
    await admin
      .from("messes")
      .update({ sheet_status: "connected" })
      .eq("id", messId)
      .eq("sheet_status", "edited");
}

/** Throws away hand edits found in the Google Sheet; the app's numbers are written back into the tab. */
export async function discardSheetEdits(
  draftId: string,
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return no("not_manager");
  if (!z.uuid().safeParse(draftId).success) return no("invalid");
  const admin = createAdminClient();
  const { data: draft } = await admin
    .from("import_drafts")
    .select("id, plan")
    .eq("id", draftId)
    .eq("mess_id", session.member.messId)
    .eq("source", "sheet_edits")
    .maybeSingle();
  if (!draft) return no("import_expired");
  const { monthId } = draft.plan as unknown as { monthId: string };
  await admin.from("import_drafts").delete().eq("id", draft.id);
  await releaseSheet(session.member.messId, monthId);
  await changed();
  return { ok: true };
}

const choicesSchema = z.object({
  names: z.record(
    z.string().max(60),
    z.union([z.uuid(), z.literal("new"), z.literal("skip")]),
  ),
  sections: z.object({
    meals: z.boolean(),
    deposits: z.boolean(),
    bazar: z.boolean(),
    bills: z.boolean(),
  }),
  billsPaid: z.boolean(),
});

/** Applies a draft with the manager's choices. The plan is rebuilt here from the saved sheet and fresh data. */
export async function applyImport(
  draftId: string,
  choices: ImportChoices,
): Promise<ActionResult & { month?: string }> {
  const session = await managerSession();
  if (!session) return no("not_manager");
  const input = choicesSchema.safeParse(choices);
  if (!z.uuid().safeParse(draftId).success || !input.success)
    return no("invalid");
  const admin = createAdminClient();
  const { data: draft } = await admin
    .from("import_drafts")
    .select("id, source, plan")
    .eq("id", draftId)
    .eq("mess_id", session.member.messId)
    .maybeSingle();
  if (!draft) return no("import_expired");
  const saved = draft.plan as unknown as { found: Found; connect?: string };
  if (!saved.found.month) return no("import_nothing_found");

  const { row, raw } = await monthData(session, saved.found.month);
  if (row.status === "closed") return no("month_closed");
  const { plan } = buildPlan(
    saved.found,
    input.data,
    raw,
    draft.source as "excel" | "google" | "sheet_edits",
  );
  const { error } = await admin.rpc("apply_import", {
    p_mess_id: session.member.messId,
    p_month_id: row.id,
    p_actor: session.userId,
    p_plan: plan as never,
  });
  if (error) return no(errorKey(error));
  await admin.from("import_drafts").delete().eq("id", draft.id);
  if (draft.source === "sheet_edits")
    await releaseSheet(session.member.messId, row.id);
  // Connecting a sheet: it is connected only now that its numbers are in.
  if (saved.connect) {
    const connected = await connectNow(
      session.member.messId,
      session.userId,
      saved.connect,
    );
    if (!connected.ok) return connected;
  }
  await changed();
  return { ok: true, month: monthKey(row) };
}

/** The manager skips bringing the sheet's numbers in: connect it as it is (the app writes its own tab). */
export async function connectWithoutImport(
  draftId: string,
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return no("not_manager");
  if (!z.uuid().safeParse(draftId).success) return no("invalid");
  const admin = createAdminClient();
  const { data: draft } = await admin
    .from("import_drafts")
    .select("id, plan")
    .eq("id", draftId)
    .eq("mess_id", session.member.messId)
    .maybeSingle();
  const { connect } = (draft?.plan ?? {}) as { connect?: string };
  if (!draft || !connect) return no("import_expired");
  await admin.from("import_drafts").delete().eq("id", draft.id);
  return connectNow(session.member.messId, session.userId, connect);
}
