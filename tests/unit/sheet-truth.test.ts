import { describe, expect, it } from "vitest";
import tab from "../fixtures/mess-sheet-nov.json";
import { dateIn, numberIn } from "@/lib/import/detect";
import { toGrid } from "@/lib/sheets/hand-edits";
import { readLayout } from "@/lib/sheets/layout";
import {
  appCells,
  bazarKey,
  billKey,
  changeCount,
  depositKey,
  mealKey,
  planChanges,
  sheetCells,
  type AppMonth,
  type BazarRefs,
  type Cells,
} from "@/lib/sheets/truth";

// The mess's real November tab (names made up, phone numbers removed) and an app that holds exactly the same.
const grid = toGrid(tab as unknown[][]);
const layout = readLayout(grid)!;
const sheet = sheetCells(grid, layout);
const people = ["Ana", "Bilu", "Chan", "Dipu", "Emon", "Faru"];
const id = (name: string) => `m-${name.toLowerCase()}`;
const memberOf = (name: string) => {
  const hit = people.find((p) => name.toLowerCase().includes(p.toLowerCase()));
  return hit ? id(hit) : null;
};
const shoppers = (v: unknown) =>
  typeof v === "string"
    ? [
        ...new Set(
          v
            .split("/")
            .map((t) => memberOf(t.trim()))
            .filter((x): x is string => Boolean(x)),
        ),
      ]
    : [];

function mirrorApp(over: Partial<AppMonth> = {}): AppMonth {
  const meals = new Map<string, number>();
  for (const day of layout.meals.days)
    for (const p of layout.meals.people)
      meals.set(
        `${id(p.name)}|${day.date}`,
        Number(sheet.get(mealKey(p.name, day.date)) ?? 0),
      );
  const deposits = layout.deposits.people.flatMap((p) =>
    layout.deposits.rounds.flatMap((round, i) => {
      const v = numberIn(sheet.get(depositKey(p.name, i)) ?? null);
      return v
        ? [
            {
              id: `d-${p.name}-${i}`,
              memberId: id(p.name),
              date: `2026-11-${String(round.firstDay).padStart(2, "0")}`,
              amount: v * 100,
              type: "deposit" as const,
              linked: false,
            },
          ]
        : [];
    }),
  );
  const bazar = layout.bazar.rows.map((_, i) => ({
    id: `b${i}`,
    date: dateIn(sheet.get(bazarKey(i, "date")) ?? null)!.replace(
      "2026-12-01",
      "2026-11-30",
    ),
    amount: Number(sheet.get(bazarKey(i, "amount"))) * 100,
    note: String(sheet.get(bazarKey(i, "note")) ?? ""),
    shopperIds: shoppers(sheet.get(bazarKey(i, "name")) ?? null),
  }));
  const bills = layout.bills.map((b) => ({
    id: `bill-${b.key}`,
    key: b.key,
    shares: Object.fromEntries(
      b.people.map((p) => [
        memberOf(p.name)!,
        Number(sheet.get(billKey(b.title, p.name))) * 100,
      ]),
    ),
  }));
  return {
    month: "2026-11",
    memberOf,
    nameOf: (m) => people.find((p) => id(p) === m) ?? "",
    meals: (m, date) => meals.get(`${m}|${date}`),
    deposits,
    opening: () => 0,
    bazar,
    bills,
    ...over,
  };
}
const refsInOrder: BazarRefs = Object.fromEntries(
  layout.bazar.rows.map((_, i) => [i, `b${i}`]),
);
const edit = (fn: (c: Cells) => void) => {
  const copy = new Map(sheet);
  fn(copy);
  return copy;
};

describe("the sheet as the source of truth", () => {
  it("an app that holds what the sheet holds needs no changes, and writes nothing", () => {
    const app = mirrorApp();
    const { cells } = appCells(layout, app, refsInOrder, sheet);
    const differ = [...cells].filter(([k, v]) => (sheet.get(k) ?? null) !== v);
    expect(differ).toEqual([]);
    expect(
      changeCount(planChanges(layout, sheet, cells, refsInOrder, app).changes),
    ).toBe(0);
  });

  it("counts future meals written in the sheet, and a corrected day", () => {
    const app = mirrorApp({
      // The app hasn't counted 28 Nov yet (blank) and has 1 for Ana on 26 Nov.
      meals: (m, date) =>
        date === "2026-11-28"
          ? null
          : m === id("Ana") && date === "2026-11-26"
            ? 1
            : mirrorApp().meals(m, date),
    });
    const before = appCells(layout, app, refsInOrder).cells;
    const { changes } = planChanges(layout, sheet, before, refsInOrder, app);
    const ana26 = changes.meals.find(
      (m) => m.member === id("Ana") && m.date === "2026-11-26",
    );
    expect(ana26).toEqual({
      member: id("Ana"),
      date: "2026-11-26",
      b: 1,
      d: 1,
      gb: 0,
      gd: 0,
    });
    expect(changes.meals.filter((m) => m.date === "2026-11-28")).toHaveLength(
      6,
    );
  });

  it("a deposit round changed in the sheet updates that one entry (TrxID kept), or adds the difference", () => {
    const app = mirrorApp();
    const now = edit((c) => c.set(depositKey("Bilu", 2), 970));
    const one = planChanges(layout, now, sheet, refsInOrder, app).changes;
    expect(one.deposit_update).toEqual([{ id: "d-Bilu-2", amount: 97000 }]);
    // Two entries in that round: an adjustment for the difference instead of guessing which one changed.
    const two = mirrorApp({
      deposits: [
        ...app.deposits.filter((d) => d.id !== "d-Bilu-2"),
        {
          id: "x1",
          memberId: id("Bilu"),
          date: "2026-11-17",
          amount: 100000,
          type: "deposit",
          linked: false,
        },
        {
          id: "x2",
          memberId: id("Bilu"),
          date: "2026-11-20",
          amount: 31000,
          type: "deposit",
          linked: false,
        },
      ],
    });
    expect(
      planChanges(layout, now, sheet, refsInOrder, two).changes.deposit_insert,
    ).toEqual([
      {
        member: id("Bilu"),
        date: "2026-11-17",
        amount: 34000,
        type: "refund",
        note: "Google Sheet",
      },
    ]);
  });

  it("bazar: an edited amount changes its entry; a new row adds one; a cleared row removes it", () => {
    const app = mirrorApp();
    const now = edit((c) => {
      c.set(bazarKey(9, "amount"), 40); // the 10 Nov ৳140 row back to ৳40
      c.set(bazarKey(5, "amount"), null); // 6 Nov row cleared
      c.set(bazarKey(5, "date"), null);
      c.set(bazarKey(5, "name"), null);
      c.set(bazarKey(5, "note"), null);
    });
    const grown = new Map(now);
    const extra = layout.bazar.rows.length; // a row added at the end of the list
    grown.set(bazarKey(extra, "date"), 46353);
    grown.set(bazarKey(extra, "name"), "Emon");
    grown.set(bazarKey(extra, "note"), "dim");
    grown.set(bazarKey(extra, "amount"), 120);
    const before = new Map(sheet);
    for (const f of ["date", "name", "note", "amount"] as const)
      before.set(bazarKey(extra, f), null);
    const { changes, refs } = planChanges(
      layout,
      grown,
      before,
      refsInOrder,
      app,
    );
    expect(changes.bazar_update).toEqual([
      expect.objectContaining({ id: "b9", amount: 4000 }),
    ]);
    expect(changes.bazar_delete).toEqual(["b5"]);
    expect(changes.bazar_insert).toEqual([
      {
        key: String(extra),
        date: "2026-11-27",
        amount: 12000,
        note: "dim",
        shoppers: [id("Emon")],
      },
    ]);
    expect(refs[9]).toBe("b9");
    expect(5 in refs).toBe(false);
  });

  it("bazar rows moved up by a deleted row keep their entries: nothing is edited by mistake", () => {
    const app = mirrorApp();
    const n = layout.bazar.rows.length;
    const now = edit((c) => {
      // Row 3 deleted: everything below moves up one, the last row is empty.
      for (let i = 3; i < n; i++)
        for (const f of ["date", "name", "note", "amount"] as const)
          c.set(
            bazarKey(i, f),
            i + 1 < n ? (sheet.get(bazarKey(i + 1, f)) ?? null) : null,
          );
    });
    const { changes, refs } = planChanges(layout, now, sheet, refsInOrder, app);
    expect(changes.bazar_update).toEqual([]);
    expect(changes.bazar_insert).toEqual([]);
    expect(changes.bazar_delete).toEqual(["b3"]);
    expect(refs[3]).toBe("b4");
  });

  it("a half-typed bazar row waits; its entry isn't deleted", () => {
    const app = mirrorApp();
    const now = edit((c) => c.set(bazarKey(2, "amount"), null));
    const { changes, refs, notes } = planChanges(
      layout,
      now,
      sheet,
      refsInOrder,
      app,
    );
    expect(changes.bazar_delete).toEqual([]);
    expect(refs[2]).toBe("b2");
    expect(notes[0]).toMatch(/no amount yet/);
  });

  it("a bill block changed in the sheet sets that bill's shares", () => {
    const app = mirrorApp();
    const rent = layout.bills.find((b) => b.key === "rent")!;
    const now = edit((c) => c.set(billKey(rent.title, "Ana"), 4500));
    const { changes } = planChanges(layout, now, sheet, refsInOrder, app);
    expect(changes.bill_shares).toHaveLength(1);
    expect(changes.bill_shares[0].shares[id("Ana")]).toBe(450000);
  });

  it("writes new bazar entries into free rows and reports when the list is full", () => {
    const app = mirrorApp();
    const more = {
      ...app,
      bazar: [
        ...app.bazar,
        {
          id: "new",
          date: "2026-11-27",
          amount: 5000,
          note: "lebu",
          shopperIds: [id("Emon")],
        },
      ],
    };
    const { overflow } = appCells(layout, more, refsInOrder, sheet);
    expect(overflow).toBe(1); // all 31 rows are used
    const fewer = { ...more, bazar: more.bazar.filter((b) => b.id !== "b0") };
    const out = appCells(layout, fewer, refsInOrder, sheet);
    expect(out.overflow).toBe(0);
    expect(out.refs[0]).toBe("new");
    expect(out.cells.get(bazarKey(0, "name"))).toBe("Emon");
  });
});

describe("deposits made by a bazar paid from own money", () => {
  it("are part of the sheet's round, and a sheet edit never changes them", () => {
    const app = mirrorApp();
    // Bilu paid ৳500 for bazar from own pocket on the 17th: the app holds a linked deposit next to the ৳970.
    const withLinked = mirrorApp({
      deposits: [
        ...app.deposits.filter((d) => d.id !== "d-Bilu-2"),
        {
          id: "d-Bilu-2",
          memberId: id("Bilu"),
          date: "2026-11-17",
          amount: 97000,
          type: "deposit",
          linked: false,
        },
        {
          id: "own",
          memberId: id("Bilu"),
          date: "2026-11-17",
          amount: 50000,
          type: "deposit",
          linked: true,
        },
      ],
    });
    // The sheet shows both in the round (970 + 500 = 1470).
    expect(
      appCells(layout, withLinked, refsInOrder, sheet).cells.get(
        depositKey("Bilu", 2),
      ),
    ).toBe(1470);
    // A manager changes the round to 1,500: only the ordinary ৳970 entry moves (to ৳1,000).
    const before = new Map(sheet);
    before.set(depositKey("Bilu", 2), 1470);
    const now = new Map(before);
    now.set(depositKey("Bilu", 2), 1500);
    const { changes } = planChanges(
      layout,
      now,
      before,
      refsInOrder,
      withLinked,
    );
    expect(changes.deposit_update).toEqual([
      { id: "d-Bilu-2", amount: 100000 },
    ]);
    expect(changes.deposit_insert).toEqual([]);
    expect(changes.deposit_delete).toEqual([]);
  });
});

describe("bills in a new month", () => {
  it("amounts typed into an empty bill block create that bill, with its collector", () => {
    const rent = layout.bills.find((b) => b.key === "rent")!;
    const app = mirrorApp({ bills: [] }); // a new month: no bills yet
    const empty = new Map(sheet);
    for (const p of rent.people) empty.set(billKey(rent.title, p.name), null);
    const typed = new Map(empty);
    typed.set(billKey(rent.title, "Ana"), 4000);
    typed.set(billKey(rent.title, "Bilu"), 4000);
    const { changes } = planChanges(layout, typed, empty, refsInOrder, app);
    expect(changes.bill_insert).toEqual([
      {
        key: "rent",
        title: rent.title,
        collector: id("Chan"),
        shares: { [id("Ana")]: 400000, [id("Bilu")]: 400000 },
      },
    ]);
    // An empty block with no bill stays empty: nothing is written into it.
    const { cells } = appCells(layout, app, refsInOrder, empty);
    expect(cells.has(billKey(rent.title, "Ana"))).toBe(false);
  });
});
