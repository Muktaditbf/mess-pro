// Row Level Security and database rules. Needs the local stack: npx supabase start.
import { beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  anon,
  dhakaToday,
  firstOfNextMonth,
  newUser,
  previousMonth,
  testEmail,
  type Client,
} from "./helpers";

let manager: { id: string; client: Client }; // manages mess A
let member: { id: string; client: Client }; // joins mess A
let outsider: { id: string; client: Client }; // manages mess B
let messA: string;
let messB: string;
let memberRowId: string; // member's mess_members.id in mess A
let managerRowId: string;

const tables = [
  "messes",
  "mess_members",
  "months",
  "meals",
  "bazar_entries",
  "bills",
  "deposits",
  "audit_log",
  "join_requests",
] as const;

beforeAll(async () => {
  [manager, member, outsider] = await Promise.all([
    newUser("Manager"),
    newUser("Member"),
    newUser("Outsider"),
  ]);

  const a = await manager.client.rpc("create_mess", {
    p_name: "Mess A",
    p_display_name: "Rafi",
  });
  if (a.error) throw a.error;
  messA = a.data;
  const b = await outsider.client.rpc("create_mess", {
    p_name: "Mess B",
    p_display_name: "Omar",
  });
  if (b.error) throw b.error;
  messB = b.data;

  const { data: mess } = await manager.client
    .from("messes")
    .select("invite_code")
    .eq("id", messA)
    .single();
  const join = await member.client.rpc("request_join", {
    p_code: mess!.invite_code.toLowerCase(),
    p_display_name: "Karim",
  });
  if (join.error) throw join.error;
  expect(join.data).toBe("Mess A");

  const { data: request } = await manager.client
    .from("join_requests")
    .select("id")
    .eq("mess_id", messA)
    .eq("status", "pending")
    .single();
  const decided = await manager.client.rpc("decide_join", {
    p_request_id: request!.id,
    p_approve: true,
  });
  if (decided.error) throw decided.error;

  const { data: rows } = await manager.client
    .from("mess_members")
    .select("id, user_id")
    .eq("mess_id", messA);
  memberRowId = rows!.find((r) => r.user_id === member.id)!.id;
  managerRowId = rows!.find((r) => r.user_id === manager.id)!.id;
});

describe("anonymous visitors", () => {
  it.each(tables)("cannot read %s", async (table) => {
    const { data, error } = await anon.from(table).select("*").limit(1);
    expect(error ?? data?.length === 0).toBeTruthy();
    expect(data ?? []).toEqual([]);
  });

  it("cannot call the RPCs", async () => {
    const { error } = await anon.rpc("create_mess", {
      p_name: "X",
      p_display_name: "Y",
    });
    expect(error).not.toBeNull();
  });
});

describe("creating and joining a mess", () => {
  it("sets up months, meal rows and bill categories", async () => {
    const { data: months } = await manager.client
      .from("months")
      .select("year, month")
      .eq("mess_id", messA);
    expect(months).toHaveLength(2);
    const { data: categories } = await manager.client
      .from("bill_categories")
      .select("key")
      .eq("mess_id", messA);
    expect(categories).toHaveLength(6);
    const { data: meals } = await manager.client
      .from("meals")
      .select("date")
      .eq("member_id", managerRowId)
      .eq("date", firstOfNextMonth());
    expect(meals).toHaveLength(1);
  });

  it("gives a new member meal rows from today", async () => {
    const { data } = await member.client
      .from("meals")
      .select("date")
      .eq("member_id", memberRowId)
      .order("date");
    expect(data![0].date).toBe(dhakaToday());
  });

  it("refuses a second mess for someone already in one", async () => {
    const { error } = await member.client.rpc("create_mess", {
      p_name: "Another",
      p_display_name: "K",
    });
    expect(error?.message).toBe("already_in_mess");
  });

  it("answers a wrong invite code with nothing (the app shows invalid_code)", async () => {
    const stranger = await newUser("Stranger");
    const { data, error } = await stranger.client.rpc("request_join", {
      p_code: "ZZZZZZ",
      p_display_name: "S",
    });
    expect(error).toBeNull();
    expect(data).toBeNull();
  });

  it("stops guessing codes after 10 tries in 10 minutes", async () => {
    const guesser = await newUser("Guesser");
    for (let i = 0; i < 9; i++) {
      const { error } = await guesser.client.rpc("request_join", {
        p_code: `ZZZZ${i}`,
        p_display_name: "G",
      });
      expect(error).toBeNull();
    }
    const tenth = await guesser.client.rpc("request_join", {
      p_code: "ZZZZZZ",
      p_display_name: "G",
    });
    expect(tenth.error).toBeNull();
    const eleventh = await guesser.client.rpc("request_join", {
      p_code: "ZZZZZZ",
      p_display_name: "G",
    });
    expect(eleventh.error?.message).toBe("too_many_attempts");
  });
});

describe("isolation between messes", () => {
  it.each(tables)(
    "a member of mess A sees nothing of mess B in %s",
    async (table) => {
      const column = table === "messes" ? "id" : "mess_id";
      const { data } = await manager.client
        .from(table)
        .select("*")
        .filter(column, "eq", messB);
      expect(data).toEqual([]);
    },
  );

  it("cannot add bazar to another mess", async () => {
    const { error } = await manager.client
      .from("bazar_entries")
      .insert({ mess_id: messB, date: dhakaToday(), amount_poisha: 1000 });
    expect(error).not.toBeNull();
  });

  it("cannot see the other mess's meals by member id either", async () => {
    const { data } = await outsider.client
      .from("meals")
      .select("id")
      .eq("member_id", memberRowId);
    expect(data).toEqual([]);
  });
});

describe("what members can and cannot do", () => {
  it("cannot approve join requests", async () => {
    const stranger = await newUser("Applicant");
    const { data: mess } = await manager.client
      .from("messes")
      .select("invite_code")
      .eq("id", messA)
      .single();
    await stranger.client.rpc("request_join", {
      p_code: mess!.invite_code,
      p_display_name: "A",
    });
    const { data: requests } = await member.client
      .from("join_requests")
      .select("id")
      .eq("mess_id", messA)
      .eq("status", "pending");
    expect(requests).toEqual([]); // members can't even see other people's requests
  });

  it("cannot make themselves manager", async () => {
    const { error } = await member.client
      .from("mess_members")
      .update({ role: "manager" })
      .eq("id", memberRowId);
    expect(error?.message).toBe("not_manager");
  });

  it("can't change their regular meals directly: they ask, a manager approves", async () => {
    const direct = await member.client
      .from("mess_members")
      .update({ default_breakfast: false })
      .eq("id", memberRowId);
    expect(direct.error?.message).toBe("not_manager");
    const { data: asked, error } = await member.client.rpc(
      "request_default_change",
      {
        p_breakfast: false,
        p_dinner: true,
      },
    );
    expect(error).toBeNull();
    expect(asked).toBe("pending");
    const { data: request } = await manager.client
      .from("meal_requests")
      .select("id")
      .eq("member_id", memberRowId)
      .eq("kind", "default")
      .eq("status", "pending")
      .single();
    const decided = await manager.client.rpc("decide_meal_request", {
      p_id: request!.id,
      p_approve: true,
    });
    expect(decided.error).toBeNull();
    const { data } = await member.client
      .from("meals")
      .select("breakfast")
      .eq("member_id", memberRowId)
      .eq("date", firstOfNextMonth())
      .single();
    expect(data!.breakfast).toBe(0);
  });

  it("can't change a day directly: the change waits for approval", async () => {
    const direct = await member.client
      .from("meals")
      .update({ dinner: 0 })
      .eq("member_id", memberRowId)
      .eq("date", firstOfNextMonth());
    expect(direct.error?.message).toBe("needs_approval");
    const asked = await member.client.rpc("request_meal_change", {
      p_date: firstOfNextMonth(),
      p_change: { dinner: 0, guest_dinner: 2 },
    });
    expect(asked.data).toBe("pending");
    const { data: before } = await member.client
      .from("meals")
      .select("dinner, guest_dinner")
      .eq("member_id", memberRowId)
      .eq("date", firstOfNextMonth())
      .single();
    expect(before).toEqual({ dinner: 1, guest_dinner: 0 }); // nothing changes until approved
    // Asking again for what the day already has withdraws that part.
    const again = await member.client.rpc("request_meal_change", {
      p_date: firstOfNextMonth(),
      p_change: { guest_dinner: 0 },
    });
    expect(again.data).toBe("pending");
    const { data: request } = await manager.client
      .from("meal_requests")
      .select("id, change")
      .eq("member_id", memberRowId)
      .eq("date", firstOfNextMonth())
      .eq("status", "pending")
      .single();
    expect(request!.change).toEqual({ dinner: 0 });
    const notMine = await member.client.rpc("decide_meal_request", {
      p_id: request!.id,
      p_approve: true,
    });
    expect(notMine.error?.message).toBe("not_manager");
    await manager.client.rpc("decide_meal_request", {
      p_id: request!.id,
      p_approve: true,
    });
    const { data: after } = await member.client
      .from("meals")
      .select("dinner")
      .eq("member_id", memberRowId)
      .eq("date", firstOfNextMonth())
      .single();
    expect(after!.dinner).toBe(0);
  });

  it("cannot even ask to change today's breakfast (locked since 10 PM last night)", async () => {
    const { error } = await member.client.rpc("request_meal_change", {
      p_date: dhakaToday(),
      p_change: { breakfast: 0 },
    });
    expect(error?.message).toBe("meal_locked");
  });

  it("but the manager can", async () => {
    const { error } = await manager.client
      .from("meals")
      .update({ breakfast: 0 })
      .eq("member_id", memberRowId)
      .eq("date", dhakaToday());
    expect(error).toBeNull();
  });

  it("cannot change someone else's meals", async () => {
    const { data } = await member.client
      .from("meals")
      .update({ dinner: 0 })
      .eq("member_id", managerRowId)
      .eq("date", firstOfNextMonth())
      .select();
    expect(data).toEqual([]);
  });

  it("adds bazar as pending and cannot approve it", async () => {
    const { data, error } = await member.client
      .from("bazar_entries")
      .insert({
        mess_id: messA,
        date: dhakaToday(),
        amount_poisha: 50000,
        status: "approved",
      })
      .select("id, status, created_by")
      .single();
    expect(error).toBeNull();
    expect(data!.status).toBe("pending");
    expect(data!.created_by).toBe(member.id);

    const { error: approveError } = await member.client
      .from("bazar_entries")
      .update({ status: "approved" })
      .eq("id", data!.id);
    expect(approveError?.message).toBe("not_manager");

    const { data: approved } = await manager.client
      .from("bazar_entries")
      .update({ status: "approved" })
      .eq("id", data!.id)
      .select("status, approved_by")
      .single();
    expect(approved).toEqual({ status: "approved", approved_by: manager.id });
  });

  it("cannot record a deposit for someone else or a refund", async () => {
    const forOther = await member.client.from("deposits").insert({
      mess_id: messA,
      member_id: managerRowId,
      date: dhakaToday(),
      amount_poisha: 1000,
    });
    expect(forOther.error).not.toBeNull();
    const refund = await member.client.from("deposits").insert({
      mess_id: messA,
      member_id: memberRowId,
      type: "refund",
      date: dhakaToday(),
      amount_poisha: 1000,
    });
    expect(refund.error).not.toBeNull();
  });

  it("cannot add bills", async () => {
    const { data: month } = await member.client
      .from("months")
      .select("id")
      .eq("mess_id", messA)
      .limit(1)
      .single();
    const { data: category } = await member.client
      .from("bill_categories")
      .select("id")
      .eq("mess_id", messA)
      .limit(1)
      .single();
    const { error } = await member.client.from("bills").insert({
      mess_id: messA,
      month_id: month!.id,
      category_id: category!.id,
      amount_poisha: 100,
    });
    expect(error).not.toBeNull();
  });
});

describe("activity log", () => {
  it("records who did what, and nobody can change it", async () => {
    const { data } = await member.client
      .from("audit_log")
      .select("id, actor_id, table_name, action")
      .eq("mess_id", messA)
      .eq("table_name", "bazar_entries")
      .eq("action", "INSERT");
    expect(data!.some((row) => row.actor_id === member.id)).toBe(true);

    const id = data![0].id;
    const update = await manager.client
      .from("audit_log")
      .update({ action: "DELETE" })
      .eq("id", id);
    expect(update.error).not.toBeNull();
    const del = await manager.client.from("audit_log").delete().eq("id", id);
    expect(del.error).not.toBeNull();
  });
});

describe("managers", () => {
  it("are always recorded as the creator of their bills, saved through save_bill", async () => {
    const { data: month } = await manager.client
      .from("months")
      .select("id")
      .eq("mess_id", messA)
      .limit(1)
      .single();
    const { data: category } = await manager.client
      .from("bill_categories")
      .select("id")
      .eq("mess_id", messA)
      .eq("key", "rent")
      .single();
    const direct = await manager.client.from("bills").insert({
      mess_id: messA,
      month_id: month!.id,
      category_id: category!.id,
      amount_poisha: 100,
    });
    expect(direct.error).not.toBeNull(); // only through save_bill

    const { data: billId, error } = await manager.client.rpc("save_bill", {
      p_id: null as unknown as string,
      p_month_id: month!.id,
      p_category_id: category!.id,
      p_amount: 500000,
      p_note: "",
      p_paid_by: null as unknown as string,
      p_recurring: false,
      p_shares: null as unknown as Record<string, number>,
    });
    expect(error).toBeNull();
    const { data } = await manager.client
      .from("bills")
      .select("created_by, split")
      .eq("id", billId!)
      .single();
    expect(data).toEqual({ created_by: manager.id, split: "days" });
  });

  it("custom bill shares must add up to the bill", async () => {
    const { data: month } = await manager.client
      .from("months")
      .select("id")
      .eq("mess_id", messA)
      .limit(1)
      .single();
    const { data: category } = await manager.client
      .from("bill_categories")
      .select("id")
      .eq("mess_id", messA)
      .eq("key", "internet")
      .single();
    const args = {
      p_id: null as unknown as string,
      p_month_id: month!.id,
      p_category_id: category!.id,
      p_amount: 1000,
      p_note: "",
      p_paid_by: null as unknown as string,
      p_recurring: false,
    };
    const wrong = await manager.client.rpc("save_bill", {
      ...args,
      p_shares: { [managerRowId]: 600, [memberRowId]: 300 },
    });
    expect(wrong.error?.message).toBe("shares_mismatch");
    // A negative share can't make the sum match.
    const negative = await manager.client.rpc("save_bill", {
      ...args,
      p_shares: { [managerRowId]: 2000, [memberRowId]: -1000 },
    });
    expect(negative.error?.message).toBe("invalid");
    const right = await manager.client.rpc("save_bill", {
      ...args,
      p_shares: { [managerRowId]: 700, [memberRowId]: 300 },
    });
    expect(right.error).toBeNull();
    const { data: shares } = await member.client
      .from("bill_shares")
      .select("member_id, amount_poisha")
      .eq("bill_id", right.data!);
    expect(shares).toHaveLength(2);

    const byMember = await member.client.rpc("save_bill", {
      ...args,
      p_shares: null as unknown as Record<string, number>,
    });
    expect(byMember.error?.message).toBe("not_manager");
  });

  it("allow half meals but nothing in between", async () => {
    const half = await manager.client
      .from("meals")
      .update({ dinner: 0.5 })
      .eq("member_id", managerRowId)
      .eq("date", firstOfNextMonth())
      .select("dinner");
    expect(half.data).toEqual([{ dinner: 0.5 }]);
    const odd = await manager.client
      .from("meals")
      .update({ dinner: 0.3 })
      .eq("member_id", managerRowId)
      .eq("date", firstOfNextMonth());
    expect(odd.error).not.toBeNull();
  });

  it("set the member order; members can't", async () => {
    const ok = await manager.client
      .from("mess_members")
      .update({ sort_order: 9 })
      .eq("id", memberRowId);
    expect(ok.error).toBeNull();
    const no = await member.client
      .from("mess_members")
      .update({ sort_order: 1 })
      .eq("id", memberRowId);
    expect(no.error?.message).toBe("not_manager");
  });

  it("only record shoppers from their own mess", async () => {
    const ok = await manager.client.from("bazar_entries").insert({
      mess_id: messA,
      date: dhakaToday(),
      amount_poisha: 100,
      shopper_ids: [managerRowId, memberRowId],
    });
    expect(ok.error).toBeNull();
    const { data: outsiderRow } = await outsider.client
      .from("mess_members")
      .select("id")
      .eq("mess_id", messB)
      .single();
    const bad = await manager.client.from("bazar_entries").insert({
      mess_id: messA,
      date: dhakaToday(),
      amount_poisha: 100,
      shopper_ids: [outsiderRow!.id],
    });
    expect(bad.error?.message).toBe("invalid");
  });

  it("keep useful numbers; members can read but not write them", async () => {
    const add = await manager.client.from("mess_contacts").insert({
      mess_id: messA,
      name: "Khala",
      phone: "01711-000111",
      is_cook: true,
    });
    expect(add.error).toBeNull();
    const { data } = await member.client
      .from("mess_contacts")
      .select("name, is_cook")
      .eq("mess_id", messA);
    expect(data).toEqual([{ name: "Khala", is_cook: true }]);
    const memberAdd = await member.client
      .from("mess_contacts")
      .insert({ mess_id: messA, name: "X", phone: "0123456" });
    expect(memberAdd.error).not.toBeNull();
    const outsiderRead = await outsider.client
      .from("mess_contacts")
      .select("id")
      .eq("mess_id", messA);
    expect(outsiderRead.data).toEqual([]);
  });

  it("can't run the new-month job; the server can", async () => {
    const byManager = await manager.client.rpc("start_new_months");
    expect(byManager.error).not.toBeNull();
    const byServer = await admin.rpc("start_new_months");
    expect(byServer.error).toBeNull();
    expect(byServer.data).toBeGreaterThan(0);
  });

  it("cannot step down while they are the only manager", async () => {
    const { error } = await manager.client
      .from("mess_members")
      .update({ role: "member" })
      .eq("id", managerRowId);
    expect(error?.message).toBe("last_manager");
  });

  it("can add an offline member, who gets meal rows", async () => {
    const { data, error } = await manager.client
      .from("mess_members")
      .insert({
        mess_id: messA,
        display_name: "Uncle (no phone)",
        joined_on: dhakaToday(),
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    const { data: meals } = await manager.client
      .from("meals")
      .select("id")
      .eq("member_id", data!.id);
    expect(meals!.length).toBeGreaterThan(0);
  });
});

describe("closed months", () => {
  let prevMonthId: string;

  beforeAll(async () => {
    const prev = previousMonth();
    const { data, error } = await admin
      .from("months")
      .insert({ mess_id: messA, year: prev.year, month: prev.month })
      .select("id")
      .single();
    if (error) throw error;
    prevMonthId = data.id;
  });

  it("refuses to close with balances that don't match the cash in hand", async () => {
    const { error } = await admin.rpc("close_month", {
      p_month_id: prevMonthId,
      p_actor: manager.id,
      p_balances: { [memberRowId]: 500 },
    });
    expect(error?.message).toBe("balance_mismatch");
  });

  it("only the server can close a month", async () => {
    const { error } = await manager.client.rpc("close_month", {
      p_month_id: prevMonthId,
      p_actor: manager.id,
      p_balances: {},
    });
    expect(error).not.toBeNull();
  });

  it("locks every entry in a closed month", async () => {
    const closed = await admin.rpc("close_month", {
      p_month_id: prevMonthId,
      p_actor: manager.id,
      p_balances: {},
    });
    expect(closed.error).toBeNull();
    const { error } = await manager.client.from("bazar_entries").insert({
      mess_id: messA,
      date: previousMonth().firstDay,
      amount_poisha: 1000,
    });
    expect(error?.message).toBe("month_closed");
  });

  it("members cannot reopen; managers can with a reason", async () => {
    const byMember = await member.client.rpc("reopen_month", {
      p_month_id: prevMonthId,
      p_reason: "please",
    });
    expect(byMember.error?.message).toBe("not_manager");
    const noReason = await manager.client.rpc("reopen_month", {
      p_month_id: prevMonthId,
      p_reason: "",
    });
    expect(noReason.error?.message).toBe("reason_required");
    const ok = await manager.client.rpc("reopen_month", {
      p_month_id: prevMonthId,
      p_reason: "Forgot a bill",
    });
    expect(ok.error).toBeNull();
    const { error } = await manager.client.from("bazar_entries").insert({
      mess_id: messA,
      date: previousMonth().firstDay,
      amount_poisha: 1000,
    });
    expect(error).toBeNull();
  });

  it("refuses to close the current month before it ends", async () => {
    const { data } = await admin
      .from("months")
      .select("id")
      .eq("mess_id", messA)
      .order("year")
      .order("month");
    const current = data![1].id; // previous, current, next
    const { error } = await admin.rpc("close_month", {
      p_month_id: current,
      p_actor: manager.id,
      p_balances: {},
    });
    expect(error?.message).toBe("month_not_ended");
  });
});

describe("email invites", () => {
  it("lets a manager pre-approve someone by email, who joins as manager on sign-in", async () => {
    const email = testEmail("Invited");
    const { error } = await manager.client.from("mess_invites").insert({
      mess_id: messA,
      email: email.toUpperCase(),
      display_name: "Nayeem",
      role: "manager",
    });
    expect(error).toBeNull();

    const invited = await newUser("Invited", email);
    const { data: joined } = await invited.client.rpc("accept_email_invite");
    expect(joined).toBe(messA);
    const { data: row } = await invited.client
      .from("mess_members")
      .select("role, display_name")
      .eq("user_id", invited.id)
      .single();
    expect(row).toEqual({ role: "manager", display_name: "Nayeem" });

    const { data: left } = await manager.client
      .from("mess_invites")
      .select("id")
      .eq("mess_id", messA);
    expect(left).toEqual([]); // used up
  });

  it("does nothing for people without an invite", async () => {
    const stranger = await newUser("NoInvite");
    const { data } = await stranger.client.rpc("accept_email_invite");
    expect(data).toBeNull();
  });

  it("members can neither see nor create invites", async () => {
    const insert = await member.client
      .from("mess_invites")
      .insert({ mess_id: messA, email: testEmail("x"), display_name: "X" });
    expect(insert.error).not.toBeNull();
    await manager.client
      .from("mess_invites")
      .insert({ mess_id: messA, email: testEmail("y"), display_name: "Y" });
    const { data } = await member.client.from("mess_invites").select("id");
    expect(data).toEqual([]);
  });

  it("keeps invited emails out of the activity log members can read", async () => {
    const email = testEmail("private");
    await manager.client
      .from("mess_invites")
      .insert({ mess_id: messA, email, display_name: "Private" });
    const { data } = await member.client
      .from("audit_log")
      .select("new")
      .eq("table_name", "mess_invites");
    expect(data?.length).toBeGreaterThan(0);
    expect(JSON.stringify(data)).not.toContain(email);
  });
});

describe("sign-ins", () => {
  it("are recorded in the mess activity with who signed in", async () => {
    const { error } = await member.client.rpc("log_sign_in");
    expect(error).toBeNull();
    // Repeating it straight away doesn't add more entries (no flooding the Activity page).
    expect((await member.client.rpc("log_sign_in")).error).toBeNull();
    const { data } = await manager.client
      .from("audit_log")
      .select("actor_id, action, mess_id")
      .eq("action", "SIGN_IN")
      .eq("actor_id", member.id);
    expect(data).toEqual([
      { actor_id: member.id, action: "SIGN_IN", mess_id: messA },
    ]);
  });
});

describe("receipt photos", () => {
  const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
    type: "image/png",
  });

  it("members upload into their own mess folder and others can't read them", async () => {
    const path = `${messA}/test-${Date.now()}.png`;
    const up = await member.client.storage.from("receipts").upload(path, png);
    expect(up.error).toBeNull();
    const mine = await manager.client.storage.from("receipts").download(path);
    expect(mine.error).toBeNull();
    const theirs = await outsider.client.storage
      .from("receipts")
      .download(path);
    expect(theirs.error).not.toBeNull();
    const wrongFolder = await member.client.storage
      .from("receipts")
      .upload(`${messB}/x.png`, png);
    expect(wrongFolder.error).not.toBeNull();
  });
});

describe("Google Sheets mirror", () => {
  it("marks a month for syncing only when the mess has a sheet", async () => {
    const before = await admin
      .from("sheet_sync_state")
      .select("month_id")
      .eq("mess_id", messA);
    expect(before.data).toEqual([]);

    await admin
      .from("messes")
      .update({ sheet_id: "test-sheet-id-1234567890" })
      .eq("id", messA);
    await manager.client
      .from("meals")
      .update({ dinner: 1 })
      .eq("member_id", managerRowId)
      .eq("date", firstOfNextMonth());
    const { data } = await admin
      .from("sheet_sync_state")
      .select("dirty_since")
      .eq("mess_id", messA);
    expect(data?.length).toBeGreaterThan(0);
    expect(data![0].dirty_since).not.toBeNull();
    await admin.from("messes").update({ sheet_id: null }).eq("id", messA);
  });

  it("a change made during a sync keeps the month marked: the time moves to the latest change", async () => {
    await admin
      .from("messes")
      .update({ sheet_id: "test-sheet-id-1234567890" })
      .eq("id", messA);
    const change = (dinner: number) =>
      manager.client
        .from("meals")
        .update({ dinner })
        .eq("member_id", managerRowId)
        .eq("date", firstOfNextMonth());
    const since = async () =>
      (
        await admin
          .from("sheet_sync_state")
          .select("dirty_since")
          .eq("mess_id", messA)
          .not("dirty_since", "is", null)
          .single()
      ).data!.dirty_since!;
    await change(0);
    const first = await since();
    await new Promise((r) => setTimeout(r, 50));
    await change(1);
    expect(new Date(await since()).getTime()).toBeGreaterThan(
      new Date(first).getTime(),
    );
    await admin.from("messes").update({ sheet_id: null }).eq("id", messA);
  });

  it("only one sync of a month runs at a time, and only the server can claim one", async () => {
    const { data: month } = await admin
      .from("months")
      .select("id")
      .eq("mess_id", messA)
      .limit(1)
      .single();
    const claim = () =>
      admin.rpc("claim_sheet_sync", { p_month_id: month!.id });
    expect((await claim()).data).toBe(true);
    expect((await claim()).data).toBe(false); // busy: the month stays marked for the retry job
    const { data: state } = await admin
      .from("sheet_sync_state")
      .select("dirty_since")
      .eq("month_id", month!.id)
      .single();
    expect(state?.dirty_since).not.toBeNull();
    await admin
      .from("sheet_sync_state")
      .update({ sync_lock_until: null })
      .eq("month_id", month!.id);
    expect((await claim()).data).toBe(true);
    await admin
      .from("sheet_sync_state")
      .update({ sync_lock_until: null, dirty_since: null })
      .eq("month_id", month!.id);
    const { error } = await manager.client.rpc("claim_sheet_sync", {
      p_month_id: month!.id,
    });
    expect(error).not.toBeNull();
  });

  it("money corrected in the sheet: only that entry of this mess and month, dates inside the month, server only", async () => {
    const today = dhakaToday();
    const { data: entry } = await manager.client
      .from("bazar_entries")
      .insert({
        mess_id: messA,
        date: today,
        amount_poisha: 4000,
        note: "aldda",
      })
      .select("id, month_id")
      .single()
      .throwOnError();
    const edit = (over: Record<string, unknown> = {}) => [
      {
        kind: "bazar",
        id: entry!.id,
        date: today,
        amount: 14000,
        note: "aldda, kopi",
        ...over,
      },
    ];
    const run = (p_mess_id: string, p_edits: unknown) =>
      admin.rpc("apply_sheet_money_edits", {
        p_mess_id,
        p_month_id: entry!.month_id,
        p_edits: p_edits as never,
      });

    // Only the server.
    expect(
      (
        await manager.client.rpc("apply_sheet_money_edits", {
          p_mess_id: messA,
          p_month_id: entry!.month_id,
          p_edits: edit() as never,
        })
      ).error,
    ).not.toBeNull();
    // Another mess can't reach this entry through its own month.
    expect((await run(messB, edit())).error).not.toBeNull();
    // A date outside the month is refused, and nothing changes.
    expect(
      (await run(messA, edit({ date: "2020-01-01" }))).error,
    ).not.toBeNull();

    const { data: count, error } = await run(messA, edit());
    expect(error).toBeNull();
    expect(count).toBe(1);
    const { data: after } = await admin
      .from("bazar_entries")
      .select("amount_poisha, note, status")
      .eq("id", entry!.id)
      .single();
    expect(after).toEqual({
      amount_poisha: 14000,
      note: "aldda, kopi",
      status: "approved",
    });
  });

  it("changes from the mess's sheet: server only, this mess's open month only, dates inside it", async () => {
    const { data: m } = await admin
      .from("months")
      .select("id, year, month")
      .eq("mess_id", messA)
      .eq("status", "open")
      .limit(1)
      .single();
    const first = `${m!.year}-${String(m!.month).padStart(2, "0")}-01`;
    const changes = {
      bazar_insert: [
        { key: "0", date: first, amount: 1000, note: "test", shoppers: [] },
      ],
    };
    expect(
      (
        await manager.client.rpc("apply_sheet_sync", {
          p_mess_id: messA,
          p_month_id: m!.id,
          p_changes: changes as never,
        })
      ).error,
    ).not.toBeNull();
    expect(
      (
        await admin.rpc("apply_sheet_sync", {
          p_mess_id: messB,
          p_month_id: m!.id,
          p_changes: changes as never,
        })
      ).error?.message,
    ).toBe("month_closed"); // another mess's month is never reached
    expect(
      (
        await admin.rpc("apply_sheet_sync", {
          p_mess_id: messA,
          p_month_id: m!.id,
          p_changes: {
            bazar_insert: [{ ...changes.bazar_insert[0], date: "2020-01-01" }],
          } as never,
        })
      ).error?.message,
    ).toBe("invalid");
    const ok = await admin.rpc("apply_sheet_sync", {
      p_mess_id: messA,
      p_month_id: m!.id,
      p_changes: changes as never,
    });
    expect(ok.error).toBeNull();
    const id = (ok.data as { bazar: Record<string, string> }).bazar["0"];
    const { data: row } = await admin
      .from("bazar_entries")
      .select("status, amount_poisha")
      .eq("id", id)
      .single();
    expect(row).toEqual({ status: "approved", amount_poisha: 1000 });
  });

  it("a bill typed into the sheet's empty bill block creates the month's bill with its shares and collector", async () => {
    const { data: m } = await admin
      .from("months")
      .select("id")
      .eq("mess_id", messA)
      .eq("status", "open")
      .limit(1)
      .single();
    const shares = { [managerRowId]: 300000 };
    const { error } = await admin.rpc("apply_sheet_sync", {
      p_mess_id: messA,
      p_month_id: m!.id,
      p_changes: {
        bill_insert: [
          {
            key: "internet",
            title: "wifi bill",
            collector: managerRowId,
            shares,
          },
        ],
      } as never,
    });
    expect(error).toBeNull();
    const { data: bill } = await admin
      .from("bills")
      .select(
        "amount_poisha, split, recurring, paid_by_member_id, bill_categories(key), bill_shares(member_id, amount_poisha)",
      )
      .eq("month_id", m!.id)
      .eq("amount_poisha", 300000)
      .single();
    expect(bill).toEqual({
      amount_poisha: 300000,
      split: "custom",
      recurring: false,
      paid_by_member_id: managerRowId,
      bill_categories: { key: "internet" },
      bill_shares: [{ member_id: managerRowId, amount_poisha: 300000 }],
    });
  });

  it("only the server can connect a sheet", async () => {
    const { error } = await manager.client.rpc("set_mess_sheet", {
      p_mess_id: messA,
      p_actor: manager.id,
      p_sheet_id: "x",
    });
    expect(error).not.toBeNull();
  });
});
