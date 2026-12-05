import { describe, expect, it } from "vitest";
import { buildMonthReport, type RawMonth } from "@/lib/month-report";

const member = (
  id: string,
  joinedOn = "2026-10-01",
  leftOn: string | null = null,
) => ({
  id,
  name: id,
  role: "member" as const,
  isOffline: false,
  joinedOn,
  leftOn,
});
const meal = (
  memberId: string,
  date: string,
  b = 1,
  d = 1,
  gb = 0,
  gd = 0,
) => ({
  memberId,
  date,
  breakfast: b,
  dinner: d,
  guestBreakfast: gb,
  guestDinner: gd,
});

const raw: RawMonth = {
  year: 2026,
  month: 11,
  status: "open",
  members: [
    member("A"),
    member("B", "2026-11-16"),
    member("Gone", "2026-01-01", "2026-09-30"),
  ],
  meals: [
    meal("A", "2026-11-01"),
    meal("A", "2026-11-02", 1, 0, 0, 2),
    meal("B", "2026-11-16", 0, 1),
    meal("Gone", "2026-11-01"), // ignored: not in the mess this month
  ],
  bazar: [
    {
      id: "x",
      date: "2026-11-02",
      amount: 60000,
      note: null,
      paidBy: null,
      status: "approved",
      createdBy: null,
      receiptPath: null,
      shopperIds: [],
    },
    {
      id: "y",
      date: "2026-11-03",
      amount: 99900,
      note: null,
      paidBy: null,
      status: "pending",
      createdBy: null,
      receiptPath: null,
      shopperIds: [],
    },
  ],
  bills: [],
  deposits: [],
  openingBalances: {},
};

describe("month report", () => {
  const r = buildMonthReport(raw);

  it("lists every day of the month", () => {
    expect(r.days).toHaveLength(30);
    expect(r.days[0]).toBe("2026-11-01");
    expect(r.days[29]).toBe("2026-11-30");
  });

  it("includes only members who were in the mess this month", () => {
    expect(r.members.map((m) => m.id)).toEqual(["A", "B"]);
    expect(r.members[1].daysStayed).toBe(15);
  });

  it("counts each person's meals including guests, per day and in total", () => {
    expect(r.members[0].meals).toEqual({
      breakfast: 2,
      dinner: 1,
      guests: 2,
      total: 5,
    });
    expect(r.members[1].meals.total).toBe(1);
    expect(r.dayTotals["2026-11-02"].total).toBe(3);
    expect(r.totals.total).toBe(6);
    expect(r.grid.A["2026-11-02"].guestDinner).toBe(2);
  });

  it("uses only approved bazar for money, and counts what's pending", () => {
    expect(r.ledger.totalBazar).toBe(60000);
    expect(r.ledger.mealRate).toBe(10000);
    expect(r.pendingCount).toBe(1);
  });

  it("keeps someone who left but still carries a balance", () => {
    const withBalance = buildMonthReport({
      ...raw,
      openingBalances: { Gone: 5000 },
    });
    expect(withBalance.members.map((m) => m.id)).toContain("Gone");
    expect(
      withBalance.members.find((m) => m.id === "Gone")!.ledger.balance,
    ).toBe(5000);
  });

  it("keeps someone who left earlier when a deposit this month names them (no crash)", () => {
    const late = buildMonthReport({
      ...raw,
      deposits: [
        {
          id: "d",
          memberId: "Gone",
          date: "2026-11-05",
          amount: 20000,
          type: "deposit",
          method: "cash",
          trxId: null,
          note: null,
          status: "approved",
          createdBy: null,
        },
      ],
    });
    const gone = late.members.find((m) => m.id === "Gone")!;
    expect(gone.ledger.balance).toBe(20000);
    expect(gone.daysStayed).toBe(0);
  });

  it("counts a meal once someone chose it or its cutoff passed; untouched future meals count 0", () => {
    const cutoffs = { breakfast: "23:59", dinner: "14:00" };
    const unset = (m: RawMonth["meals"][number]) => ({
      ...m,
      breakfastSet: false,
      dinnerSet: false,
    });
    const month: RawMonth = {
      ...raw,
      cutoffs,
      meals: [
        unset(meal("A", "2026-11-01")), // both locked by now → counted
        { ...unset(meal("A", "2026-11-02", 1, 0, 0, 2)), breakfastSet: true }, // chosen ahead → counted
        unset(meal("B", "2026-11-16", 0, 1)),
      ],
    };
    // 1 Nov 15:00 Dhaka: 1 Nov breakfast (locked 31 Oct 23:59) and dinner (14:00) are locked; 2 Nov is not.
    const at = new Date("2026-11-01T15:00:00+06:00");
    const r = buildMonthReport(month, { now: at });
    expect(r.grid.A["2026-11-01"].open).toEqual({
      breakfast: false,
      dinner: false,
    });
    expect(r.grid.A["2026-11-02"].open).toEqual({
      breakfast: false,
      dinner: true,
    });
    expect(r.members[0].meals.total).toBe(2 + 1 + 2); // day 1 + chosen breakfast + guests
    expect(r.grid.B["2026-11-16"].open).toEqual({
      breakfast: true,
      dinner: true,
    });
    expect(r.members[1].meals.total).toBe(0);
    // Just before 2 Nov breakfast locks (1 Nov 23:59): still open. After: it counts.
    const later = buildMonthReport(
      { ...month, meals: [unset(meal("A", "2026-11-02"))] },
      { now: new Date("2026-11-02T00:00:00+06:00") },
    );
    expect(later.grid.A["2026-11-02"].open).toEqual({
      breakfast: false,
      dinner: true,
    });
    // A finished month (no `now`) counts everything.
    expect(buildMonthReport(month).totals.total).toBe(2 + 3 + 1);
  });
});

describe("bills collected separately", () => {
  const separate = buildMonthReport({
    ...raw,
    billsMode: "separate",
    bills: [
      {
        id: "rent",
        categoryId: "c",
        category: "Rent",
        amount: 90000,
        note: null,
        paidBy: "A", // the collector
        recurring: true,
        shares: { A: 50000, B: 40000 },
      },
    ],
    billPayments: [
      {
        id: "p1",
        billId: "rent",
        memberId: "A",
        amount: 50000,
        paidOn: "2026-11-02",
        status: "approved",
        createdBy: null,
      },
      {
        id: "p2",
        billId: "rent",
        memberId: "B",
        amount: 10000,
        paidOn: "2026-11-03",
        status: "approved",
        createdBy: null,
      },
      {
        id: "p3",
        billId: "rent",
        memberId: "B",
        amount: 30000,
        paidOn: "2026-11-04",
        status: "pending",
        createdBy: null,
      },
      {
        id: "p4",
        billId: "rent",
        memberId: "B",
        amount: 99900,
        paidOn: "2026-11-05",
        status: "rejected",
        createdBy: null,
      },
    ],
  });

  it("shows each person's share, what they paid and what waits for a check", () => {
    expect(separate.billBoard[0]).toEqual({
      A: { share: 50000, paid: 50000, pending: 0 },
      B: { share: 40000, paid: 10000, pending: 30000 },
    });
    expect(separate.billDue).toEqual({ A: 0, B: 30000 });
  });

  it("keeps the bills out of the meal balances", () => {
    expect(separate.members.map((m) => m.ledger.balance)).toEqual(
      buildMonthReport(raw).members.map((m) => m.ledger.balance),
    );
  });
});

describe("bazar paid from someone's own money", () => {
  const base: RawMonth = {
    ...raw,
    bazar: [],
    deposits: [],
    bills: [],
    billPayments: [],
    openingBalances: {},
  };
  const bazar = (paidBy: string | null) => ({
    id: "own",
    date: "2026-11-02",
    amount: 50000,
    note: null,
    paidBy,
    status: "approved" as const,
    createdBy: null,
    receiptPath: null,
    shopperIds: ["A"],
  });
  const deposit = (over: object = {}) => ({
    id: "d",
    memberId: "A",
    date: "2026-11-02",
    amount: 50000,
    type: "deposit" as const,
    method: "cash" as const,
    trxId: null,
    note: null,
    status: "approved" as const,
    createdBy: null,
    ...over,
  });

  it("credits the shopper once (through the linked deposit) and leaves cash in hand alone", () => {
    const own = buildMonthReport({
      ...base,
      bazar: [bazar("A")],
      deposits: [deposit({ bazarEntryId: "own" })],
    });
    // The same money done by hand: a deposit, and the bazar from mess cash.
    const byHand = buildMonthReport({
      ...base,
      bazar: [bazar(null)],
      deposits: [deposit()],
    });
    const none = buildMonthReport(base);
    expect(own.ledger.members.map((m) => m.balance)).toEqual(
      byHand.ledger.members.map((m) => m.balance),
    );
    expect(own.ledger.cashInHand).toBe(none.ledger.cashInHand);
    expect(own.ledger.members.find((m) => m.id === "A")!.credits).toBe(50000);
  });

  it("a waiting linked deposit isn't a second thing to approve", () => {
    const report = buildMonthReport({
      ...base,
      bazar: [{ ...bazar("A"), status: "pending" }],
      deposits: [deposit({ bazarEntryId: "own", status: "pending" })],
    });
    expect(report.pendingCount).toBe(1);
  });
});
