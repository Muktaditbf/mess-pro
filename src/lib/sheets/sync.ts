import "server-only";
import { getTranslations } from "next-intl/server";
import { buildMonthReport } from "@/lib/month-report";
import { buildSheetRows } from "@/lib/month-report/sheet";
import { sheetLabels } from "@/lib/sheet-labels";
import { createAdminClient } from "@/lib/supabase/admin";
import { googleSheetsApi, sheetsErrorKind } from "./google";
import { writeMonthTab, type SheetsApi } from "./tab";
import { loadMonth, monthKey, type MonthRow } from "@/lib/data";
import { dhakaToday } from "@/lib/format";
import { detect } from "@/lib/import/detect";
import { syncTruth, truthTab } from "./truth-sync";
import {
  changedMeals,
  changedMoney,
  toGrid,
  type MoneyRefs,
} from "./hand-edits";
import { matchNames, nameKey } from "@/lib/import/match";
import { buildPlan, spellings } from "@/lib/import/plan";

// shortcut: one service account shares one Google quota (~60 writes/min); upgrade to several service accounts
// or per-manager OAuth when messes regularly hit 429s.

const DEBOUNCE_MS = 10_000;
const SHEET_LOCALE = "bn";

export type SyncResult =
  "ok" | "skipped" | "edited" | "quota" | "no_access" | "error";

/** Rewrites one month's tab. Safe to repeat. Never throws. */
export async function syncMonth(
  monthId: string,
  api: SheetsApi | null = googleSheetsApi(),
): Promise<SyncResult> {
  const admin = createAdminClient();
  const { data: month } = await admin
    .from("months")
    .select("id, mess_id, year, month, status")
    .eq("id", monthId)
    .single();
  if (!month) return "skipped";
  const { data: mess } = await admin
    .from("messes")
    .select("name, sheet_id, sheet_status, sheet_check")
    .eq("id", month.mess_id)
    .single();
  if (!mess?.sheet_id || !api) return "skipped";
  // One sync of a month at a time: two at once took each other's writes for hand edits (26 Nov 2026). A
  // month that's busy stays marked changed, and the retry job syncs it again within a few minutes.
  const { data: claimed, error: claimError } = await admin.rpc(
    "claim_sheet_sync",
    { p_month_id: monthId },
  );
  if (claimError || !claimed) return "skipped";
  // A little before now: a change made just before this sync keeps the month marked (one extra sync at worst).
  const startedAt = new Date(Date.now() - 2_000).toISOString();
  try {
    return await syncClaimed(admin, month, mess, monthId, api, startedAt);
  } finally {
    await admin
      .from("sheet_sync_state")
      .update({ sync_lock_until: null })
      .eq("month_id", monthId);
  }
}

async function syncClaimed(
  admin: ReturnType<typeof createAdminClient>,
  month: MonthRow & { id: string; mess_id: string },
  mess: {
    name: string;
    sheet_id: string | null;
    sheet_status: string;
    sheet_check: string | null;
  },
  monthId: string,
  api: SheetsApi,
  startedAt: string,
): Promise<SyncResult> {
  const { data: state } = await admin
    .from("sheet_sync_state")
    .select(
      "last_hash, last_rows, last_refs, edits_draft_id, dirty_since, last_error",
    )
    .eq("month_id", monthId)
    .maybeSingle();
  if (state?.edits_draft_id) return "skipped"; // hand edits wait for a manager's review

  try {
    const tc = await getTranslations({
      locale: SHEET_LOCALE,
      namespace: "categories",
    });
    const label = (c: { key: string | null; name: string | null }) =>
      c.key ? tc(c.key as "rent") : (c.name ?? "");
    // The mess's own layout (the source of truth) when its tab is in it; otherwise the app's own tab format.
    const truth = await truthTab(api, mess.sheet_id!, month);
    if (truth === "wait") return "skipped"; // next month's tab is made on its 1st
    if (truth) {
      if (month.status !== "open") return "skipped"; // a closed month's tab is never written again
      const result = await syncTruth(
        admin,
        api,
        mess.sheet_id!,
        month,
        truth,
        state ?? null,
        label,
      );
      if (result.notes.length > 0)
        console.warn("sheet notes", month.id, result.notes.join("; "));
      await admin
        .from("sheet_sync_state")
        .update({
          last_synced_at: new Date().toISOString(),
          last_error: null,
          attempts: 0,
          next_try_at: null,
        })
        .eq("month_id", monthId);
      await admin
        .from("sheet_sync_state")
        .update({ dirty_since: null })
        .eq("month_id", monthId)
        .lte("dirty_since", startedAt);
      const check =
        result.check === null
          ? mess.sheet_check
          : result.check.join("\n").slice(0, 1000) || null;
      if (mess.sheet_status !== "connected" || check !== mess.sheet_check)
        await admin
          .from("messes")
          .update({
            sheet_status: "connected",
            sheet_error: null,
            sheet_check: check,
            sheet_synced_at: new Date().toISOString(),
          })
          .eq("id", month.mess_id);
      return "ok";
    }
    const title = new Intl.DateTimeFormat("en-GB", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(month.year, month.month - 1, 15)));
    const write = async (lastHash: string | null) => {
      const raw = await loadMonth(admin, month.mess_id, month, label);
      const report = buildMonthReport(raw, { now: new Date() });
      const names = Object.fromEntries(raw.members.map((m) => [m.id, m.name]));
      const labels = await sheetLabels(
        SHEET_LOCALE,
        mess.name,
        month,
        "google",
      );
      const sheet = buildSheetRows(report, names, labels);
      const result = await writeMonthTab(
        api,
        mess.sheet_id!,
        { title, year: month.year, month: month.month },
        sheet,
        lastHash,
      );
      return "edited" in result
        ? result
        : { ...result, rows: sheet.rows, refs: sheet.refs ?? {} };
    };
    let written = await write(state?.last_hash ?? null);
    if ("edited" in written) {
      // A manager changed the tab: bring their meal and money corrections in, then rewrite the tab from the app.
      // If that can't be done (e.g. the month is closed), keep the edits for a manager to review instead.
      if (
        !(await applyHandEdits(
          month,
          written.edited,
          (state?.last_rows as unknown[][] | null) ?? null,
          (state?.last_refs as MoneyRefs | null) ?? null,
          label,
        ))
      ) {
        await keepHandEdits(
          month.mess_id,
          monthId,
          written.edited,
          (state?.last_rows as unknown[][] | null) ?? null,
        );
        return "edited";
      }
      written = await write(null);
      if ("edited" in written) return "error"; // can't happen: no fingerprint to compare
    }
    // The every-minute check found the tab as it should be: nothing to record (and no audit row every minute).
    if (
      !written.wrote &&
      !state?.dirty_since &&
      !state?.last_error &&
      mess.sheet_status === "connected"
    )
      return "ok";

    const now = new Date().toISOString();
    // Only clear "dirty" if nothing changed while we were writing.
    await admin
      .from("sheet_sync_state")
      .upsert({
        month_id: monthId,
        mess_id: month.mess_id,
        last_synced_at: now,
        last_error: null,
        attempts: 0,
        next_try_at: null,
        last_hash: written.hash,
        last_rows: written.rows as never,
        last_refs: written.refs as never,
      })
      .select();
    await admin
      .from("sheet_sync_state")
      .update({ dirty_since: null })
      .eq("month_id", monthId)
      .lte("dirty_since", startedAt);
    await admin
      .from("messes")
      .update({
        sheet_status: "connected",
        sheet_error: null,
        sheet_synced_at: now,
      })
      .eq("id", month.mess_id);
    return "ok";
  } catch (error) {
    const kind = sheetsErrorKind(error);
    const { data: state } = await admin
      .from("sheet_sync_state")
      .select("attempts")
      .eq("month_id", monthId)
      .maybeSingle();
    const attempts = (state?.attempts ?? 0) + 1;
    const message =
      kind === "no_access"
        ? "no_access"
        : String((error as Error)?.message ?? error).slice(0, 300);
    await admin.from("sheet_sync_state").upsert({
      month_id: monthId,
      mess_id: month.mess_id,
      dirty_since: startedAt,
      attempts,
      last_error: message,
      next_try_at: new Date(
        Date.now() + Math.min(60, 2 ** attempts) * 60_000,
      ).toISOString(),
    });
    if (kind !== "quota") {
      await admin
        .from("messes")
        .update({ sheet_status: "error", sheet_error: message })
        .eq("id", month.mess_id);
    }
    console.error("Sheet sync failed", { monthId, kind, message });
    return kind === "other" ? "error" : kind;
  }
}

/** After a change: sync this mess's changed months, unless one was synced in the last few seconds. */
export async function syncDirtyMonths(messId: string) {
  const admin = createAdminClient();
  const { data: states } = await admin
    .from("sheet_sync_state")
    .select("month_id, last_synced_at")
    .eq("mess_id", messId)
    .not("dirty_since", "is", null);
  const api = googleSheetsApi();
  for (const s of states ?? []) {
    if (
      s.last_synced_at &&
      Date.now() - new Date(s.last_synced_at).getTime() < DEBOUNCE_MS
    )
      continue; // retry job will do it
    await syncMonth(s.month_id, api);
  }
}

/**
 * Every minute: each open month of every connected sheet is checked (one read when nothing changed), so edits
 * made in the sheet come into the app within a minute and the tab follows cutoffs passing. Months backing off
 * after an error, or with edits waiting for review, are left alone.
 * shortcut: one service account reads ~60 times a minute at most; past ~25 connected messes, spread the checks
 * over several minutes or use more service accounts.
 */
export async function checkConnectedSheets(limit = 25) {
  const admin = createAdminClient();
  const { data: months } = await admin
    .from("months")
    .select("id, messes!inner(sheet_id, disabled)")
    .eq("status", "open")
    .not("messes.sheet_id", "is", null)
    .eq("messes.disabled", false)
    .limit(limit);
  const ids = (months ?? []).map((m) => m.id);
  if (ids.length === 0) return [];
  const { data: states } = await admin
    .from("sheet_sync_state")
    .select("month_id, next_try_at, edits_draft_id")
    .in("month_id", ids);
  const now = Date.now();
  const waiting = new Set(
    (states ?? [])
      .filter(
        (s) =>
          s.edits_draft_id ||
          (s.next_try_at && new Date(s.next_try_at).getTime() > now),
      )
      .map((s) => s.month_id),
  );
  const api = googleSheetsApi();
  const results: SyncResult[] = [];
  for (const id of ids)
    if (!waiting.has(id)) results.push(await syncMonth(id, api));
  return results;
}

/** Retry job: every changed month whose backoff has passed, a few at a time. */
export async function syncAllDue(limit = 20) {
  const admin = createAdminClient();
  const now = new Date().toISOString();
  const { data: states } = await admin
    .from("sheet_sync_state")
    .select("month_id")
    .not("dirty_since", "is", null)
    .or(`next_try_at.is.null,next_try_at.lte.${now}`)
    .order("dirty_since")
    .limit(limit);
  const api = googleSheetsApi();
  const results: SyncResult[] = [];
  for (const s of states ?? []) results.push(await syncMonth(s.month_id, api));
  return results;
}

/**
 * Someone changed the app's tab by hand. Instead of overwriting it, turn the tab into an import draft a manager
 * can review on the Import page (apply the changes, or discard them and let the app rewrite the tab).
 */
async function keepHandEdits(
  messId: string,
  monthId: string,
  values: unknown[][],
  lastRows: unknown[][] | null,
) {
  const admin = createAdminClient();
  const { data: draft } = await admin
    .from("import_drafts")
    .insert({
      mess_id: messId,
      source: "sheet_edits",
      // Only the changed meal cells when we know what we wrote; otherwise the whole tab, and the preview shows it.
      plan: {
        found: lastRows
          ? changedMeals(values, lastRows)
          : detect(toGrid(values)),
        monthId,
      } as never,
    })
    .select("id")
    .single()
    .throwOnError();
  await admin
    .from("sheet_sync_state")
    .update({ edits_draft_id: draft.id })
    .eq("month_id", monthId)
    .throwOnError();
  await admin
    .from("messes")
    .update({ sheet_status: "edited" })
    .eq("id", messId)
    .throwOnError();
}

/**
 * Brings meal changes typed into the app's tab into the app (the sheet is edited by the owner and managers).
 * Names in the tab are the members' own names. Money lines in the tab list app entries, so they can't be taken
 * back from there; the rewrite that follows shows the app's numbers again. Returns false if nothing could be applied.
 */
async function applyHandEdits(
  month: MonthRow & { id: string; mess_id: string },
  values: unknown[][],
  lastRows: unknown[][] | null,
  lastRefs: MoneyRefs | null,
  label: (c: { key: string | null; name: string | null }) => string,
) {
  // Without a copy of what the app last wrote, the changed cells can't be told apart: a manager reviews instead.
  if (!lastRows) return false;
  const found = changedMeals(values, lastRows);
  if (month.status !== "open" || found.month !== monthKey(month)) return false;
  const admin = createAdminClient();

  if (found.meals.length > 0) {
    const raw = await loadMonth(admin, month.mess_id, month, label);
    const people = spellings(found);
    const matched = matchNames(
      people,
      raw.members.filter((m) => !m.leftOn || m.leftOn >= `${found.month}-01`),
    );
    const { plan, preview } = buildPlan(
      found,
      {
        names: Object.fromEntries(
          people.map((p) => [nameKey(p), matched[p] ?? "skip"]),
        ),
        sections: { meals: true, deposits: false, bazar: false, bills: false },
        billsPaid: false,
      },
      raw,
      "sheet_edits",
    );
    if (preview.mealsChanged > 0) {
      plan.aliases = [];
      plan.joined_on = []; // the tab only shows days inside each stay; never move join dates from it
      const { error } = await admin.rpc("apply_import", {
        p_mess_id: month.mess_id,
        p_month_id: month.id,
        p_actor: null as unknown as string,
        p_plan: plan as never,
      });
      if (error) {
        console.error("bringing in sheet meal edits failed", error.message);
        return false;
      }
    }
  }

  // Money corrected in the tab (only managers edit the sheet, the user's rule of 27 Nov 2026).
  if (lastRefs) {
    const { edits, ignored } = changedMoney(values, lastRows, lastRefs, {
      month: monthKey(month),
      today: dhakaToday(),
    });
    if (ignored)
      console.warn(
        "sheet money edits not taken (rows added/moved, or not a date/amount)",
        month.id,
      );
    if (edits.length > 0) {
      const { error } = await admin.rpc("apply_sheet_money_edits", {
        p_mess_id: month.mess_id,
        p_month_id: month.id,
        p_edits: edits as never,
      });
      if (error) {
        console.error("bringing in sheet money edits failed", error.message);
        return false;
      }
    }
  }
  return true;
}

/**
 * What syncing this month with the mess's own sheet layout would change in the app, without changing anything
 * (no writes to the app or the sheet). `title`: read this tab instead of the month's own (e.g. before renaming).
 */
export async function previewTruthSync(monthId: string, title?: string) {
  const admin = createAdminClient();
  const api = googleSheetsApi();
  const { data: month } = await admin
    .from("months")
    .select("id, mess_id, year, month, status")
    .eq("id", monthId)
    .single();
  if (!month || !api) return null;
  const { data: mess } = await admin
    .from("messes")
    .select("sheet_id")
    .eq("id", month.mess_id)
    .single();
  if (!mess?.sheet_id) return null;
  const tab = await truthTab(api, mess.sheet_id, month, title, {
    create: false,
  });
  if (!tab || tab === "wait") return { error: "not the mess's layout" };
  const tc = await getTranslations({
    locale: SHEET_LOCALE,
    namespace: "categories",
  });
  const label = (c: { key: string | null; name: string | null }) =>
    c.key ? tc(c.key as "rent") : (c.name ?? "");
  const { data: state } = await admin
    .from("sheet_sync_state")
    .select("last_rows, last_refs")
    .eq("month_id", monthId)
    .maybeSingle();
  return syncTruth(
    admin,
    api,
    mess.sheet_id,
    month,
    tab,
    state ?? null,
    label,
    {
      dry: true,
    },
  );
}
