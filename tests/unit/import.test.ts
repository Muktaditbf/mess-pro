import { describe, expect, it } from "vitest";
import { dateIn, detect, numberIn, type Grid } from "@/lib/import/detect";
import { matchNames, nameKey } from "@/lib/import/match";
import { buildPlan, spellings, splitTotal } from "@/lib/import/plan";
import { buildMonthReport, type RawMonth } from "@/lib/month-report";
import { buildSheetRows, type SheetLabels } from "@/lib/month-report/sheet";

// A made-up sheet laid out like a typical mess sheet: deposits in rounds (left), the meal grid (middle),
// bill blocks "title (collector)" (right) and the daily bazar list (below).
function messSheet(): Grid {
  const g: Grid = Array.from({ length: 30 }, () => []);
  const set = (r: number, c: number, v: string | number) => {
    g[r][c] = v;
  };
  // Deposits: rounds dated by the first day in brackets.
  ["Sl", "Name", "dep1(1-8)", "dep2(9-16)", "Total"].forEach((v, c) =>
    set(1, c, v),
  );
  [
    ["Rafi", 500, 300],
    ["karim vai", 1000, 0],
    ["Sabbir", 200, 250],
  ].forEach(([name, a, b], i) => {
    set(2 + i, 0, i + 1);
    set(2 + i, 1, name);
    set(2 + i, 2, a);
    set(2 + i, 3, b);
  });
  set(5, 0, "Total Deposit");
  // A personal summary below with a "Deposit" column: not a round, must be ignored.
  ["Sl", "Name", "Deposit", "Cost"].forEach((v, c) => set(7, c, v));
  set(8, 1, "Rafi");
  set(8, 2, 800);
  // Meal grid: dates, then each person's total for the day; blank = not filled in.
  ["Date", "Rafi", "Karim", "sabbir"].forEach((v, c) => set(1, 6 + c, v));
  const days = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-12-01"];
  const totals = [
    [2, 1.5, 3],
    [1, 0, 2.5],
    [0.5, "", 2],
    [0, 0, 0], // next month's first day, empty: ignored
  ];
  days.forEach((d, i) => {
    set(2 + i, 6, d);
    totals[i].forEach((v, c) => v !== "" && set(2 + i, 7 + c, v));
  });
  set(6, 6, "Sub Total Meal");
  // Bill blocks; the title is repeated in the next cell (a merged cell).
  set(1, 12, "basa bara (karim)");
  set(1, 13, "basa bara (karim)");
  [
    ["Rafi", 4000],
    ["Karim vai", 3500],
    ["Sabbir", 4000],
  ].forEach(([n, a], i) => {
    set(2 + i, 12, n);
    set(2 + i, 13, a);
  });
  set(5, 12, "Total");
  set(8, 12, "wifi (rafi)");
  [
    ["rafi", 175],
    ["karim", 175],
    ["sabbir", 175],
  ].forEach(([n, a], i) => {
    set(9 + i, 12, n);
    set(9 + i, 13, a);
  });
  set(12, 12, "Total");
  // Bazar list: a note in brackets must not look like a bill block.
  set(15, 2, "Daily Bazar Cost");
  ["Date", "Name", "Description", "Description", "Amount"].forEach((v, c) =>
    set(16, 2 + c, v),
  );
  [
    ["2026-11-01", "rafi/karim", "rice (25 kg, next month 800)", 550],
    ["2026-11-02", "sabbir/khala", "fish", 410],
    ["2026-12-01", "rafi", "fine (electricity)", 130],
  ].forEach(([d, n, note, amount], i) => {
    set(17 + i, 2, d);
    set(17 + i, 3, n);
    set(17 + i, 4, note);
    set(17 + i, 5, note);
    set(17 + i, 6, amount);
  });
  set(20, 2, "Total Cost");
  set(20, 6, 1090);
  return g;
}

describe("reading cells", () => {
  it("reads numbers the way people write them", () => {
    expect(numberIn("১.৫")).toBe(1.5);
    expect(numberIn("½")).toBe(0.5);
    expect(numberIn("৳ 1,250")).toBe(1250);
    expect(numberIn("rice")).toBeNull();
  });
  it("reads dates: ISO, spreadsheet day numbers and day-first", () => {
    expect(dateIn("2026-11-03")).toBe("2026-11-03");
    expect(dateIn(46329)).toBe("2026-11-03");
    expect(dateIn("3/11/2026")).toBe("2026-11-03");
    expect(dateIn("03-11-26")).toBe("2026-11-03");
    expect(dateIn(2)).toBeNull();
  });
});

describe("finding a month in a sheet", () => {
  const found = detect(messSheet());

  it("finds the month and the meal grid, leaving blanks and the next month out", () => {
    expect(found.month).toBe("2026-11");
    expect(found.meals).toHaveLength(8);
    expect(found.meals.reduce((a, m) => a + m.total, 0)).toBe(12.5);
    expect(found.meals.some((m) => m.date === "2026-12-01")).toBe(false);
  });

  it("reads deposit rounds, dated by each round's first day, and skips the summary table", () => {
    expect(found.deposits).toEqual([
      { name: "Rafi", date: "2026-11-01", amount: 500, type: "deposit" },
      { name: "Rafi", date: "2026-11-09", amount: 300, type: "deposit" },
      { name: "karim vai", date: "2026-11-01", amount: 1000, type: "deposit" },
      { name: "Sabbir", date: "2026-11-01", amount: 200, type: "deposit" },
      { name: "Sabbir", date: "2026-11-09", amount: 250, type: "deposit" },
    ]);
  });

  it("reads the bazar list; an entry dated next month stays in this month", () => {
    expect(found.bazar.map((b) => [b.date, b.names, b.amount])).toEqual([
      ["2026-11-01", ["rafi", "karim"], 550],
      ["2026-11-02", ["sabbir", "khala"], 410],
      ["2026-11-30", ["rafi"], 130],
    ]);
    expect(found.notes).toContainEqual({
      kind: "dateMoved",
      what: "bazar",
      from: "2026-12-01",
      to: "2026-11-30",
    });
  });

  it("reads bill blocks with their collector and type, once each", () => {
    expect(
      found.bills.map((b) => [
        b.title,
        b.collector,
        b.categoryKey,
        b.entries.length,
      ]),
    ).toEqual([
      ["basa bara", "karim", "rent", 3],
      ["wifi", "rafi", "internet", 3],
    ]);
  });
});

describe("matching names", () => {
  const members = [
    { id: "a", name: "Rafi" },
    { id: "b", name: "Karim Hossain" },
    { id: "c", name: "Tanveer" },
    { id: "d", name: "Adv Habib" },
  ];
  it("ignores titles and case, and allows close spellings", () => {
    expect(nameKey("Habib vai")).toBe("habib");
    expect(
      matchNames(["Karim vai", "tanvir", "HABIB VAI", "rafi "], members),
    ).toEqual({
      "Karim vai": "b",
      tanvir: "c",
      "HABIB VAI": "d",
      "rafi ": "a",
    });
  });
  it("leaves unknown or ambiguous names for the manager, and uses saved spellings", () => {
    expect(matchNames(["khala"], members)).toEqual({ khala: null });
    expect(
      matchNames(
        ["Rafiq", "Rafa"],
        [
          { id: "x", name: "Rafiq" },
          { id: "y", name: "Rafa" },
          { id: "z", name: "Rafe" },
        ],
      ).Rafa,
    ).toBe("y");
    expect(matchNames(["bhaiya"], members, { kala: "a" })).toEqual({
      bhaiya: null,
    });
    expect(matchNames(["khala"], members, { khala: "a" })).toEqual({
      khala: "a",
    });
  });
});

describe("a day's total as breakfast, dinner and guests", () => {
  it("always adds up to the total", () => {
    for (const total of [0, 0.5, 1, 1.5, 2, 2.5, 3, 4.5, 6]) {
      const c = splitTotal(total);
      expect(c.b + c.d + c.gb + c.gd).toBe(total);
      expect([0, 0.5, 1]).toContain(c.b);
      expect([0, 0.5, 1]).toContain(c.d);
    }
  });
});

describe("the import plan and its preview", () => {
  const found = detect(messSheet());
  const month: RawMonth = {
    year: 2026,
    month: 11,
    status: "open",
    members: [
      {
        id: "a",
        name: "Rafi",
        role: "manager",
        isOffline: false,
        joinedOn: "2026-11-21",
        leftOn: null,
      },
      {
        id: "b",
        name: "Karim",
        role: "member",
        isOffline: false,
        joinedOn: "2026-11-01",
        leftOn: null,
      },
    ],
    meals: [
      {
        memberId: "b",
        date: "2026-11-01",
        breakfast: 0.5,
        dinner: 1,
        guestBreakfast: 0,
        guestDinner: 0,
      },
    ],
    bazar: [
      {
        id: "old",
        date: "2026-11-02",
        amount: 1,
        note: null,
        paidBy: null,
        status: "approved",
        createdBy: null,
        receiptPath: null,
        shopperIds: [],
        importKey: "import",
      },
      {
        id: "app",
        date: "2026-11-02",
        amount: 1,
        note: null,
        paidBy: null,
        status: "approved",
        createdBy: null,
        receiptPath: null,
        shopperIds: [],
      },
    ],
    bills: [],
    deposits: [],
    openingBalances: {},
  };
  const keys = Object.fromEntries(spellings(found).map((s) => [nameKey(s), s]));
  const { plan, preview } = buildPlan(
    found,
    {
      names: { rafi: "a", karim: "b", sabbir: "new", khala: "skip" },
      sections: { meals: true, deposits: true, bazar: true, bills: true },
      billsPaid: true,
    },
    month,
    "excel",
  );

  it("keeps a minus deposit as money owed, unless it is already their previous due", () => {
    const grid = messSheet();
    grid[2][2] = -500; // Rafi, first round
    const minus = detect(grid);
    expect(minus.deposits[0]).toEqual({
      name: "Rafi",
      date: "2026-11-01",
      amount: 500,
      type: "refund",
    });
    const run = (openingBalances: Record<string, number>) =>
      buildPlan(
        minus,
        {
          names: { rafi: "a", karim: "b", sabbir: "skip", khala: "skip" },
          sections: {
            meals: false,
            deposits: true,
            bazar: false,
            bills: false,
          },
          billsPaid: true,
        },
        { ...month, openingBalances },
        "excel",
      );
    // -500 + 300 (Rafi) + 1000 (Karim)
    expect(run({}).preview.deposits).toMatchObject({ count: 3, total: 80_000 });
    expect(run({ a: -50_000 }).preview.deposits).toMatchObject({
      count: 2,
      total: 130_000,
    });
  });

  it("lists each person once, however the sheet spells them", () => {
    expect(Object.keys(keys).sort()).toEqual([
      "karim",
      "khala",
      "rafi",
      "sabbir",
    ]);
  });

  it("moves a join date earlier so the sheet's meals fit, and adds new people", () => {
    expect(plan.joined_on).toEqual([{ member: "a", joined_on: "2026-11-01" }]);
    expect(plan.new_members).toEqual([
      { key: "new:0", name: "sabbir", joined_on: "2026-11-01" },
    ]);
    expect(preview.joinDates).toEqual([
      { name: "Rafi", from: "2026-11-21", to: "2026-11-01" },
    ]);
  });

  it("counts what changes, and replaces only rows a previous import added", () => {
    expect(preview.mealsSame).toBe(1); // Karim's 1.5 on the 1st is already there
    expect(preview.mealsChanged).toBe(7);
    expect(preview.bazar).toEqual({
      count: 3,
      total: 109000,
      replaced: 1,
      appEntered: 1,
    });
    expect(preview.skipped).toEqual(["khala"]);
  });

  it("turns bill blocks into bills with shares, collector and payments", () => {
    expect(plan.bills![0]).toEqual({
      category_key: "rent",
      category_name: "basa bara",
      amount: 1150000,
      collector: "b",
      shares: { a: 400000, b: 350000, "new:0": 400000 },
      paid: true,
    });
    expect(plan.aliases).toContainEqual({ alias: "karim", member: "b" });
  });
});

describe("the app's own Excel export imports back", () => {
  it("finds the meal grid and the bazar list in an exported month", () => {
    const raw: RawMonth = {
      year: 2026,
      month: 11,
      status: "open",
      members: [
        {
          id: "a",
          name: "Rafi",
          role: "manager",
          isOffline: false,
          joinedOn: "2026-11-01",
          leftOn: null,
        },
        {
          id: "b",
          name: "Karim",
          role: "member",
          isOffline: false,
          joinedOn: "2026-11-01",
          leftOn: null,
        },
      ],
      meals: ["2026-11-01", "2026-11-02", "2026-11-03"].flatMap((date) => [
        {
          memberId: "a",
          date,
          breakfast: 1,
          dinner: 1,
          guestBreakfast: 0,
          guestDinner: 0,
        },
        {
          memberId: "b",
          date,
          breakfast: 0.5,
          dinner: 1,
          guestBreakfast: 0,
          guestDinner: 1,
        },
      ]),
      bazar: [
        {
          id: "x",
          date: "2026-11-02",
          amount: 60000,
          note: "rice",
          paidBy: null,
          status: "approved",
          createdBy: null,
          receiptPath: null,
          shopperIds: ["a"],
        },
      ],
      bills: [],
      deposits: [
        {
          id: "d",
          memberId: "b",
          date: "2026-11-01",
          amount: 100000,
          type: "deposit",
          method: "cash",
          trxId: null,
          note: null,
          status: "approved",
          createdBy: null,
        },
      ],
      openingBalances: {},
    };
    const labels = new Proxy({} as SheetLabels, {
      get: (_t, key) =>
        typeof key === "string" &&
        ["entryStatus", "method", "depositType"].includes(key)
          ? (v: string) => v
          : ((
              {
                date: "Date",
                member: "Member",
                amount: "Amount",
                what: "What was bought",
                shoppedBy: "Shopped by",
                total: "Total",
                deposits: "Deposits",
                bazar: "Bazar",
                type: "Type",
                status: "Status",
              } as Record<string, string>
            )[key as string] ?? String(key)),
    });
    const rows = buildSheetRows(
      buildMonthReport(raw),
      { a: "Rafi", b: "Karim" },
      labels,
    );
    const found = detect(rows.rows);
    expect(found.month).toBe("2026-11");
    expect(
      found.meals.filter((m) => m.name === "Karim").map((m) => m.total),
    ).toEqual([2.5, 2.5, 2.5]);
    expect(found.bazar).toEqual([
      { date: "2026-11-02", names: ["Rafi"], note: "rice", amount: 600 },
    ]);
    expect(found.deposits).toEqual([
      { name: "Karim", date: "2026-11-01", amount: 1000, type: "deposit" },
    ]);
  });
});

describe("the 'Our sheet' tab goes out and comes back", () => {
  it("imports back the same meals, deposits, bazar and bills", async () => {
    const { buildOurSheet } = await import("@/lib/month-report/our-sheet");
    const raw: RawMonth = {
      year: 2026,
      month: 11,
      status: "open",
      billsMode: "separate",
      members: [
        {
          id: "a",
          name: "Rafi",
          role: "manager",
          isOffline: false,
          joinedOn: "2026-11-01",
          leftOn: null,
        },
        {
          id: "b",
          name: "Karim",
          role: "member",
          isOffline: false,
          joinedOn: "2026-11-01",
          leftOn: null,
        },
      ],
      meals: ["2026-11-01", "2026-11-02", "2026-11-03"].flatMap((date) => [
        {
          memberId: "a",
          date,
          breakfast: 1,
          dinner: 1,
          guestBreakfast: 0,
          guestDinner: 0,
        },
        {
          memberId: "b",
          date,
          breakfast: 0.5,
          dinner: 1,
          guestBreakfast: 1,
          guestDinner: 0,
        },
      ]),
      bazar: [
        {
          id: "x",
          date: "2026-11-02",
          amount: 60000,
          note: "rice (5 kg)",
          paidBy: null,
          status: "approved",
          createdBy: null,
          receiptPath: null,
          shopperIds: ["a", "b"],
        },
      ],
      bills: [
        {
          id: "r",
          categoryId: "c",
          category: "Rent",
          amount: 750000,
          note: null,
          paidBy: "b",
          recurring: true,
          shares: { a: 400000, b: 350000 },
        },
      ],
      deposits: [
        {
          id: "d1",
          memberId: "a",
          date: "2026-11-01",
          amount: 100000,
          type: "deposit",
          method: "cash",
          trxId: null,
          note: null,
          status: "approved",
          createdBy: null,
        },
        {
          id: "d2",
          memberId: "b",
          date: "2026-11-09",
          amount: 50050,
          type: "deposit",
          method: "cash",
          trxId: null,
          note: null,
          status: "approved",
          createdBy: null,
        },
      ],
      openingBalances: {},
    };
    const labels = {
      tabName: "Our sheet",
      title: "Test, November 2026",
      deposits: "Deposits",
      sl: "Sl",
      name: "Name",
      round: (n: number, from: number, to: number) => `dep${n} (${from}-${to})`,
      total: "Total",
      mealTable: "Meals",
      date: "Date",
      subTotal: "Sub total meal",
      personal: "Personal calculation",
      deposit: "Deposit",
      cost: "Cost",
      balance: "Balance",
      mealRate: "Meal rate",
      totalMeals: "Total meals",
      cashInHand: "Cash in hand",
      bazarHeading: "Daily bazar cost",
      description: "Description",
      amount: "Amount",
      bills: "Bills",
      nobody: "nobody",
    };
    const sheet = buildOurSheet(
      buildMonthReport(raw),
      { a: "Rafi", b: "Karim" },
      labels,
    );
    const found = detect(sheet.rows);
    expect(found.month).toBe("2026-11");
    expect(
      found.meals.filter((m) => m.name === "Karim").map((m) => m.total),
    ).toEqual([2.5, 2.5, 2.5]);
    expect(found.deposits).toEqual([
      { name: "Rafi", date: "2026-11-01", amount: 1000, type: "deposit" },
      { name: "Karim", date: "2026-11-09", amount: 500.5, type: "deposit" },
    ]);
    expect(found.bazar).toEqual([
      {
        date: "2026-11-02",
        names: ["Rafi", "Karim"],
        note: "rice (5 kg)",
        amount: 600,
      },
    ]);
    expect(found.bills).toEqual([
      {
        title: "Rent",
        collector: "Karim",
        categoryKey: "rent",
        entries: [
          { name: "Rafi", amount: 4000 },
          { name: "Karim", amount: 3500 },
        ],
      },
    ]);

    // The blank template has the names and dates, and nothing to import yet.
    const blank = detect(
      buildOurSheet(buildMonthReport(raw), { a: "Rafi", b: "Karim" }, labels, {
        blank: true,
      }).rows,
    );
    expect(blank.meals).toEqual([]);
    expect(blank.bills).toEqual([]);
  });
});

describe("meal changes typed into the app's Google Sheet tab", () => {
  it("are found and only the changed day is new", () => {
    const raw: RawMonth = {
      year: 2026,
      month: 11,
      status: "open",
      members: [
        {
          id: "a",
          name: "Rafi",
          role: "manager",
          isOffline: false,
          joinedOn: "2026-11-01",
          leftOn: null,
        },
        {
          id: "b",
          name: "Karim",
          role: "member",
          isOffline: false,
          joinedOn: "2026-11-01",
          leftOn: null,
        },
      ],
      meals: ["2026-11-01", "2026-11-02", "2026-11-03"].flatMap((date) => [
        {
          memberId: "a",
          date,
          breakfast: 1,
          dinner: 1,
          guestBreakfast: 0,
          guestDinner: 0,
        },
        {
          memberId: "b",
          date,
          breakfast: 1,
          dinner: 1,
          guestBreakfast: 0,
          guestDinner: 0,
        },
      ]),
      bazar: [],
      bills: [],
      deposits: [],
      openingBalances: {},
    };
    const labels = new Proxy({} as SheetLabels, {
      get: (_t, key) =>
        typeof key === "string" &&
        ["entryStatus", "method", "depositType"].includes(key)
          ? (v: string) => v
          : ((
              {
                date: "তারিখ",
                total: "মোট",
                member: "সদস্য",
                amount: "টাকা (৳)",
              } as Record<string, string>
            )[key as string] ?? String(key)),
    });
    const rows = buildSheetRows(
      buildMonthReport(raw),
      { a: "Rafi", b: "Karim" },
      labels,
    ).rows;
    // A manager types 1 for Karim on the 2nd.
    const header = rows.findIndex((r) => r[0] === "তারিখ" && r[1] === "Rafi");
    const edited = rows.map((r) => [...r]);
    edited[header + 2][2] = 1;
    const found = detect(edited);
    const { preview, plan } = buildPlan(
      found,
      {
        names: { rafi: "a", karim: "b" },
        sections: { meals: true, deposits: false, bazar: false, bills: false },
        billsPaid: false,
      },
      raw,
      "sheet_edits",
    );
    expect(preview.mealsChanged).toBe(1);
    expect(
      plan.meals.find((m) => m.member === "b" && m.date === "2026-11-02"),
    ).toMatchObject({ b: 0, d: 1 });
    expect(plan.deposits).toBeNull();
  });
});
