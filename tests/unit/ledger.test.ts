import { describe, expect, it } from "vitest";
import {
  allocate,
  computeLedger,
  daysStayed,
  type LedgerInput,
  type LedgerResult,
} from "@/lib/ledger";

const tk = (taka: number) => Math.round(taka * 100);

function invariantHolds(r: LedgerResult, separate = false) {
  const sum = r.members.reduce((a, m) => a + m.balance, 0);
  const unshared = r.unallocatedBazar + (separate ? 0 : r.unallocatedBills);
  return sum - unshared === r.cashInHand;
}

// A worked month, checked by hand.
const workedExample: LedgerInput = {
  members: [
    { id: "A", daysStayed: 30, meals: 50, openingBalance: 0 },
    { id: "B", daysStayed: 30, meals: 40, openingBalance: 0 },
    { id: "C", daysStayed: 30, meals: 30, openingBalance: 0 },
    { id: "D", daysStayed: 15, meals: 20, openingBalance: 0 },
  ],
  // B bought ৳1,000 of the bazar with their own money: that's a linked deposit for B, and mess-cash bazar.
  bazar: [{ amount: tk(6000) }, { amount: tk(1000) }],
  bills: [{ amount: tk(10500), paidBy: null }],
  deposits: [
    { memberId: "A", amount: tk(6000), type: "deposit" },
    { memberId: "B", amount: tk(4000), type: "deposit" },
    { memberId: "B", amount: tk(1000), type: "deposit" },
    { memberId: "C", amount: tk(5000), type: "deposit" },
    { memberId: "D", amount: tk(3000), type: "deposit" },
  ],
};

describe("worked example", () => {
  const r = computeLedger(workedExample);
  const by = (id: string) => r.members.find((m) => m.id === id)!;

  it("computes totals and the meal rate", () => {
    expect(r.totalMeals).toBe(140);
    expect(r.totalBazar).toBe(tk(7000));
    expect(r.mealRate).toBe(tk(50));
    expect(r.totalDays).toBe(105);
  });

  it("splits meal cost by meals and rent by days stayed", () => {
    expect(["A", "B", "C", "D"].map((id) => by(id).mealCost)).toEqual(
      [2500, 2000, 1500, 1000].map(tk),
    );
    expect(["A", "B", "C", "D"].map((id) => by(id).billShareTotal)).toEqual(
      [3000, 3000, 3000, 1500].map(tk),
    );
  });

  it("gives the expected balances and cash in hand", () => {
    expect(["A", "B", "C", "D"].map((id) => by(id).balance)).toEqual(
      [500, 0, 500, 500].map(tk),
    );
    expect(r.cashInHand).toBe(tk(1500));
    expect(invariantHolds(r)).toBe(true);
  });
});

describe("allocate (largest remainder)", () => {
  it("splits ৳1,000 three ways into 333.34 + 333.33 + 333.33", () => {
    expect(allocate(tk(1000), [1, 1, 1])).toEqual([33334, 33333, 33333]);
  });

  it("always adds up to the total and is deterministic", () => {
    const parts = allocate(1001, [7, 3, 5, 0, 11]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1001);
    expect(allocate(1001, [7, 3, 5, 0, 11])).toEqual(parts);
    expect(parts[3]).toBe(0);
  });

  it("gives the leftover poisha to the largest remainders, ties to the earlier member", () => {
    expect(allocate(10, [1, 2])).toEqual([3, 7]); // 3.33 / 6.67 → 3 / 7
    expect(allocate(5, [1, 1])).toEqual([3, 2]);
  });

  it("returns zeros when every weight is zero", () => {
    expect(allocate(500, [0, 0])).toEqual([0, 0]);
  });

  it("rejects fractional money and negative weights", () => {
    expect(() => allocate(10.5, [1])).toThrow();
    expect(() => allocate(10, [-1, 2])).toThrow();
  });
});

describe("daysStayed", () => {
  it("counts the whole month", () => {
    expect(daysStayed(2026, 11, "2026-01-10", null)).toBe(30);
    expect(daysStayed(2028, 2, "2027-05-01", null)).toBe(29); // leap year
  });

  it("counts from the join date and up to the leave date, inclusive", () => {
    expect(daysStayed(2026, 11, "2026-11-16", null)).toBe(15);
    expect(daysStayed(2026, 11, "2026-10-01", "2026-11-10")).toBe(10);
    expect(daysStayed(2026, 11, "2026-11-05", "2026-11-05")).toBe(1);
  });

  it("is zero when the stay doesn't touch the month", () => {
    expect(daysStayed(2026, 11, "2026-12-01", null)).toBe(0);
    expect(daysStayed(2026, 11, "2026-09-01", "2026-10-31")).toBe(0);
  });
});

describe("edge cases", () => {
  it("leaves bazar unallocated when nobody ate", () => {
    const r = computeLedger({
      members: [{ id: "A", daysStayed: 30, meals: 0, openingBalance: 0 }],
      bazar: [{ amount: tk(500) }],
      bills: [],
      deposits: [{ memberId: "A", amount: tk(1000), type: "deposit" }],
    });
    expect(r.mealRate).toBe(0);
    expect(r.members[0].mealCost).toBe(0);
    expect(r.unallocatedBazar).toBe(tk(500));
    expect(invariantHolds(r)).toBe(true);
  });

  it("charges no bills to a member with zero days stayed", () => {
    const r = computeLedger({
      members: [
        { id: "A", daysStayed: 30, meals: 10, openingBalance: 0 },
        { id: "B", daysStayed: 0, meals: 0, openingBalance: tk(200) },
      ],
      bazar: [],
      bills: [{ amount: tk(3000), paidBy: null }],
      deposits: [],
    });
    expect(r.members[1].billShareTotal).toBe(0);
    expect(r.members[1].balance).toBe(tk(200));
    expect(r.members[0].billShareTotal).toBe(tk(3000));
    expect(invariantHolds(r)).toBe(true);
  });

  it("reduces balance and cash in hand by a refund", () => {
    const r = computeLedger({
      members: [{ id: "A", daysStayed: 30, meals: 0, openingBalance: tk(800) }],
      bazar: [],
      bills: [],
      deposits: [{ memberId: "A", amount: tk(800), type: "refund" }],
    });
    expect(r.members[0].balance).toBe(0);
    expect(r.cashInHand).toBe(0);
  });

  it("carries closing balances into the next month as opening balances", () => {
    const nov = computeLedger(workedExample);
    const dec = computeLedger({
      members: nov.members.map((m) => ({
        id: m.id,
        daysStayed: 31,
        meals: 0,
        openingBalance: m.balance,
      })),
      bazar: [],
      bills: [],
      deposits: [],
    });
    expect(dec.members.map((m) => m.balance)).toEqual(
      nov.members.map((m) => m.balance),
    );
    expect(dec.cashInHand).toBe(nov.cashInHand);
  });

  it("rejects entries for unknown members and non-positive amounts", () => {
    const base = {
      members: [{ id: "A", daysStayed: 1, meals: 1, openingBalance: 0 }],
      bills: [],
      deposits: [],
    };
    expect(() =>
      computeLedger({
        ...base,
        bazar: [],
        bills: [{ amount: 100, paidBy: "Z" }],
      }),
    ).toThrow();
    expect(() => computeLedger({ ...base, bazar: [{ amount: 0 }] })).toThrow();
    expect(() =>
      computeLedger({
        ...base,
        bazar: [],
        deposits: [{ memberId: "A", amount: -5, type: "deposit" }],
      }),
    ).toThrow();
    expect(() =>
      computeLedger({
        ...base,
        members: [{ id: "A", daysStayed: 1, meals: -1, openingBalance: 0 }],
        bazar: [],
      }),
    ).toThrow();
    expect(() => allocate(-1, [1])).toThrow();
  });

  it("leaves bills unallocated when nobody stayed", () => {
    const r = computeLedger({
      members: [{ id: "A", daysStayed: 0, meals: 0, openingBalance: 0 }],
      bazar: [],
      bills: [{ amount: tk(900), paidBy: "A" }],
      deposits: [],
    });
    expect(r.unallocatedBills).toBe(tk(900));
    expect(r.members[0].balance).toBe(tk(900));
    expect(invariantHolds(r)).toBe(true);
  });
});

describe("balance invariant (randomised)", () => {
  // Small seeded generator so failures are reproducible.
  let seed = 42;
  const rand = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed % n;
  };

  it("sum of balances equals cash in hand for 500 random months", () => {
    for (let run = 0; run < 500; run++) {
      const members = Array.from({ length: 1 + rand(12) }, (_, i) => ({
        id: `m${i}`,
        daysStayed: rand(32),
        meals: rand(70),
        openingBalance: rand(200000) - 100000,
      }));
      const who = () =>
        rand(3) === 0 ? null : members[rand(members.length)].id;
      const separate = rand(2) === 0;
      const r = computeLedger({
        billsMode: separate ? "separate" : "pool",
        members,
        bazar: Array.from({ length: rand(30) }, () => ({
          amount: 1 + rand(500000),
        })),
        bills: Array.from({ length: rand(6) }, () => ({
          amount: 1 + rand(2000000),
          paidBy: who(),
        })),
        deposits: Array.from({ length: rand(20) }, () => ({
          memberId: members[rand(members.length)].id,
          amount: 1 + rand(1000000),
          type: rand(5) === 0 ? ("refund" as const) : ("deposit" as const),
        })),
      });
      expect(invariantHolds(r, separate)).toBe(true);
      expect(r.members.reduce((a, m) => a + m.mealCost, 0)).toBe(
        r.totalBazar - r.unallocatedBazar,
      );
    }
  });
});

describe("half meals", () => {
  it("shares bazar exactly when people eat half portions", () => {
    const r = computeLedger({
      members: [
        { id: "A", daysStayed: 30, meals: 1.5, openingBalance: 0 },
        { id: "B", daysStayed: 30, meals: 0.5, openingBalance: 0 },
      ],
      bazar: [{ amount: tk(100) }],
      bills: [],
      deposits: [],
    });
    expect(r.totalMeals).toBe(2);
    expect(r.mealRate).toBe(tk(50));
    expect(r.members.map((m) => m.mealCost)).toEqual([tk(75), tk(25)]);
  });

  it("matches the user's November sheet: ৳13,190 bazar over 212.5 meals", () => {
    const meals = [27, 40.5, 34.5, 45, 32, 33.5];
    const r = computeLedger({
      members: meals.map((m, i) => ({
        id: String(i),
        daysStayed: 30,
        meals: m,
        openingBalance: 0,
      })),
      bazar: [{ amount: tk(13190) }],
      bills: [],
      deposits: [],
    });
    expect((r.mealRate / 100).toFixed(4)).toBe("62.0706"); // the sheet shows 62.07058824
    expect(r.members.reduce((a, m) => a + m.mealCost, 0)).toBe(tk(13190));
    expect(r.members[0].mealCost).toBe(167591); // Nabil: 27 × 62.0706 = ৳1,675.91
  });

  it("rejects meals that aren't whole or half", () => {
    expect(() =>
      computeLedger({
        members: [{ id: "A", daysStayed: 1, meals: 0.3, openingBalance: 0 }],
        bazar: [],
        bills: [],
        deposits: [],
      }),
    ).toThrow();
  });
});

describe("custom bill shares", () => {
  const members = [
    { id: "A", daysStayed: 30, meals: 0, openingBalance: 0 },
    { id: "B", daysStayed: 30, meals: 0, openingBalance: 0 },
    { id: "C", daysStayed: 30, meals: 0, openingBalance: 0 },
  ];

  it("uses the set amounts instead of days, e.g. rent by room", () => {
    const r = computeLedger({
      members,
      bazar: [],
      bills: [
        {
          amount: tk(17500),
          paidBy: "A",
          shares: { A: tk(9500), B: tk(4000), C: tk(4000) },
        },
      ],
      deposits: [],
    });
    expect(r.members.map((m) => m.billShareTotal)).toEqual([
      tk(9500),
      tk(4000),
      tk(4000),
    ]);
    expect(r.members.map((m) => m.balance)).toEqual([
      tk(8000),
      -tk(4000),
      -tk(4000),
    ]);
    expect(invariantHolds(r)).toBe(true);
  });

  it("leaves people out of a bill they don't share (wifi)", () => {
    const r = computeLedger({
      members,
      bazar: [],
      bills: [
        { amount: tk(350), paidBy: null, shares: { A: tk(175), B: tk(175) } },
      ],
      deposits: [],
    });
    expect(r.members[2].billShareTotal).toBe(0);
  });

  it("rejects shares that don't add up, are negative, or name strangers", () => {
    const bill = (shares: Record<string, number>) => () =>
      computeLedger({
        members,
        bazar: [],
        bills: [{ amount: 100, paidBy: null, shares }],
        deposits: [],
      });
    expect(bill({ A: 60, B: 30 })).toThrow();
    expect(bill({ A: 150, B: -50 })).toThrow();
    expect(bill({ A: 50, Z: 50 })).toThrow();
  });

  it("doesn't count custom bills as unshared when nobody stayed", () => {
    const r = computeLedger({
      members: [{ id: "A", daysStayed: 0, meals: 0, openingBalance: 0 }],
      bazar: [],
      bills: [{ amount: 500, paidBy: null, shares: { A: 500 } }],
      deposits: [],
    });
    expect(r.unallocatedBills).toBe(0);
  });
});

describe("bills collected separately", () => {
  const separate = computeLedger({ ...workedExample, billsMode: "separate" });
  const pooled = computeLedger(workedExample);

  it("keeps bills out of the meal balances and the meal cash", () => {
    expect(separate.members.map((m) => m.balance)).toEqual(
      pooled.members.map((m) => m.balance + m.billShareTotal),
    );
    expect(separate.cashInHand).toBe(pooled.cashInHand + tk(10500));
    expect(invariantHolds(separate, true)).toBe(true);
  });

  it("still works out everyone's share of each bill (for the bills board)", () => {
    expect(separate.members.map((m) => m.billShareTotal)).toEqual(
      pooled.members.map((m) => m.billShareTotal),
    );
    expect(separate.totalBills).toBe(tk(10500));
  });

  it("ignores who paid a bill: the collector pays it with the shares", () => {
    const r = computeLedger({
      billsMode: "separate",
      members: [
        { id: "A", daysStayed: 30, meals: 10, openingBalance: 0 },
        { id: "B", daysStayed: 30, meals: 10, openingBalance: 0 },
      ],
      bazar: [{ amount: tk(1000) }],
      bills: [{ amount: tk(3840), paidBy: "A" }],
      deposits: [
        { memberId: "A", amount: tk(700), type: "deposit" },
        { memberId: "B", amount: tk(400), type: "deposit" },
      ],
    });
    expect(r.members.map((m) => m.balance)).toEqual([tk(200), -tk(100)]);
    expect(r.members[0].credits).toBe(tk(700));
    expect(r.cashInHand).toBe(tk(100));
  });
});
