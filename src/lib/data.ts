import "server-only";
import { dhakaToday } from "@/lib/format";
import type { Cutoffs } from "@/lib/meals/cutoff";
import type { RawMonth } from "@/lib/month-report";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

// Works with both the signed-in client and the service-role client.
type Supabase = SupabaseClient<Database>;
export type MonthRow = {
  id: string;
  year: number;
  month: number;
  status: "open" | "closed";
};

export async function getCutoffs(
  supabase: Supabase,
  messId: string,
): Promise<Cutoffs> {
  const { data } = await supabase
    .from("messes")
    .select("breakfast_cutoff, dinner_cutoff")
    .eq("id", messId)
    .single()
    .throwOnError();
  return {
    breakfast: data?.breakfast_cutoff ?? "22:00",
    dinner: data?.dinner_cutoff ?? "15:00",
  };
}

export async function getBillsMode(
  supabase: Supabase,
  messId: string,
): Promise<"pool" | "separate"> {
  const { data } = await supabase
    .from("messes")
    .select("bills_mode")
    .eq("id", messId)
    .single()
    .throwOnError();
  return data.bills_mode === "pool" ? "pool" : "separate";
}

export async function listMonths(
  supabase: Supabase,
  messId: string,
): Promise<MonthRow[]> {
  const { data } = await supabase
    .from("months")
    .select("id, year, month, status")
    .eq("mess_id", messId)
    .order("year", { ascending: false })
    .order("month", { ascending: false })
    .throwOnError();
  return data ?? [];
}

/** "2026-11" from ?month=, else the current Dhaka month; falls back to the newest month that exists. */
export function pickMonth(
  months: MonthRow[],
  requested: string | undefined,
): MonthRow | undefined {
  const key = (m: MonthRow) => `${m.year}-${String(m.month).padStart(2, "0")}`;
  const wanted =
    requested && /^\d{4}-\d{2}$/.test(requested)
      ? requested
      : dhakaToday().slice(0, 7);
  return (
    months.find((m) => key(m) === wanted) ??
    months.find((m) => key(m) <= wanted) ??
    months[0]
  );
}

export const monthKey = (m: { year: number; month: number }) =>
  `${m.year}-${String(m.month).padStart(2, "0")}`;

type CategoryLabel = (category: {
  key: string | null;
  name: string | null;
}) => string;

// The JSON built by private.month_json (supabase/migrations/20261125130000_month_data.sql).
type MonthJson = {
  members: {
    id: string;
    display_name: string;
    role: "manager" | "member";
    user_id: string | null;
    joined_on: string;
    left_on: string | null;
  }[];
  meals: {
    member_id: string;
    date: string;
    breakfast: number;
    dinner: number;
    guest_breakfast: number;
    guest_dinner: number;
    breakfast_set: boolean;
    dinner_set: boolean;
  }[];
  bazar: {
    id: string;
    date: string;
    amount_poisha: number;
    note: string | null;
    paid_by_member_id: string | null;
    status: "pending" | "approved" | "rejected";
    created_by: string | null;
    receipt_path: string | null;
    shopper_ids: string[];
    import_key: string | null;
  }[];
  bills: {
    id: string;
    category_id: string;
    amount_poisha: number;
    note: string | null;
    paid_by_member_id: string | null;
    recurring: boolean;
    split: "days" | "custom";
    import_key: string | null;
    bill_categories: { key: string | null; name: string | null };
    bill_shares: { member_id: string; amount_poisha: number }[];
  }[];
  deposits: {
    id: string;
    member_id: string;
    date: string;
    amount_poisha: number;
    type: "deposit" | "refund";
    method: "cash" | "bkash" | "nagad" | "other";
    trx_id: string | null;
    note: string | null;
    status: "pending" | "approved" | "rejected";
    created_by: string | null;
    import_key: string | null;
    /** Set when the deposit was made by a bazar paid from the shopper's own money. */
    bazar_entry_id: string | null;
  }[];
  opening: { member_id: string; amount_poisha: number }[];
  payments: {
    id: string;
    bill_id: string;
    member_id: string;
    amount_poisha: number;
    paid_on: string;
    status: "pending" | "approved" | "rejected";
    created_by: string | null;
  }[];
};
type MessJson = {
  breakfast_cutoff: string;
  dinner_cutoff: string;
  bills_mode: string;
};

function toRawMonth(
  month: MonthRow,
  mess: MessJson,
  data: MonthJson,
  categoryLabel: CategoryLabel,
): RawMonth {
  return {
    year: month.year,
    month: month.month,
    status: month.status,
    members: data.members.map((m) => ({
      id: m.id,
      name: m.display_name,
      role: m.role,
      isOffline: m.user_id === null,
      joinedOn: m.joined_on,
      leftOn: m.left_on,
    })),
    meals: data.meals.map((m) => ({
      memberId: m.member_id,
      date: m.date,
      breakfast: Number(m.breakfast),
      dinner: Number(m.dinner),
      guestBreakfast: m.guest_breakfast,
      guestDinner: m.guest_dinner,
      breakfastSet: m.breakfast_set,
      dinnerSet: m.dinner_set,
    })),
    bazar: data.bazar.map((b) => ({
      id: b.id,
      date: b.date,
      amount: b.amount_poisha,
      note: b.note,
      paidBy: b.paid_by_member_id,
      status: b.status,
      createdBy: b.created_by,
      receiptPath: b.receipt_path,
      shopperIds: b.shopper_ids,
      importKey: b.import_key,
    })),
    bills: data.bills.map((b) => ({
      id: b.id,
      categoryId: b.category_id,
      category: categoryLabel(b.bill_categories),
      amount: b.amount_poisha,
      note: b.note,
      paidBy: b.paid_by_member_id,
      recurring: b.recurring,
      importKey: b.import_key,
      shares:
        b.split === "custom"
          ? Object.fromEntries(
              b.bill_shares.map((x) => [x.member_id, x.amount_poisha]),
            )
          : null,
    })),
    deposits: data.deposits.map((d) => ({
      id: d.id,
      memberId: d.member_id,
      date: d.date,
      amount: d.amount_poisha,
      type: d.type,
      method: d.method,
      trxId: d.trx_id,
      note: d.note,
      status: d.status,
      createdBy: d.created_by,
      importKey: d.import_key,
      bazarEntryId: d.bazar_entry_id,
    })),
    openingBalances: Object.fromEntries(
      data.opening.map((o) => [o.member_id, o.amount_poisha]),
    ),
    billsMode: mess.bills_mode === "pool" ? "pool" : "separate",
    cutoffs: { breakfast: mess.breakfast_cutoff, dinner: mess.dinner_cutoff },
    billPayments: data.payments.map((p) => ({
      id: p.id,
      billId: p.bill_id,
      memberId: p.member_id,
      amount: p.amount_poisha,
      paidOn: p.paid_on,
      status: p.status,
      createdBy: p.created_by,
    })),
  };
}

/** One month's data (members, meals, entries, bills, payments) in a single database call. */
export async function loadMonth(
  supabase: Supabase,
  _messId: string,
  month: MonthRow,
  categoryLabel: CategoryLabel,
): Promise<RawMonth> {
  const { data } = await supabase
    .rpc("get_month", { p_month_id: month.id })
    .throwOnError();
  const json = data as unknown as { mess: MessJson; data: MonthJson };
  return toRawMonth(month, json.mess, json.data, categoryLabel);
}

/**
 * Everything a page needs in one database call: the mess's months (newest first), its meal cutoffs, and the
 * asked-for month ("YYYY-MM", default this month, see pickMonth) with its data.
 */
export async function loadPage(
  supabase: Supabase,
  messId: string,
  requested: string | undefined,
  categoryLabel: CategoryLabel,
) {
  const { data } = await supabase
    .rpc("get_month_data", {
      p_mess_id: messId,
      p_month: (requested && /^\d{4}-\d{2}$/.test(requested)
        ? requested
        : null) as string,
    })
    .throwOnError();
  const json = data as unknown as {
    months: MonthRow[];
    mess: MessJson;
    month: MonthRow | null;
    data: MonthJson | null;
  };
  return {
    months: json.months,
    cutoffs: {
      breakfast: json.mess.breakfast_cutoff,
      dinner: json.mess.dinner_cutoff,
    } as Cutoffs,
    month: json.month,
    raw:
      json.month && json.data
        ? toRawMonth(json.month, json.mess, json.data, categoryLabel)
        : null,
  };
}
