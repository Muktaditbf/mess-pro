import { getLocale, getTranslations } from "next-intl/server";
import type { getSession } from "@/lib/auth";
import { describe, KINDS, type AuditRow, type Kind } from "@/lib/activity";
import {
  formatDate,
  formatMonth,
  formatTaka,
  formatTime,
  formatWhen,
} from "@/lib/format";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>> & {
  member: NonNullable<
    NonNullable<Awaited<ReturnType<typeof getSession>>>["member"]
  >;
};

/** The mess activity log as plain sentences. Server Component. */
export async function ActivityList({
  session,
  limit,
  offset = 0,
  kind,
  actor,
}: {
  session: Session;
  limit: number;
  offset?: number;
  kind?: Kind;
  actor?: string;
}) {
  const { supabase, member } = session;
  const locale = await getLocale();
  const t = await getTranslations("activityLog");
  const tp = await getTranslations("activityPage");
  const tc = await getTranslations("categories");

  let query = supabase
    .from("audit_log")
    .select("id, table_name, action, actor_id, old, new, created_at")
    .eq("mess_id", member.messId)
    .neq("table_name", "opening_balances")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit - 1);
  if (kind) query = query.in("table_name", [...KINDS[kind]]);
  if (actor) query = query.eq("actor_id", actor);

  const [
    { data: rows },
    { data: members },
    { data: categories },
    { data: bills },
  ] = await Promise.all([
    query,
    supabase
      .from("mess_members")
      .select("id, user_id, display_name")
      .eq("mess_id", member.messId),
    supabase
      .from("bill_categories")
      .select("id, key, name")
      .eq("mess_id", member.messId),
    supabase
      .from("bills")
      .select("id, category_id")
      .eq("mess_id", member.messId),
  ]);
  const billCategory = new Map((bills ?? []).map((b) => [b.id, b.category_id]));

  const byMember = new Map((members ?? []).map((m) => [m.id, m]));
  const byUser = new Map(
    (members ?? [])
      .filter((m) => m.user_id)
      .map((m) => [m.user_id!, m.display_name]),
  );
  const byCategory = new Map(
    (categories ?? []).map((c) => [
      c.id,
      c.key ? tc(c.key as "rent") : (c.name ?? ""),
    ]),
  );

  const ctx = {
    actorName: (id: string | null) =>
      id ? (byUser.get(id) ?? t("someone")) : t("system"),
    memberName: (id: unknown) =>
      byMember.get(String(id))?.display_name ?? t("someone"),
    memberUserId: (id: unknown) => byMember.get(String(id))?.user_id ?? null,
    money: (p: unknown) => formatTaka(Number(p ?? 0), locale),
    date: (d: unknown) => (d ? formatDate(String(d), locale) : ""),
    time: (v: unknown) => (v ? formatTime(String(v).slice(0, 5), locale) : ""),
    month: (y: unknown, m: unknown) =>
      formatMonth(Number(y), Number(m), locale),
    mealName: (meal: "breakfast" | "dinner") => t(meal),
    category: (id: unknown) => byCategory.get(String(id)) ?? "",
    bill: (id: unknown) =>
      byCategory.get(String(billCategory.get(String(id)))) ?? t("aBill"),
  };

  const items = (rows ?? []).flatMap((row) =>
    describe(row as AuditRow, ctx).map((sentence, i) => ({
      id: `${row.id}-${i}`,
      sentence,
      at: row.created_at,
    })),
  );

  if (items.length === 0) {
    return <p className="mt-3 text-[15px] text-ink-muted">{tp("empty")}</p>;
  }
  return (
    <ul className="mt-2 divide-y divide-line border-y border-line">
      {items.map(({ id, sentence, at }) => (
        <li key={id} className="flex flex-col py-3">
          <span className="text-[15px]">
            {t(sentence.key as "other", sentence.values)}
          </span>
          <time dateTime={at} className="text-[13px] text-ink-muted">
            {formatWhen(at, locale)}
          </time>
        </li>
      ))}
    </ul>
  );
}
