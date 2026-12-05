// One month's numbers in one object. Pure: raw rows in, report out.
// Used by Today, the meal sheet, balances, show-the-math, statements, WhatsApp text, Excel and Google Sheets.
import { computeLedger, daysStayed, type LedgerResult } from "@/lib/ledger";
import { isLocked, type Cutoffs, type Meal } from "@/lib/meals/cutoff";

export type RawMember = {
  id: string;
  name: string;
  role: "manager" | "member";
  isOffline: boolean;
  joinedOn: string;
  leftOn: string | null;
};
export type RawMeal = {
  memberId: string;
  date: string;
  breakfast: number;
  dinner: number;
  guestBreakfast: number;
  guestDinner: number;
  /** Someone chose this meal (manager, approved request, import). Unset meals count only once they lock. */
  breakfastSet?: boolean;
  dinnerSet?: boolean;
};
/** A day in the grid. `open`: that meal isn't counted yet (nobody chose it and it hasn't locked). */
export type MealCell = RawMeal & {
  open: { breakfast: boolean; dinner: boolean };
};
/** What a day counts for now: meals not yet counted (open) are 0; guests count once added. */
export function countedTotal(c: MealCell): number {
  return (
    (c.open.breakfast ? 0 : c.breakfast) +
    (c.open.dinner ? 0 : c.dinner) +
    c.guestBreakfast +
    c.guestDinner
  );
}
/** Nothing counted or chosen yet: shown as "–" (blank) on the sheets. */
export const notYet = (c: MealCell) =>
  c.open.breakfast && c.open.dinner && c.guestBreakfast + c.guestDinner === 0;

export type RawBazar = {
  id: string;
  /** Who went shopping (member ids), separate from whose money paid. */
  shopperIds: string[];
  date: string;
  amount: number;
  note: string | null;
  paidBy: string | null;
  status: "pending" | "approved" | "rejected";
  createdBy: string | null;
  receiptPath: string | null;
  /** Set when the row came from an import (a new import of the month replaces it). */
  importKey?: string | null;
};
export type RawBill = {
  id: string;
  categoryId: string;
  category: string; // translated label
  amount: number;
  note: string | null;
  paidBy: string | null;
  recurring: boolean;
  /** Set amount per member; null = split by days stayed. */
  shares: Record<string, number> | null;
  importKey?: string | null;
};
export type RawDeposit = {
  id: string;
  memberId: string;
  date: string;
  amount: number;
  type: "deposit" | "refund";
  method: "cash" | "bkash" | "nagad" | "other";
  trxId: string | null;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  createdBy: string | null;
  importKey?: string | null;
  /** The bazar this deposit comes from (paid from the shopper's own money); it changes only with that bazar. */
  bazarEntryId?: string | null;
};

export type RawBillPayment = {
  id: string;
  billId: string;
  memberId: string;
  amount: number;
  paidOn: string;
  status: "pending" | "approved" | "rejected";
  createdBy: string | null;
};

/** One person's part of one bill when bills are collected separately. */
export type BillShareStatus = {
  share: number;
  /** Confirmed payments (by a manager or the bill's collector). */
  paid: number;
  /** "I paid" claims waiting for a manager or the collector. */
  pending: number;
};

export type RawMonth = {
  year: number;
  month: number;
  status: "open" | "closed";
  members: RawMember[]; // in the mess's member order
  meals: RawMeal[];
  bazar: RawBazar[];
  bills: RawBill[];
  deposits: RawDeposit[];
  openingBalances: Record<string, number>;
  /** How this mess handles bills (see LedgerInput.billsMode). Defaults to "pool" for older callers. */
  billsMode?: "pool" | "separate";
  billPayments?: RawBillPayment[];
  /** The mess's meal cutoffs, for the counting rule. */
  cutoffs?: Cutoffs;
};

export type MemberMeals = {
  breakfast: number;
  dinner: number;
  guests: number;
  total: number;
};

export type MonthReport = {
  year: number;
  month: number;
  status: "open" | "closed";
  days: string[]; // every date of the month
  members: (RawMember & {
    daysStayed: number;
    meals: MemberMeals;
    ledger: LedgerResult["members"][number];
  })[];
  /** grid[memberId][date] — missing when the member wasn't in the mess that day. */
  grid: Record<string, Record<string, MealCell>>;
  /** Per day, counted meals only. */
  dayTotals: Record<string, MemberMeals>;
  /** Counted meals only. */
  totals: MemberMeals;
  ledger: LedgerResult;
  bazar: RawBazar[];
  bills: RawBill[];
  deposits: RawDeposit[];
  pendingCount: number;
  billsMode: "pool" | "separate";
  billPayments: RawBillPayment[];
  /** Per bill (same order as `bills`), per member: share, paid, waiting. Only members with a share or a payment. */
  billBoard: Record<string, BillShareStatus>[];
  /** Per member, all bills of the month: what's still owed (share − confirmed payments, never below 0). */
  billDue: Record<string, number>;
};

function monthDays(year: number, month: number): string[] {
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return Array.from(
    { length: count },
    (_, i) => `${year}-${mm}-${String(i + 1).padStart(2, "0")}`,
  );
}

const emptyMeals = (): MemberMeals => ({
  breakfast: 0,
  dinner: 0,
  guests: 0,
  total: 0,
});

function addMeal(sum: MemberMeals, row: RawMeal) {
  sum.breakfast += row.breakfast;
  sum.dinner += row.dinner;
  sum.guests += row.guestBreakfast + row.guestDinner;
  sum.total +=
    row.breakfast + row.dinner + row.guestBreakfast + row.guestDinner;
}

/**
 * Counting rule (the user's, 2026-11-25): a meal counts if someone chose it (manager, approved request, import),
 * or once its cutoff has passed (then it's the person's regular meal). Guests count once added. With `now`
 * (and raw.cutoffs) the rule applies; without it (a finished month) every meal counts.
 */
export function buildMonthReport(
  raw: RawMonth,
  { now }: { now?: Date } = {},
): MonthReport {
  const days = monthDays(raw.year, raw.month);
  const first = days[0];
  const last = days[days.length - 1];

  // Members who were in the mess this month, still carry a balance into it, or appear in any money row
  // (a late deposit for someone who left earlier must not make the ledger reject the whole month).
  const referenced = new Set<string | null>([
    ...raw.bills.flatMap((b) => [...Object.keys(b.shares ?? {}), b.paidBy]),
    ...raw.bazar.flatMap((b) => [b.paidBy, ...b.shopperIds]),
    ...raw.deposits.map((d) => d.memberId),
    ...(raw.billPayments ?? []).map((p) => p.memberId),
  ]);
  const members = raw.members.filter(
    (m) =>
      (m.joinedOn <= last && (m.leftOn === null || m.leftOn >= first)) ||
      (raw.openingBalances[m.id] ?? 0) !== 0 ||
      referenced.has(m.id),
  );

  const grid: MonthReport["grid"] = {};
  const memberMeals: Record<string, MemberMeals> = {};
  const dayTotals: Record<string, MemberMeals> = Object.fromEntries(
    days.map((d) => [d, emptyMeals()]),
  );
  const totals = emptyMeals();
  for (const m of members) {
    grid[m.id] = {};
    memberMeals[m.id] = emptyMeals();
  }
  const stay = Object.fromEntries(members.map((m) => [m.id, m]));
  for (const row of raw.meals) {
    const m = stay[row.memberId];
    // Only meals inside the member's stay and this month count.
    if (
      !m ||
      !dayTotals[row.date] ||
      row.date < m.joinedOn ||
      (m.leftOn && row.date > m.leftOn)
    )
      continue;
    const open = (meal: Meal, set: boolean | undefined) =>
      !!now &&
      !!raw.cutoffs &&
      set === false &&
      !isLocked(row.date, meal, raw.cutoffs, now);
    const cell: MealCell = {
      ...row,
      open: {
        breakfast: open("breakfast", row.breakfastSet),
        dinner: open("dinner", row.dinnerSet),
      },
    };
    grid[row.memberId][row.date] = cell;
    const counted = {
      ...row,
      breakfast: cell.open.breakfast ? 0 : row.breakfast,
      dinner: cell.open.dinner ? 0 : row.dinner,
    };
    addMeal(dayTotals[row.date], counted);
    addMeal(memberMeals[row.memberId], counted);
    addMeal(totals, counted);
  }

  const approvedBazar = raw.bazar.filter((b) => b.status === "approved");
  const approvedDeposits = raw.deposits.filter((d) => d.status === "approved");
  const billsMode = raw.billsMode ?? "pool";
  const billPayments = raw.billPayments ?? [];
  const ledger = computeLedger({
    billsMode,
    members: members.map((m) => ({
      id: m.id,
      daysStayed: daysStayed(raw.year, raw.month, m.joinedOn, m.leftOn),
      meals: memberMeals[m.id].total,
      openingBalance: raw.openingBalances[m.id] ?? 0,
    })),
    // Bazar paid from someone's own money counts as mess cash here: their linked deposit carries the credit.
    bazar: approvedBazar.map((b) => ({ amount: b.amount, paidBy: null })),
    bills: raw.bills.map((b) => ({
      amount: b.amount,
      paidBy: b.paidBy,
      ...(b.shares ? { shares: b.shares } : {}),
    })),
    deposits: approvedDeposits.map((d) => ({
      memberId: d.memberId,
      amount: d.amount,
      type: d.type,
    })),
  });

  const billBoard = raw.bills.map((bill, i) => {
    const row: Record<string, BillShareStatus> = {};
    members.forEach((m, j) => {
      const share = ledger.members[j].billShares[i];
      if (share > 0) row[m.id] = { share, paid: 0, pending: 0 };
    });
    for (const p of billPayments) {
      if (p.billId !== bill.id || p.status === "rejected") continue;
      const cell = (row[p.memberId] ??= { share: 0, paid: 0, pending: 0 });
      if (p.status === "approved") cell.paid += p.amount;
      else cell.pending += p.amount;
    }
    return row;
  });
  const billDue: Record<string, number> = {};
  for (const row of billBoard)
    for (const [id, cell] of Object.entries(row))
      billDue[id] = (billDue[id] ?? 0) + Math.max(0, cell.share - cell.paid);

  return {
    year: raw.year,
    month: raw.month,
    status: raw.status,
    days,
    members: members.map((m, i) => ({
      ...m,
      daysStayed: ledger.members[i].daysStayed,
      meals: memberMeals[m.id],
      ledger: ledger.members[i],
    })),
    grid,
    dayTotals,
    totals,
    ledger,
    bazar: raw.bazar,
    bills: raw.bills,
    deposits: raw.deposits,
    pendingCount:
      raw.bazar.filter((b) => b.status === "pending").length +
      raw.deposits.filter((d) => d.status === "pending" && !d.bazarEntryId)
        .length,
    billsMode,
    billPayments,
    billBoard,
    billDue,
  };
}
