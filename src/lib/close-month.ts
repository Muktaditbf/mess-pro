import "server-only";
import { getTranslations } from "next-intl/server";
import { loadMonth, monthKey } from "@/lib/data";
import { errorKey, fail, ok, type ActionResult } from "@/lib/errors";
import { monthWorkbook } from "@/lib/excel";
import { dhakaToday } from "@/lib/format";
import { buildMonthReport } from "@/lib/month-report";
import { buildSheetRows } from "@/lib/month-report/sheet";
import { buildOurSheet } from "@/lib/month-report/our-sheet";
import { ourSheetLabels, sheetLabels } from "@/lib/sheet-labels";
import { createAdminClient } from "@/lib/supabase/admin";

// Saved reports and the automatic close use Bangla, like the Google Sheet.
const REPORT_LOCALE = "bn";

/** Where a closed month's saved Excel report lives in the private "reports" bucket. */
export const reportPath = (
  messId: string,
  month: { year: number; month: number },
) => `${messId}/${monthKey(month)}.xlsx`;

/**
 * Closes a finished month: works out every balance with the ledger, lets the database cross-check them against
 * the cash and carry them into next month, then saves the month's Excel report. `actorId` null = the automatic
 * close at the end of the month. The caller checks who may do this.
 */
export async function closeMonthNow(
  messId: string,
  monthId: string,
  actorId: string | null,
): Promise<ActionResult> {
  const admin = createAdminClient();
  const { data: month } = await admin
    .from("months")
    .select("id, year, month, status")
    .eq("id", monthId)
    .eq("mess_id", messId)
    .maybeSingle()
    .throwOnError();
  if (!month) return fail("not_allowed");
  if (month.status === "closed") return fail("month_closed");

  const tc = await getTranslations({
    locale: REPORT_LOCALE,
    namespace: "categories",
  });
  const raw = await loadMonth(admin, messId, month, (c) =>
    c.key ? tc(c.key as "rent") : (c.name ?? ""),
  );
  const report = buildMonthReport(raw); // a finished month: every meal counts
  if (report.pendingCount > 0) return fail("pending_entries");
  if (report.ledger.unallocatedBazar > 0) return fail("no_meals");

  const balances = Object.fromEntries(
    report.members.map((m) => [m.id, m.ledger.balance]),
  );
  const { error } = await admin.rpc("close_month", {
    p_month_id: monthId,
    p_actor: actorId as string, // null = automatic close (allowed for the service role only)
    p_balances: balances,
  });
  if (error) return fail(errorKey(error));

  try {
    await saveReport(messId, { ...month, status: "closed" }, raw);
  } catch (e) {
    // The month is closed either way; the report can be saved again by reopening and closing.
    console.error("saving the month report failed", e);
  }
  return ok();
}

async function saveReport(
  messId: string,
  month: { year: number; month: number; status: "open" | "closed" },
  raw: Awaited<ReturnType<typeof loadMonth>>,
) {
  const admin = createAdminClient();
  const { data: mess } = await admin
    .from("messes")
    .select("name")
    .eq("id", messId)
    .single()
    .throwOnError();
  const report = buildMonthReport({ ...raw, status: "closed" });
  const names = Object.fromEntries(raw.members.map((m) => [m.id, m.name]));
  const labels = await sheetLabels(REPORT_LOCALE, mess.name, month, "excel");
  const ours = await ourSheetLabels(REPORT_LOCALE, mess.name, month);
  const file = await monthWorkbook([
    { name: ours.tabName, sheet: buildOurSheet(report, names, ours) },
    { name: monthKey(month), sheet: buildSheetRows(report, names, labels) },
  ]);
  const { error } = await admin.storage
    .from("reports")
    .upload(reportPath(messId, month), file, {
      upsert: true,
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  if (error) throw error;
}

/**
 * Closes every finished month that's still open, in every mess (oldest first, since a later month can't close
 * before an earlier one). Months with entries waiting for approval stay open and are tried again next time.
 */
export async function closeFinishedMonths() {
  const admin = createAdminClient();
  const thisMonth = dhakaToday().slice(0, 7);
  const { data: months } = await admin
    .from("months")
    .select("id, mess_id, year, month, messes!inner(disabled)")
    .eq("status", "open")
    .eq("messes.disabled", false)
    .order("year")
    .order("month")
    .throwOnError();
  const results: { monthId: string; result: string }[] = [];
  for (const m of months.filter((m) => monthKey(m) < thisMonth)) {
    const outcome = await closeMonthNow(m.mess_id, m.id, null);
    results.push({
      monthId: m.id,
      result: outcome.ok ? "closed" : outcome.error,
    });
    // Waiting entries are normal (it retries tomorrow). A month without meals, or one before a closed month, is for
    // the mess to sort out: a note in the logs. Anything else is a fault, so it alerts the owner (error-log.ts).
    if (!outcome.ok && outcome.error !== "pending_entries") {
      const forTheMess = ["no_meals", "later_month_closed"].includes(
        outcome.error,
      );
      console[forTheMess ? "warn" : "error"](
        `month ${m.id} could not close: ${outcome.error}`,
      );
    }
  }
  return results;
}
