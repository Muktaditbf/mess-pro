import { describe, expect, it } from "vitest";
import { buildMonthReport } from "@/lib/month-report";
import { buildSheetRows, type SheetLabels } from "@/lib/month-report/sheet";
import { changedMeals, changedMoney } from "@/lib/sheets/hand-edits";

// The meal part of the app's tab, as the app writes it (see the "Nov 2026" tab).
const tab = (cells: Record<string, [number | string, number | string]>) => [
  ["মিল শিট"],
  ["তারিখ", "Rafi", "Karim", "মোট"],
  ["2026-11-23", 2, 2, ""], // the reader needs at least 3 days to see a meal grid
  ["2026-11-24", 2, 2, ""],
  ...Object.entries(cells).map(([date, [a, b]]) => [date, a, b, ""]),
];

describe("bringing hand edits back from the app's tab", () => {
  it("takes only the cells a person changed, never the app's own partial counts (26 Nov 2026)", () => {
    // Written in the morning of the 26th: only breakfast had locked, so the tab shows 1 for that day.
    const written = tab({
      "2026-11-25": [2, 2],
      "2026-11-26": [1, 1],
    });
    // Later someone changes Karim's 25th to 1.5. The 26th still reads 1 but nobody touched it.
    const edited = tab({
      "2026-11-25": [2, 1.5],
      "2026-11-26": [1, 1],
    });
    expect(changedMeals(edited, written).meals).toEqual([
      { name: "Karim", date: "2026-11-25", total: 1.5 },
    ]);
  });

  it("takes a value typed into a day the app left blank (not counted yet)", () => {
    const written = tab({ "2026-11-25": [2, 2], "2026-11-28": ["", ""] });
    const edited = tab({ "2026-11-25": [2, 2], "2026-11-28": [0, ""] });
    expect(changedMeals(edited, written).meals).toEqual([
      { name: "Rafi", date: "2026-11-28", total: 0 },
    ]);
  });

  it("finds nothing when the tab is unchanged", () => {
    const written = tab({ "2026-11-25": [2, 2] });
    expect(changedMeals(written, written).meals).toEqual([]);
  });
});

describe("money corrected in the app's tab", () => {
  const labels = new Proxy({} as SheetLabels, {
    get: (_, key: string) =>
      ["entryStatus", "method", "depositType"].includes(key)
        ? (v: string) => `<${v}>`
        : `[${key}]`,
  });
  const member = (id: string, name: string) => ({
    id,
    name,
    role: "member" as const,
    isOffline: false,
    joinedOn: "2026-11-01",
    leftOn: null,
  });
  const bazar = (id: string, date: string, amount: number, note: string) => ({
    id,
    date,
    amount,
    note,
    paidBy: null,
    status: "approved" as const,
    createdBy: null,
    receiptPath: null,
    shopperIds: [],
  });
  const { rows, refs } = buildSheetRows(
    buildMonthReport({
      year: 2026,
      month: 11,
      status: "open",
      members: [member("A", "Rafi"), member("B", "Karim")],
      meals: [],
      bazar: [
        bazar("b1", "2026-11-10", 4000, "aldda,lusuni"),
        bazar("b2", "2026-11-09", 71000, "politin"),
        bazar("b3", "2026-11-08", 26000, "lau"),
      ],
      bills: [],
      deposits: [
        {
          id: "d1",
          memberId: "B",
          date: "2026-11-17",
          amount: 97000,
          type: "deposit",
          method: "cash",
          trxId: null,
          note: null,
          status: "approved",
          createdBy: null,
        },
      ],
      openingBalances: {},
    }),
    { A: "Rafi", B: "Karim" },
    labels,
  );
  const opts = { month: "2026-11", today: "2026-11-27" };
  const rowOf = (id: string) =>
    Number(Object.keys(refs!).find((k) => refs![Number(k)].id === id));
  const edit = (fn: (copy: (string | number)[][]) => void) => {
    const copy = rows.map((r) => [...r]);
    fn(copy);
    return copy;
  };

  it("takes a corrected bazar amount and description, and a deposit's amount (the 10 Nov ৳40 → ৳140 case)", () => {
    const edited = edit((t) => {
      t[rowOf("b1")][1] = 140;
      t[rowOf("b1")][2] = "aldda,lusuni, bada kopi";
      t[rowOf("d1")][3] = 900;
    });
    expect(changedMoney(edited, rows, refs!, opts)).toEqual({
      edits: [
        {
          kind: "bazar",
          id: "b1",
          date: "2026-11-10",
          amount: 14000,
          note: "aldda,lusuni, bada kopi",
        },
        { kind: "deposit", id: "d1", date: "2026-11-17", amount: 90000 },
      ],
      ignored: false,
    });
  });

  it("reads a date Google Sheets turned into a day number", () => {
    const edited = edit((t) => {
      t[rowOf("b2")][0] = 46346; // 20 Nov 2026
    });
    expect(changedMoney(edited, rows, refs!, opts).edits).toEqual([
      {
        kind: "bazar",
        id: "b2",
        date: "2026-11-20",
        amount: 71000,
        note: "politin",
      },
    ]);
  });

  it("takes nothing when a row was added or removed (rows below moved), so no amount lands on the wrong entry", () => {
    const removed = edit((t) => {
      t.splice(rowOf("b1"), 1);
    });
    expect(changedMoney(removed, rows, refs!, opts)).toEqual({
      edits: [],
      ignored: true,
    });
    const added = edit((t) => {
      t.splice(rowOf("b2"), 0, [
        "2026-11-11",
        50,
        "dim",
        "",
        "[messCash]",
        "<approved>",
      ]);
    });
    expect(changedMoney(added, rows, refs!, opts)).toEqual({
      edits: [],
      ignored: true,
    });
    // Rows swapped in place: the fixed columns still match, but each now holds its neighbour's old content.
    const swapped = edit((t) => {
      const [a, b] = [rowOf("b1"), rowOf("b2")];
      [t[a], t[b]] = [t[b], t[a]];
    });
    expect(changedMoney(swapped, rows, refs!, opts)).toEqual({
      edits: [],
      ignored: true,
    });
  });

  it("skips values that aren't a date in this month (not after today) or an amount, and keeps the good ones", () => {
    const edited = edit((t) => {
      t[rowOf("b1")][0] = "2026-11-30"; // after today
      t[rowOf("b2")][1] = "abc";
      t[rowOf("b3")][1] = "300";
    });
    expect(changedMoney(edited, rows, refs!, opts)).toEqual({
      edits: [
        {
          kind: "bazar",
          id: "b3",
          date: "2026-11-08",
          amount: 30000,
          note: "lau",
        },
      ],
      ignored: true,
    });
  });

  it("finds nothing when no money row changed", () => {
    expect(changedMoney(rows, rows, refs!, opts)).toEqual({
      edits: [],
      ignored: false,
    });
  });
});
