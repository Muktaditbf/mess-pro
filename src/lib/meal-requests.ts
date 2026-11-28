import "server-only";
import type { getSession } from "@/lib/auth";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

export type MealRequest = {
  id: string;
  memberId: string;
  kind: "day" | "default";
  date: string | null;
  change: {
    breakfast?: number;
    dinner?: number;
    guest_breakfast?: number;
    guest_dinner?: number;
    default_breakfast?: boolean;
    default_dinner?: boolean;
  };
};

/** Meal changes members asked for that wait for the owner or a manager, oldest first. */
export async function pendingMealRequests(
  session: Session,
  messId: string,
): Promise<MealRequest[]> {
  const { data } = await session.supabase
    .from("meal_requests")
    .select("id, member_id, kind, date, change")
    .eq("mess_id", messId)
    .eq("status", "pending")
    .order("created_at")
    .throwOnError();
  return (data ?? []).map((r) => ({
    id: r.id,
    memberId: r.member_id,
    kind: r.kind as "day" | "default",
    date: r.date,
    change: r.change as MealRequest["change"],
  }));
}
