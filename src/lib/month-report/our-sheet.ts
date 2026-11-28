// One month laid out the way a mess keeps its own sheet: deposits in rounds, the daily meal table (one total per
// person per day), each person's calculation, the daily bazar list and bill blocks "Rent (collector)". It's the
// "Our sheet" tab of the Excel download, and the importer reads it back (src/lib/import/detect.ts), so a month can
// go out to Excel, be edited there, and come back. With `blank`, it's a template to fill in by hand.
import { countedTotal, notYet, type MonthReport } from "./index";
import type { SheetRows } from "./sheet";

export type OurSheetLabels = {
  tabName: string; // "Our sheet"
  title: string; // "Nirala Mess, November 2026"
  deposits: string; // section heading
  sl: string;
  name: string;
  /** Column for a deposit round: "dep1 (1-8)". */
  round: (n: number, from: number, to: number) => string;
  total: string;
  mealTable: string;
  date: string;
  subTotal: string; // "Sub total meal"
  personal: string;
  deposit: string;
  cost: string;
  balance: string;
  mealRate: string;
  totalMeals: string;
  cashInHand: string;
  bazarHeading: string; // "Daily bazar cost"
  description: string;
  amount: string;
  bills: string;
  nobody: string; // collector of a bill without one
};

const taka = (poisha: number) => Math.round(poisha) / 100;

export function buildOurSheet(
  report: MonthReport,
  names: Record<string, string>,
  l: OurSheetLabels,
  { blank = false }: { blank?: boolean } = {},
): SheetRows {
  const rows: SheetRows["rows"] = [];
  const headings: number[] = [];
  const tableHeaders: number[] = [];
  const heading = (text: string) => {
    if (rows.length) rows.push([]);
    headings.push(rows.length);
    rows.push([text]);
  };
  const header = (cells: SheetRows["rows"][number]) => {
    tableHeaders.push(rows.length);
    rows.push(cells);
  };
  const people = report.members;
  const name = (id: string) => names[id] ?? "";

  headings.push(0);
  rows.push([l.title]);

  // Deposits, one column per date money came in (a "round").
  heading(l.deposits);
  const approved = report.deposits.filter((d) => d.status === "approved");
  const dates = blank ? [] : [...new Set(approved.map((d) => d.date))].sort();
  const days = report.days.length;
  const roundCols = dates.map((date, i) => {
    const from = Number(date.slice(8, 10));
    const to =
      i + 1 < dates.length ? Number(dates[i + 1].slice(8, 10)) - 1 : days;
    return l.round(i + 1, from, Math.max(from, to));
  });
  header([
    l.sl,
    l.name,
    ...(blank ? [l.round(1, 1, days)] : roundCols),
    l.total,
  ]);
  people.forEach((m, i) => {
    const perRound = dates.map((date) =>
      taka(
        approved
          .filter((d) => d.memberId === m.id && d.date === date)
          .reduce(
            (a, d) => a + (d.type === "deposit" ? d.amount : -d.amount),
            0,
          ),
      ),
    );
    rows.push(
      blank
        ? [i + 1, m.name]
        : [i + 1, m.name, ...perRound, perRound.reduce((a, b) => a + b, 0)],
    );
  });

  // The daily meal table: one total per person per day, like the hand-kept sheet.
  heading(l.mealTable);
  header([l.date, ...people.map((m) => m.name)]);
  for (const day of report.days) {
    rows.push([
      day,
      ...people.map((m) => {
        const c = report.grid[m.id]?.[day];
        return blank || !c ? "" : notYet(c) ? "" : countedTotal(c);
      }),
    ]);
  }
  if (!blank) {
    rows.push([l.subTotal, ...people.map((m) => m.meals.total)]);
  }

  if (!blank) {
    heading(l.personal);
    header([l.sl, l.name, l.deposit, l.cost, l.balance]);
    people.forEach((m, i) =>
      rows.push([
        i + 1,
        m.name,
        taka(m.ledger.credits - m.ledger.openingBalance),
        taka(m.ledger.mealCost),
        taka(m.ledger.balance),
      ]),
    );
    rows.push([]);
    rows.push([l.mealRate, taka(report.ledger.mealRate)]);
    rows.push([l.totalMeals, report.ledger.totalMeals]);
    rows.push([l.cashInHand, taka(report.ledger.cashInHand)]);
  }

  heading(l.bazarHeading);
  header([l.date, l.name, l.description, l.amount]);
  const bazar = blank
    ? []
    : report.bazar
        .filter((b) => b.status === "approved")
        .sort((a, b) => a.date.localeCompare(b.date));
  for (const b of bazar)
    rows.push([
      b.date,
      b.shopperIds.map(name).filter(Boolean).join("/"),
      b.note ?? "",
      taka(b.amount),
    ]);
  rows.push([
    l.total,
    "",
    "",
    blank ? "" : taka(bazar.reduce((a, b) => a + b.amount, 0)),
  ]);

  // Bill blocks: what each person gives toward each bill, and who collects it.
  heading(l.bills);
  for (const [i, bill] of report.bills.entries()) {
    rows.push([]);
    const collector = bill.paidBy ? name(bill.paidBy) || l.nobody : l.nobody;
    rows.push([`${bill.category} (${collector})`]);
    const shares = report.billBoard[i] ?? {};
    for (const m of people) {
      const share = shares[m.id]?.share ?? 0;
      if (blank) rows.push([m.name, ""]);
      else if (share > 0) rows.push([m.name, taka(share)]);
    }
    rows.push([l.total, blank ? "" : taka(bill.amount)]);
  }

  return { rows, headings, tableHeaders };
}
