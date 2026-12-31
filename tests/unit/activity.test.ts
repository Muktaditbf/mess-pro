import { describe as group, expect, it } from "vitest";
import { describe, type ActivityContext, type AuditRow } from "@/lib/activity";

const ctx: ActivityContext = {
  actorName: (id) => ({ u1: "Rafi", u2: "Karim" })[id ?? ""] ?? "Someone",
  memberName: (id) => ({ m1: "Rafi", m2: "Karim" })[String(id)] ?? "Someone",
  memberUserId: (id) => ({ m1: "u1", m2: "u2" })[String(id)] ?? null,
  money: (p) => `৳${Number(p) / 100}`,
  date: (d) => String(d),
  time: (v) => String(v).slice(0, 5),
  month: (y, m) => `${m}/${y}`,
  mealName: (m) => m,
  category: () => "Rent",
  bill: () => "Rent",
};

const row = (patch: Partial<AuditRow>): AuditRow => ({
  id: 1,
  table_name: "meals",
  action: "UPDATE",
  actor_id: "u1",
  old: null,
  new: null,
  created_at: "2026-11-21T10:00:00Z",
  ...patch,
});

group("activity sentences", () => {
  it("describes sign-ins", () => {
    expect(
      describe(
        row({ table_name: "auth", action: "SIGN_IN", actor_id: "u2" }),
        ctx,
      ),
    ).toEqual([{ key: "signIn", values: { actor: "Karim" } }]);
  });

  it("tells your own meal change apart from a manager's change", () => {
    const own = row({
      old: {
        member_id: "m1",
        date: "2026-11-22",
        breakfast: 1,
        dinner: 1,
        guest_breakfast: 0,
        guest_dinner: 0,
      },
      new: {
        member_id: "m1",
        date: "2026-11-22",
        breakfast: 0,
        dinner: 1,
        guest_breakfast: 0,
        guest_dinner: 0,
      },
    });
    expect(describe(own, ctx)[0].key).toBe("mealOffSelf");
    const byManager = {
      ...own,
      new: { ...own.new, member_id: "m2" },
      old: { ...own.old, member_id: "m2" },
    };
    expect(describe(byManager, ctx)[0]).toEqual({
      key: "mealOff",
      values: {
        actor: "Rafi",
        member: "Karim",
        date: "2026-11-22",
        meal: "breakfast",
      },
    });
  });

  it("shows before and after for money changes", () => {
    const sentence = describe(
      row({
        table_name: "bills",
        old: { category_id: "c", amount_poisha: 1000000 },
        new: { category_id: "c", amount_poisha: 1050000 },
      }),
      ctx,
    )[0];
    expect(sentence).toEqual({
      key: "billChanged",
      values: { actor: "Rafi", category: "Rent", old: "৳10000", new: "৳10500" },
    });
  });

  it("describes approvals, roles and month closing", () => {
    expect(
      describe(
        row({
          table_name: "bazar_entries",
          old: { status: "pending", amount_poisha: 500, date: "d" },
          new: { status: "approved", amount_poisha: 500, date: "d" },
        }),
        ctx,
      )[0].key,
    ).toBe("bazarApproved");
    expect(
      describe(
        row({
          table_name: "mess_members",
          old: { display_name: "Karim", role: "member" },
          new: { display_name: "Karim", role: "manager" },
        }),
        ctx,
      )[0],
    ).toEqual({
      key: "madeManager",
      values: { actor: "Rafi", member: "Karim" },
    });
    expect(
      describe(
        row({
          table_name: "months",
          old: { status: "open", year: 2026, month: 10 },
          new: { status: "closed", year: 2026, month: 10 },
        }),
        ctx,
      )[0],
    ).toEqual({
      key: "monthClosed",
      values: { actor: "Rafi", month: "10/2026" },
    });
  });

  it("says someone joined when they added themselves", () => {
    expect(
      describe(
        row({
          table_name: "mess_members",
          action: "INSERT",
          actor_id: "u2",
          new: { display_name: "Karim", user_id: "u2" },
        }),
        ctx,
      )[0].key,
    ).toBe("memberJoined");
  });
});

group("new activity sentences", () => {
  it("describes half meals, member moves and useful numbers", () => {
    expect(
      describe(
        row({
          old: {
            member_id: "m1",
            date: "d",
            breakfast: 1,
            dinner: 1,
            guest_breakfast: 0,
            guest_dinner: 0,
          },
          new: {
            member_id: "m1",
            date: "d",
            breakfast: 0.5,
            dinner: 1,
            guest_breakfast: 0,
            guest_dinner: 0,
          },
        }),
        ctx,
      )[0].key,
    ).toBe("mealHalfSelf");
    expect(
      describe(
        row({
          table_name: "mess_members",
          old: { display_name: "Karim", sort_order: 2 },
          new: { display_name: "Karim", sort_order: 1 },
        }),
        ctx,
      )[0],
    ).toEqual({
      key: "memberMoved",
      values: { actor: "Rafi", member: "Karim" },
    });
    expect(
      describe(
        row({
          table_name: "mess_contacts",
          action: "INSERT",
          new: { name: "Khala" },
        }),
        ctx,
      )[0].key,
    ).toBe("contactAdded");
    expect(
      describe(
        row({ table_name: "bill_shares", action: "INSERT", new: {} }),
        ctx,
      ),
    ).toEqual([]);
  });
});

group("bill payments and linked accounts", () => {
  it("tells a recorded payment from a member's claim", () => {
    const pay = {
      member_id: "m2",
      amount_poisha: 400000,
      bill_id: "b",
      status: "approved",
    };
    expect(
      describe(
        row({
          table_name: "bill_payments",
          action: "INSERT",
          actor_id: "u1",
          new: pay,
        }),
        ctx,
      ),
    ).toEqual([
      {
        key: "billPaymentRecorded",
        values: {
          actor: "Rafi",
          member: "Karim",
          amount: "৳4000",
          bill: "Rent",
        },
      },
    ]);
    expect(
      describe(
        row({
          table_name: "bill_payments",
          action: "INSERT",
          actor_id: "u2",
          new: { ...pay, status: "pending" },
        }),
        ctx,
      )[0].key,
    ).toBe("billPaymentClaimed");
  });

  it("says a previous due, extra money, and its removal apart", () => {
    const key = (amount: number) =>
      describe(
        row({
          table_name: "previous_balance",
          action: "UPDATE",
          actor_id: "u2",
          new: { member_id: "m1", amount_poisha: amount },
        }),
        ctx,
      )[0].key;
    expect([-500, 500, 0].map(key)).toEqual([
      "dueSet",
      "extraSet",
      "previousRemoved",
    ]);
  });

  it("says when someone starts signing in to their existing member row", () => {
    expect(
      describe(
        row({
          table_name: "mess_members",
          action: "UPDATE",
          actor_id: "u2",
          old: { display_name: "Karim", user_id: null },
          new: { display_name: "Karim", user_id: "u2" },
        }),
        ctx,
      ),
    ).toEqual([
      { key: "accountLinked", values: { actor: "Karim", member: "Karim" } },
    ]);
  });
});
