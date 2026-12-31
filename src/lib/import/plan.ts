// Turns what was found in a sheet (+ the manager's choices) into the plan public.apply_import runs, and a preview
// of what will change. Pure: no database here.
import type { RawMonth } from "@/lib/month-report";
import type { Found } from "./detect";
import { nameKey } from "./match";

/**
 * Who a sheet name means: a member id, "new" (add them, no account), or "skip". Keyed by nameKey(spelling), so
 * "Tanvir" and "tanvir " are one choice.
 */
export type NameChoice = string | "new" | "skip";

export type ImportChoices = {
  names: Record<string, NameChoice>;
  sections: {
    meals: boolean;
    deposits: boolean;
    bazar: boolean;
    bills: boolean;
  };
  /** The amounts listed under each bill were already collected (the usual way a sheet keeps them). */
  billsPaid: boolean;
};

export type MealCell = { b: number; d: number; gb: number; gd: number };

/**
 * A day's total from a sheet → breakfast and dinner (each 0, ½ or 1) + whole guests:
 * 2 = both, 1.5 = ½ breakfast + dinner, 1 = dinner, 0.5 = ½ dinner, 3 = both + 1 guest, 2.5 = ½ breakfast +
 * dinner + 1 guest. Only whole and half meals exist, so the result always adds up to the total.
 */
export function splitTotal(total: number): MealCell {
  if (total <= 0) return { b: 0, d: 0, gb: 0, gd: 0 };
  if (total < 2) {
    if (total === 0.5) return { b: 0, d: 0.5, gb: 0, gd: 0 };
    if (total === 1) return { b: 0, d: 1, gb: 0, gd: 0 };
    return { b: 0.5, d: 1, gb: 0, gd: 0 }; // 1.5
  }
  const half = total % 1 === 0.5;
  const guests = Math.round(total - 2 + (half ? 0.5 : 0));
  return {
    b: half ? 0.5 : 1,
    d: 1,
    gb: Math.floor(guests / 2),
    gd: Math.ceil(guests / 2),
  };
}

const poisha = (taka: number) => Math.round(taka * 100);

/** Every way the sheet writes a person, from all its tables. */
export function spellings(found: Found): string[] {
  const all = [
    ...found.meals.map((m) => m.name),
    ...found.deposits.map((d) => d.name),
    ...found.bazar.flatMap((b) => b.names),
    ...found.bills.flatMap((b) => [
      ...(b.collector ? [b.collector] : []),
      ...b.entries.map((e) => e.name),
    ]),
  ];
  const byKey = new Map<string, string>();
  for (const spelling of all.map((x) => x.trim()))
    if (nameKey(spelling) && !byKey.has(nameKey(spelling)))
      byKey.set(nameKey(spelling), spelling);
  return [...byKey.values()];
}

export type ImportPlan = {
  source: "excel" | "google" | "sheet_edits";
  new_members: { key: string; name: string; joined_on: string }[];
  joined_on: { member: string; joined_on: string }[];
  meals: ({ member: string; date: string } & MealCell)[];
  deposits:
    | {
        member: string;
        date: string;
        amount: number;
        type: "deposit" | "refund";
      }[]
    | null;
  bazar:
    { date: string; amount: number; note: string; shoppers: string[] }[] | null;
  bills:
    | {
        category_key: string | null;
        category_name: string;
        amount: number;
        collector: string | null;
        shares: Record<string, number>;
        paid: boolean;
      }[]
    | null;
  aliases: { alias: string; member: string }[];
  summary: Record<string, number>;
};

export type ImportPreview = {
  month: string;
  /** Meal cells that will change (value in the sheet differs from the app). */
  mealsChanged: number;
  mealsSame: number;
  deposits: {
    count: number;
    total: number;
    replaced: number;
    appEntered: number;
  };
  bazar: { count: number; total: number; replaced: number; appEntered: number };
  bills: { count: number; total: number; replaced: number; appEntered: number };
  /** People whose join date moves earlier so their meals fit. */
  joinDates: { name: string; from: string; to: string }[];
  newMembers: string[];
  /** Spellings left out (chosen "skip", or shoppers nobody matched). */
  skipped: string[];
};

/**
 * Builds the plan and its preview. `month` is the app's month data (members, meals, entries) for the sheet's
 * month; rows a previous import left there (importKey set) get replaced, rows entered in the app stay.
 */
export function buildPlan(
  found: Found,
  choices: ImportChoices,
  month: RawMonth,
  source: ImportPlan["source"],
): { plan: ImportPlan; preview: ImportPreview } {
  const monthKey = found.month!;
  const first = `${monthKey}-01`;
  const skipped = new Set<string>();

  // Who each spelling means: an id, "new:<n>", or null.
  const newMembers: ImportPlan["new_members"] = [];
  const ref = new Map<string, string | null>();
  for (const spelling of spellings(found)) {
    const key = nameKey(spelling);
    const choice = choices.names[key] ?? "skip";
    if (choice === "skip") {
      ref.set(key, null);
      skipped.add(spelling);
    } else if (choice === "new") {
      const newRef = `new:${newMembers.length}`;
      const dates = found.meals
        .filter((m) => nameKey(m.name) === key)
        .map((m) => m.date)
        .sort();
      newMembers.push({
        key: newRef,
        name: spelling.slice(0, 60),
        joined_on: dates[0] ?? first,
      });
      ref.set(key, newRef);
    } else {
      ref.set(key, month.members.some((m) => m.id === choice) ? choice : null);
    }
  }
  const who = (spelling: string) => ref.get(nameKey(spelling)) ?? null;

  // Meals: only cells the sheet fills in; a member whose join date is later than their first meal moves earlier.
  const meals: ImportPlan["meals"] = [];
  const earliest = new Map<string, string>();
  let mealsChanged = 0;
  let mealsSame = 0;
  if (choices.sections.meals) {
    const current = new Map(
      month.meals.map((m) => [`${m.memberId}|${m.date}`, m]),
    );
    for (const m of found.meals) {
      const member = who(m.name);
      if (!member) continue;
      const cell = splitTotal(m.total);
      meals.push({ member, date: m.date, ...cell });
      if (!earliest.has(member) || m.date < earliest.get(member)!)
        earliest.set(member, m.date);
      const now = current.get(`${member}|${m.date}`);
      const same =
        now &&
        now.breakfast === cell.b &&
        now.dinner === cell.d &&
        now.guestBreakfast === cell.gb &&
        now.guestDinner === cell.gd;
      if (same) mealsSame++;
      else mealsChanged++;
    }
  }
  const joinDates: ImportPreview["joinDates"] = [];
  const joined_on: ImportPlan["joined_on"] = [];
  for (const [member, date] of earliest) {
    const existing = month.members.find((m) => m.id === member);
    if (existing && existing.joinedOn > date) {
      joined_on.push({ member, joined_on: date });
      joinDates.push({
        name: existing.name,
        from: existing.joinedOn,
        to: date,
      });
    }
  }

  const deposits = choices.sections.deposits
    ? found.deposits.flatMap((d) => {
        const member = who(d.name);
        // Already entered as their previous due: don't count the same minus twice.
        const known =
          d.type === "refund" &&
          month.openingBalances[member ?? ""] === -poisha(d.amount);
        return member && d.date && !known
          ? [{ member, date: d.date, amount: poisha(d.amount), type: d.type }]
          : [];
      })
    : null;

  const bazar = choices.sections.bazar
    ? found.bazar.map((b) => {
        const shoppers = b.names.map(who).filter((x): x is string => !!x);
        for (const n of b.names)
          if (!who(n) && ![...skipped].some((x) => nameKey(x) === nameKey(n)))
            skipped.add(n);
        return {
          date: b.date,
          amount: poisha(b.amount),
          note: b.note.slice(0, 300),
          shoppers,
        };
      })
    : null;

  const bills = choices.sections.bills
    ? found.bills
        .map((bill) => {
          const shares: Record<string, number> = {};
          for (const e of bill.entries) {
            const member = who(e.name);
            if (member)
              shares[member] = (shares[member] ?? 0) + poisha(e.amount);
          }
          return {
            category_key: bill.categoryKey,
            category_name: bill.title.slice(0, 40),
            amount: Object.values(shares).reduce((a, b) => a + b, 0),
            collector: bill.collector ? who(bill.collector) : null,
            shares,
            paid: choices.billsPaid,
          };
        })
        .filter((b) => b.amount > 0)
    : null;

  // Remember every confirmed spelling for next time.
  const aliases = [...ref.entries()].flatMap(([key, member]) =>
    member && !member.startsWith("new:") ? [{ alias: key, member }] : [],
  );

  const sum = (rows: { amount: number }[] | null) =>
    (rows ?? []).reduce((a, r) => a + r.amount, 0);
  const notImported = (rows: { importKey?: string | null }[]) =>
    rows.filter((r) => !r.importKey).length;
  const fromImport = (rows: { importKey?: string | null }[]) =>
    rows.filter((r) => r.importKey).length;
  const plan: ImportPlan = {
    source,
    new_members: newMembers,
    joined_on,
    meals,
    deposits,
    bazar,
    bills,
    aliases,
    summary: {
      meals: meals.length,
      deposits: deposits?.length ?? 0,
      bazar: bazar?.length ?? 0,
      bills: bills?.length ?? 0,
    },
  };
  return {
    plan,
    preview: {
      month: monthKey,
      mealsChanged,
      mealsSame,
      deposits: {
        count: deposits?.length ?? 0,
        total: (deposits ?? []).reduce(
          (a, d) => a + (d.type === "refund" ? -d.amount : d.amount),
          0,
        ),
        replaced: deposits ? fromImport(month.deposits) : 0,
        appEntered: deposits ? notImported(month.deposits) : 0,
      },
      bazar: {
        count: bazar?.length ?? 0,
        total: sum(bazar),
        replaced: bazar ? fromImport(month.bazar) : 0,
        appEntered: bazar ? notImported(month.bazar) : 0,
      },
      bills: {
        count: bills?.length ?? 0,
        total: sum(bills),
        replaced: bills ? fromImport(month.bills) : 0,
        appEntered: bills ? notImported(month.bills) : 0,
      },
      joinDates,
      newMembers: newMembers.map((m) => m.name),
      skipped: [...skipped],
    },
  };
}
