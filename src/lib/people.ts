import "server-only";
import { getTranslations } from "next-intl/server";
import type { getSession } from "@/lib/auth";
import { dhakaToday } from "@/lib/format";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/** Members who can be picked in forms (not yet left), in join order. */
export async function activePeople(session: Session, messId: string) {
  const { data } = await session.supabase
    .from("mess_members")
    .select("id, display_name")
    .eq("mess_id", messId)
    .or(`left_on.is.null,left_on.gte.${dhakaToday()}`)
    .order("sort_order")
    .order("joined_on");
  return (data ?? []).map((m) => ({ id: m.id, name: m.display_name }));
}

/** Bill types with built-in ones translated. */
export async function billCategories(session: Session, messId: string) {
  const tc = await getTranslations("categories");
  const { data } = await session.supabase
    .from("bill_categories")
    .select("id, key, name")
    .eq("mess_id", messId)
    .order("key", { nullsFirst: false })
    .order("name");
  // Built-in types in a familiar order (rent first), then the mess's own types.
  const order = ["rent", "gas", "electricity", "internet", "cook", "other"];
  const rank = (key: string | null) =>
    key ? order.indexOf(key) : order.length;
  return (data ?? [])
    .toSorted((a, b) => rank(a.key) - rank(b.key))
    .map((c) => ({
      id: c.id,
      key: c.key,
      label: c.key ? tc(c.key as "rent") : (c.name ?? ""),
    }));
}
