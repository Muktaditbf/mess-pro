"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { changed } from "@/lib/changed";
import { closeMonthNow } from "@/lib/close-month";
import { loadMonth } from "@/lib/data";
import { errorKey, fail, ok, type ActionResult } from "@/lib/errors";
import { buildMonthReport } from "@/lib/month-report";
import { createAdminClient } from "@/lib/supabase/admin";

const id = z.uuid();

/**
 * Closes a finished month: balances come from the ledger, then the database
 * re-checks them against the cash in hand, locks the month and carries balances forward.
 */
export async function closeMonth(monthId: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.member?.isManager) return fail("not_manager");
  if (!id.safeParse(monthId).success) return fail("invalid");
  const result = await closeMonthNow(
    session.member.messId,
    monthId,
    session.userId,
  );
  if (result.ok) await changed();
  return result;
}

export async function reopenMonth(
  monthId: string,
  reason: string,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.member?.isManager) return fail("not_manager");
  if (!id.safeParse(monthId).success) return fail("invalid");
  const { error } = await session.supabase.rpc("reopen_month", {
    p_month_id: monthId,
    p_reason: reason,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

/** A member leaves the mess by themselves, only once their balance for this month is ৳0. */
export async function leaveMess(): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.member) return fail("not_member");
  const { supabase, member, userId } = session;
  await supabase.rpc("ensure_months", { p_mess_id: member.messId });
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
  }).format(new Date());
  const { data: month } = await supabase
    .from("months")
    .select("id, year, month, status")
    .eq("mess_id", member.messId)
    .eq("year", Number(today.slice(0, 4)))
    .eq("month", Number(today.slice(5, 7)))
    .single();
  if (!month) return fail("unexpected");
  const tc = await getTranslations("categories");
  const raw = await loadMonth(supabase, member.messId, month, (c) =>
    c.key ? tc(c.key as "rent") : (c.name ?? ""),
  );
  const report = buildMonthReport(raw, { now: new Date() });
  const mine = report.members.find((m) => m.id === member.id);
  if ((mine?.ledger.balance ?? 0) !== 0) return fail("not_settled");
  if ((report.billDue[member.id] ?? 0) > 0) return fail("bills_owed");

  const { error } = await createAdminClient().rpc("leave_mess", {
    p_member_id: member.id,
    p_actor: userId,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}
