"use server";

import { z } from "zod";
import { getSession } from "@/lib/auth";
import { changed } from "@/lib/changed";
import { getCutoffs } from "@/lib/data";
import { errorKey, fail, ok, sent, type ActionResult } from "@/lib/errors";
import { addDays, nextOpenDate } from "@/lib/meals/cutoff";

const id = z.uuid();
const isoDate = z.iso.date();
const meal = z.enum(["breakfast", "dinner"]);

async function memberSession() {
  const session = await getSession();
  return session?.member ? { ...session, member: session.member } : null;
}

export async function setGuests(
  memberId: string,
  date: string,
  which: string,
  count: number,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (
    !id.safeParse(memberId).success ||
    !isoDate.safeParse(date).success ||
    !meal.safeParse(which).success ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > 20
  ) {
    return fail("invalid");
  }
  const column = which === "breakfast" ? "guest_breakfast" : "guest_dinner";
  if (!session.member.isManager)
    return ask(session, memberId, date, { [column]: count });
  const { data, error } = await session.supabase
    .from("meals")
    .update(
      column === "guest_breakfast"
        ? { guest_breakfast: count }
        : { guest_dinner: count },
    )
    .eq("member_id", memberId)
    .eq("date", date)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed");
  await changed();
  return ok();
}

/** Default on/off for future days. Members change their own; managers anyone's. */
export async function setDefaults(
  memberId: string,
  breakfast: boolean,
  dinner: boolean,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (!id.safeParse(memberId).success) return fail("invalid");
  if (memberId !== session.member.id && !session.member.isManager)
    return fail("not_manager");
  if (!session.member.isManager) {
    const { data, error } = await session.supabase.rpc(
      "request_default_change",
      { p_breakfast: breakfast, p_dinner: dinner },
    );
    if (error) return fail(errorKey(error));
    await changed();
    return data === "pending" ? sent() : ok();
  }
  const { data, error } = await session.supabase
    .from("mess_members")
    .update({ default_breakfast: breakfast, default_dinner: dinner })
    .eq("id", memberId)
    .eq("mess_id", session.member.messId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed"); // nothing matched: stale page or already changed
  await changed();
  return ok();
}

const awaySchema = z
  .object({ memberId: id, from: isoDate, to: isoDate })
  .refine((v) => v.from <= v.to && v.to <= addDays(v.from, 92));

/** Away plan: every meal (and guest) off between two dates. Members only change days that aren't locked yet. */
export async function setAway(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  const input = awaySchema.safeParse(Object.fromEntries(form));
  if (!input.success) return fail("invalid");
  const { memberId, from, to } = input.data;
  if (memberId !== session.member.id && !session.member.isManager)
    return fail("not_manager");

  const cutoffs = await getCutoffs(session.supabase, session.member.messId);
  const now = new Date();
  if (!session.member.isManager) {
    // Members ask for each day that's still open; the owner or a manager approves.
    const firstOpen = {
      breakfast: nextOpenDate("breakfast", cutoffs, now),
      dinner: nextOpenDate("dinner", cutoffs, now),
    };
    let asked = false;
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const change: Record<string, number> = {};
      if (day >= firstOpen.breakfast)
        Object.assign(change, { breakfast: 0, guest_breakfast: 0 });
      if (day >= firstOpen.dinner)
        Object.assign(change, { dinner: 0, guest_dinner: 0 });
      if (Object.keys(change).length === 0) continue;
      const result = await ask(session, memberId, day, change, false);
      if (!result.ok && result.error !== "not_allowed") return result; // not_allowed: not in the mess that day
      if (result.ok && result.pending) asked = true;
    }
    await changed();
    return asked ? sent() : ok();
  }
  for (const which of ["breakfast", "dinner"] as const) {
    const firstOpen = nextOpenDate(which, cutoffs, now);
    const start =
      session.member.isManager || from > firstOpen ? from : firstOpen;
    if (start > to) continue;
    const { error } = await session.supabase
      .from("meals")
      .update(
        which === "breakfast"
          ? { breakfast: 0, guest_breakfast: 0 }
          : { dinner: 0, guest_dinner: 0 },
      )
      .eq("member_id", memberId)
      .gte("date", start)
      .lte("date", to);
    if (error) return fail(errorKey(error));
  }
  await changed();
  return ok();
}

type MemberSession = NonNullable<Awaited<ReturnType<typeof memberSession>>>;

/** A member's own change, sent for approval (src: request_meal_change). */
async function ask(
  session: MemberSession,
  memberId: string,
  date: string,
  change: Record<string, number>,
  refresh = true,
): Promise<ActionResult> {
  if (memberId !== session.member.id) return fail("not_manager");
  const { data, error } = await session.supabase.rpc("request_meal_change", {
    p_date: date,
    p_change: change,
  });
  if (error) return fail(errorKey(error));
  if (refresh) await changed();
  return data === "pending" ? sent() : ok();
}

/** The owner or a manager approves or rejects a member's meal change. */
export async function decideMealRequest(
  requestId: string,
  approve: boolean,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session?.member.isManager) return fail("not_manager");
  if (!id.safeParse(requestId).success) return fail("invalid");
  const { error } = await session.supabase.rpc("decide_meal_request", {
    p_id: requestId,
    p_approve: approve,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

/** A member takes back their request while it waits. */
export async function cancelMealRequest(
  requestId: string,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (!id.safeParse(requestId).success) return fail("invalid");
  const { error } = await session.supabase.rpc("cancel_meal_request", {
    p_id: requestId,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

/**
 * One meal of one day, value and guests together (the Today cards save once per change, so rapid on/off taps
 * can't send a stream of requests). Members ask; the owner and managers change it at once.
 */
export async function setMealDay(
  memberId: string,
  date: string,
  which: string,
  value: number,
  guests: number,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (
    !id.safeParse(memberId).success ||
    !isoDate.safeParse(date).success ||
    !meal.safeParse(which).success ||
    ![0, 0.5, 1].includes(value) ||
    !Number.isInteger(guests) ||
    guests < 0 ||
    guests > 20
  )
    return fail("invalid");
  const m = which as "breakfast" | "dinner";
  const guestColumn = m === "breakfast" ? "guest_breakfast" : "guest_dinner";
  if (!session.member.isManager)
    return ask(session, memberId, date, { [m]: value, [guestColumn]: guests });
  const { data, error } = await session.supabase
    .from("meals")
    .update(
      m === "breakfast"
        ? { breakfast: value, guest_breakfast: guests }
        : { dinner: value, guest_dinner: guests },
    )
    .eq("member_id", memberId)
    .eq("date", date)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed");
  await changed();
  return ok();
}
