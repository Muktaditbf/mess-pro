"use server";

import { getSession } from "@/lib/auth";
import { logError } from "@/lib/error-log";

export type Attention = {
  manager: boolean;
  /** Meal changes waiting: everyone's for managers, your own for members. */
  meals: number;
  /** Bazar and deposits waiting (linked own-money deposits follow their bazar, so they aren't counted twice). */
  entries: number;
  /** Where the oldest of those entries can be handled: it may wait in an earlier month than the one that's running. */
  entriesHref: string;
  /** People asking to join (managers only). */
  joins: number;
  /** When anything in the mess last changed: a new value means the pages the browser kept are out of date. */
  changedAt: string | null;
};

/** What the bell counts. Cheap (five small reads), read again on every page change. */
export async function attention(): Promise<Attention | null> {
  const session = await getSession();
  const member = session?.member;
  if (!session || !member) return null;
  const db = session.supabase;
  const count = (q: PromiseLike<{ count: number | null }>) =>
    Promise.resolve(q).then((r) => r.count ?? 0);
  const head = { count: "exact" as const, head: true };
  const mine = !member.isManager;

  let meals = db
    .from("meal_requests")
    .select("id", head)
    .eq("mess_id", member.messId)
    .eq("status", "pending");
  let bazar = db
    .from("bazar_entries")
    .select("date", { count: "exact" })
    .eq("mess_id", member.messId)
    .eq("status", "pending")
    .order("date")
    .limit(1);
  let deposits = db
    .from("deposits")
    .select("date", { count: "exact" })
    .eq("mess_id", member.messId)
    .eq("status", "pending")
    .is("bazar_entry_id", null)
    .order("date")
    .limit(1);
  if (mine) {
    meals = meals.eq("member_id", member.id);
    bazar = bazar.eq("created_by", session.userId);
    deposits = deposits.eq("member_id", member.id);
  }
  const [m, b, d, j, last] = await Promise.all([
    count(meals),
    bazar,
    deposits,
    mine
      ? 0
      : count(
          db
            .from("join_requests")
            .select("id", head)
            .eq("mess_id", member.messId)
            .eq("status", "pending"),
        ),
    db
      .from("audit_log")
      .select("created_at")
      .eq("mess_id", member.messId)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  const firstBazar = b.data?.[0]?.date;
  const firstDeposit = d.data?.[0]?.date;
  const bazarFirst =
    !!firstBazar && (!firstDeposit || firstBazar <= firstDeposit);
  const month = (bazarFirst ? firstBazar : firstDeposit)?.slice(0, 7);
  // Managers approve both on Money; members change or delete their own in the list it's in.
  const page = !mine
    ? ["/money", "approvals-heading"]
    : bazarFirst
      ? ["/money/costs", "bazar-heading"]
      : ["/money/deposits", "deposits-heading"];
  return {
    manager: !mine,
    meals: m,
    entries: (b.count ?? 0) + (d.count ?? 0),
    entriesHref: `${page[0]}${month ? `?month=${month}` : ""}#${page[1]}`,
    joins: j,
    changedAt: last.data?.[0]?.created_at ?? null,
  };
}

/** A page broke in someone's browser: save it for the owner. Signed-in people only, so nobody can flood it. */
export async function reportClientError(message: string) {
  if (await getSession()) logError("browser", String(message).slice(0, 400));
}
