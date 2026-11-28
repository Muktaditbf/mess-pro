import "server-only";
import { getTranslations } from "next-intl/server";
import type { getSession } from "@/lib/auth";
import { loadPage, monthKey } from "@/lib/data";
import { dhakaToday } from "@/lib/format";
import { buildMonthReport } from "@/lib/month-report";

type MemberSession = NonNullable<Awaited<ReturnType<typeof getSession>>> & {
  member: NonNullable<
    NonNullable<Awaited<ReturnType<typeof getSession>>>["member"]
  >;
};

/**
 * The month the user asked for (default: this month) as a full report. Meals count up to today.
 * One database call; the months are created by the nightly job, so creating them here is only a fallback.
 */
export async function loadReport(
  session: MemberSession,
  requestedMonth?: string,
  locale?: string,
) {
  const { supabase, member } = session;
  const tc = await (locale
    ? getTranslations({ locale, namespace: "categories" })
    : getTranslations("categories"));
  const label = (c: { key: string | null; name: string | null }) =>
    c.key ? tc(c.key as "rent") : (c.name ?? "");
  const today = dhakaToday();
  let page = await loadPage(supabase, member.messId, requestedMonth, label);
  if (!page.months.some((m) => monthKey(m) === today.slice(0, 7))) {
    // This month doesn't exist yet (a new mess, or the nightly job hasn't run): create it, then load again.
    await supabase.rpc("ensure_months", { p_mess_id: member.messId });
    page = await loadPage(supabase, member.messId, requestedMonth, label);
  }
  const { months, cutoffs, month, raw } = page;
  if (!month || !raw) throw new Error("No months for this mess");
  return {
    months,
    month,
    cutoffs,
    today,
    report: buildMonthReport(raw, { now: new Date() }),
  };
}
