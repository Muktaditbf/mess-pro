// One month as rows of cells. The Excel export and the Google Sheet both use this, so they always match.
import { countedTotal, notYet, type MonthReport } from "./index";

export type Cell = string | number;
export type SheetLabels = {
  note: string;
  title: string; // "Nirala Mess, November 2026"
  status: string;
  summary: string;
  mealRate: string;
  totalMeals: string;
  bazar: string;
  bills: string;
  deposits: string;
  cashInHand: string;
  balances: string;
  member: string;
  days: string;
  meals: string;
  mealCost: string;
  billsShare: string;
  billsDue: string;
  collector: string;
  paidIn: string;
  opening: string;
  balance: string;
  total: string;
  mealSheet: string;
  date: string;
  amount: string;
  what: string;
  shoppedBy: string;
  paidFrom: string;
  split: string;
  byDays: string;
  messCash: string;
  entryStatus: (status: "pending" | "approved" | "rejected") => string;
  type: string;
  note2: string;
  everyMonth: string;
  yes: string;
  methodLabel: string;
  method: (m: "cash" | "bkash" | "nagad" | "other") => string;
  depositType: (t: "deposit" | "refund") => string;
  trxId: string;
};

export type SheetRows = {
  rows: Cell[][];
  headings: number[];
  tableHeaders: number[];
  /** Row index → the bazar entry or deposit it shows (the Google Sheet brings edits to them back). */
  refs?: Record<number, { kind: "bazar" | "deposit"; id: string }>;
};

const taka = (poisha: number) => Math.round(poisha) / 100;

export function buildSheetRows(
  report: MonthReport,
  names: Record<string, string>,
  l: SheetLabels,
): SheetRows {
  const rows: Cell[][] = [];
  const headings: number[] = [];
  const tableHeaders: number[] = [];
  const refs: NonNullable<SheetRows["refs"]> = {};
  const heading = (text: string) => {
    rows.push([]);
    headings.push(rows.length);
    rows.push([text]);
  };
  const header = (cells: Cell[]) => {
    tableHeaders.push(rows.length);
    rows.push(cells);
  };
  const { ledger } = report;
  const separate = report.billsMode === "separate";
  const name = (id: string | null) => (id ? (names[id] ?? "") : l.messCash);

  rows.push([l.note]);
  headings.push(rows.length);
  rows.push([l.title, l.status]);

  heading(l.summary);
  const approvedDeposits = report.deposits.filter(
    (d) => d.status === "approved",
  );
  rows.push(
    [l.mealRate, taka(ledger.mealRate)],
    [l.totalMeals, ledger.totalMeals],
    [l.bazar, taka(ledger.totalBazar)],
    [l.bills, taka(ledger.totalBills)],
    [
      l.deposits,
      taka(
        approvedDeposits.reduce(
          (a, d) => a + (d.type === "deposit" ? d.amount : -d.amount),
          0,
        ),
      ),
    ],
    [l.cashInHand, taka(ledger.cashInHand)],
  );

  heading(l.balances);
  header([
    l.member,
    l.days,
    l.meals,
    l.mealCost,
    separate ? l.billsDue : l.billsShare,
    l.paidIn,
    l.opening,
    l.balance,
  ]);
  for (const m of report.members) {
    const g = m.ledger;
    rows.push([
      m.name,
      m.daysStayed,
      m.meals.total,
      taka(g.mealCost),
      taka(separate ? (report.billDue[m.id] ?? 0) : g.billShareTotal),
      taka(g.credits - g.openingBalance),
      taka(g.openingBalance),
      taka(g.balance),
    ]);
  }
  const sum = (f: (m: MonthReport["members"][number]) => number) =>
    report.members.reduce((a, m) => a + f(m), 0);
  rows.push([
    l.total,
    ledger.totalDays,
    ledger.totalMeals,
    taka(sum((m) => m.ledger.mealCost)),
    taka(
      sum((m) =>
        separate ? (report.billDue[m.id] ?? 0) : m.ledger.billShareTotal,
      ),
    ),
    taka(sum((m) => m.ledger.credits - m.ledger.openingBalance)),
    taka(sum((m) => m.ledger.openingBalance)),
    taka(sum((m) => m.ledger.balance)),
  ]);

  heading(l.mealSheet);
  header([l.date, ...report.members.map((m) => m.name), l.total]);
  for (const day of report.days) {
    rows.push([
      day,
      ...report.members.map((m) => {
        const c = report.grid[m.id]?.[day];
        return c && !notYet(c) ? countedTotal(c) : "";
      }),
      report.dayTotals[day].total,
    ]);
  }
  rows.push([
    l.total,
    ...report.members.map((m) => m.meals.total),
    report.totals.total,
  ]);

  heading(l.bazar);
  header([l.date, l.amount, l.what, l.shoppedBy, l.paidFrom, l.status]);
  for (const b of report.bazar) {
    refs[rows.length] = { kind: "bazar", id: b.id };
    rows.push([
      b.date,
      taka(b.amount),
      b.note ?? "",
      b.shopperIds.map((id) => names[id] ?? "").join(", "),
      name(b.paidBy),
      l.entryStatus(b.status),
    ]);
  }

  heading(l.bills);
  header(
    separate
      ? [
          l.type,
          l.amount,
          l.split,
          l.collector,
          l.billsDue,
          l.note2,
          l.everyMonth,
        ]
      : [l.type, l.amount, l.split, l.paidFrom, l.note2, l.everyMonth],
  );
  report.bills.forEach((b, i) => {
    const split = b.shares
      ? Object.entries(b.shares)
          .map(([id, share]) => `${names[id] ?? ""} ${taka(share)}`)
          .join("; ")
      : l.byDays;
    const owed = Object.values(report.billBoard[i]).reduce(
      (a, c) => a + Math.max(0, c.share - c.paid),
      0,
    );
    rows.push([
      b.category,
      taka(b.amount),
      split,
      separate ? (b.paidBy ? (names[b.paidBy] ?? "") : "") : name(b.paidBy),
      ...(separate ? [taka(owed)] : []),
      b.note ?? "",
      b.recurring ? l.yes : "",
    ]);
  });

  heading(l.deposits);
  header([
    l.date,
    l.member,
    l.type,
    l.amount,
    l.methodLabel,
    l.trxId,
    l.status,
  ]);
  for (const d of report.deposits) {
    refs[rows.length] = { kind: "deposit", id: d.id };
    rows.push([
      d.date,
      names[d.memberId] ?? "",
      l.depositType(d.type),
      taka(d.amount),
      l.method(d.method),
      d.trxId ?? "",
      l.entryStatus(d.status),
    ]);
  }

  return { rows, headings, tableHeaders, refs };
}
