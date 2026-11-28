import { describe, expect, it } from "vitest";
import { buildMonthReport } from "@/lib/month-report";
import { buildSheetRows, type SheetLabels } from "@/lib/month-report/sheet";

const labels = new Proxy({} as SheetLabels, {
  get: (_, key: string) =>
    ["entryStatus", "method", "depositType"].includes(key)
      ? (v: string) => `<${v}>`
      : `[${key}]`,
});

const report = buildMonthReport({
  year: 2026,
  month: 2,
  status: "closed",
  members: [
    {
      id: "A",
      name: "Rafi",
      role: "manager",
      isOffline: false,
      joinedOn: "2026-01-01",
      leftOn: null,
    },
    {
      id: "B",
      name: "Karim",
      role: "member",
      isOffline: false,
      joinedOn: "2026-02-15",
      leftOn: null,
    },
  ],
  meals: [
    {
      memberId: "A",
      date: "2026-02-01",
      breakfast: 1,
      dinner: 1,
      guestBreakfast: 0,
      guestDinner: 1,
    },
    {
      memberId: "B",
      date: "2026-02-15",
      breakfast: 0,
      dinner: 1,
      guestBreakfast: 0,
      guestDinner: 0,
    },
  ],
  bazar: [
    {
      id: "x",
      date: "2026-02-01",
      amount: 40000,
      note: "Rice",
      paidBy: null,
      status: "approved",
      createdBy: null,
      receiptPath: null,
      shopperIds: [],
    },
  ],
  bills: [
    {
      id: "r",
      categoryId: "c",
      category: "Rent",
      amount: 100000,
      note: null,
      paidBy: "A",
      recurring: true,
      shares: null,
    },
  ],
  deposits: [
    {
      id: "d",
      memberId: "B",
      date: "2026-02-16",
      amount: 50000,
      type: "deposit",
      method: "bkash",
      trxId: "TX1",
      note: null,
      status: "approved",
      createdBy: null,
    },
  ],
  openingBalances: {},
});

describe("sheet rows", () => {
  const { rows, headings, tableHeaders } = buildSheetRows(
    report,
    { A: "Rafi", B: "Karim" },
    labels,
  );
  const find = (first: string) => rows.find((r) => r[0] === first);

  it("starts with the note and the title", () => {
    expect(rows[0]).toEqual(["[note]"]);
    expect(rows[1]).toEqual(["[title]", "[status]"]);
    expect(headings).toContain(1);
  });

  it("puts money in taka and counts meals", () => {
    expect(find("[mealRate]")).toEqual(["[mealRate]", 100]); // ৳400 / 4 meals
    expect(find("[totalMeals]")).toEqual(["[totalMeals]", 4]);
    expect(find("[bazar]")?.[1]).toBe(400);
  });

  it("includes the balances table with a total row that matches the cash in hand", () => {
    const header = rows[tableHeaders[0]];
    expect(header[0]).toBe("[member]");
    const total = rows[tableHeaders[0] + 3];
    expect(total[0]).toBe("[total]");
    expect(total[7]).toBe(find("[cashInHand]")?.[1]);
  });

  it("includes the meal sheet with one row per day and totals", () => {
    const start = tableHeaders[1];
    expect(rows[start]).toEqual(["[date]", "Rafi", "Karim", "[total]"]);
    expect(rows[start + 1]).toEqual(["2026-02-01", 3, "", 3]);
    expect(rows[start + 15]).toEqual(["2026-02-15", "", 1, 1]);
    expect(rows[start + 29]).toEqual(["[total]", 3, 1, 4]); // February 2026 has 28 days
  });

  it("lists bazar, bills and deposits with translated values", () => {
    expect(rows).toContainEqual([
      "2026-02-01",
      400,
      "Rice",
      "",
      "[messCash]",
      "<approved>",
    ]);
    expect(rows).toContainEqual([
      "Rent",
      1000,
      "[byDays]",
      "Rafi",
      "",
      "[yes]",
    ]);
    expect(rows).toContainEqual([
      "2026-02-16",
      "Karim",
      "<deposit>",
      500,
      "<bkash>",
      "TX1",
      "<approved>",
    ]);
  });
});
