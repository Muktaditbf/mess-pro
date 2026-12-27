"use server";

import { getSession } from "@/lib/auth";
import { logError } from "@/lib/error-log";

export type Attention = {
  manager: boolean;
  /** Meal changes waiting: everyone's for managers, your own for members. */
  meals: number;
  /** Bazar and deposits waiting (linked own-money deposits follow their bazar, so they aren't counted twice). */
  entries: number;
  /** People asking to join (managers only). */
  joins: number;
};

/** What the bell counts. Cheap (four counts), read again on every page change. */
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
    .select("id", head)
    .eq("mess_id", member.messId)
    .eq("status", "pending");
  let deposits = db
    .from("deposits")
    .select("id", head)
    .eq("mess_id", member.messId)
    .eq("status", "pending")
    .is("bazar_entry_id", null);
  if (mine) {
    meals = meals.eq("member_id", member.id);
    bazar = bazar.eq("created_by", session.userId);
    deposits = deposits.eq("member_id", member.id);
  }
  const [m, b, d, j] = await Promise.all([
    count(meals),
    count(bazar),
    count(deposits),
    mine
      ? 0
      : count(
          db
            .from("join_requests")
            .select("id", head)
            .eq("mess_id", member.messId)
            .eq("status", "pending"),
        ),
  ]);
  return { manager: !mine, meals: m, entries: b + d, joins: j };
}

/** A page broke in someone's browser: save it for the owner. Signed-in people only, so nobody can flood it. */
export async function reportClientError(message: string) {
  if (await getSession()) logError("browser", String(message).slice(0, 400));
}
