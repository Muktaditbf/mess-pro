import "server-only";
import type { requireMember } from "@/lib/auth";
import { activePeople, billCategories } from "@/lib/people";
import { loadReport } from "@/lib/report";

type MemberSession = Awaited<ReturnType<typeof requireMember>>;

/** What every Money tab needs: the month's report, the people in forms, bill types and every name ever used. */
export async function loadMoney(session: MemberSession, requested?: string) {
  const { member, supabase } = session;
  const [loaded, people, categories, { data: all }] = await Promise.all([
    loadReport(session, requested),
    activePeople(session, member.messId),
    billCategories(session, member.messId),
    // Everyone who ever belonged to the mess, so old entries still show a name.
    supabase
      .from("mess_members")
      .select("id, display_name")
      .eq("mess_id", member.messId)
      .throwOnError(),
  ]);
  const names = Object.fromEntries(
    (all ?? []).map((m) => [m.id, m.display_name]),
  );
  return { ...loaded, people, categories, names };
}
