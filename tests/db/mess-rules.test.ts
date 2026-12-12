// The mess's own rules (2026-11-25): bills collected separately, claiming a member row, automatic close.
// Needs the local stack: npx supabase start.
import { beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  dhakaToday,
  firstOfNextMonth,
  newUser,
  previousMonth,
  testEmail,
  type Client,
} from "./helpers";

type User = { id: string; client: Client };
let manager: User;
let payer: User; // an ordinary member
let collector: User; // an ordinary member who collects the rent
let outsider: User;
let mess: string;
let rows: { manager: string; payer: string; collector: string };
let billId: string;

async function join(user: User, code: string, name: string) {
  const { error } = await user.client.rpc("request_join", {
    p_code: code,
    p_display_name: name,
  });
  if (error) throw error;
  const { data } = await manager.client
    .from("join_requests")
    .select("id")
    .eq("user_id", user.id)
    .eq("status", "pending")
    .single();
  const decided = await manager.client.rpc("decide_join", {
    p_request_id: data!.id,
    p_approve: true,
  });
  if (decided.error) throw decided.error;
}

async function memberRow(userId: string) {
  const { data } = await admin
    .from("mess_members")
    .select("id")
    .eq("mess_id", mess)
    .eq("user_id", userId)
    .single();
  return data!.id;
}

beforeAll(async () => {
  [manager, payer, collector, outsider] = await Promise.all([
    newUser("Boss"),
    newUser("Payer"),
    newUser("Collector"),
    newUser("Stranger"),
  ]);
  const created = await manager.client.rpc("create_mess", {
    p_name: "Rules Mess",
    p_display_name: "Boss",
  });
  if (created.error) throw created.error;
  mess = created.data;
  const { data: m } = await admin
    .from("messes")
    .select("invite_code, bills_mode")
    .eq("id", mess)
    .single();
  expect(m!.bills_mode).toBe("separate"); // the default for new messes
  await join(payer, m!.invite_code, "Payer");
  await join(collector, m!.invite_code, "Collector");
  rows = {
    manager: await memberRow(manager.id),
    payer: await memberRow(payer.id),
    collector: await memberRow(collector.id),
  };

  const [{ data: month }, { data: rent }] = await Promise.all([
    admin
      .from("months")
      .select("id")
      .eq("mess_id", mess)
      .eq("year", Number(dhakaToday().slice(0, 4)))
      .eq("month", Number(dhakaToday().slice(5, 7)))
      .single(),
    admin
      .from("bill_categories")
      .select("id")
      .eq("mess_id", mess)
      .eq("key", "rent")
      .single(),
  ]);
  const bill = await manager.client.rpc("save_bill", {
    p_id: null as unknown as string,
    p_month_id: month!.id,
    p_category_id: rent!.id,
    p_amount: 600,
    p_note: "",
    p_paid_by: rows.collector, // collects everyone's share
    p_recurring: true,
    p_shares: { [rows.manager]: 100, [rows.payer]: 200, [rows.collector]: 300 },
  });
  if (bill.error) throw bill.error;
  billId = bill.data;
});

describe("bill payments (bills collected separately)", () => {
  let claim: string;

  it("a member says they paid their own share, and it waits for a check", async () => {
    const { data, error } = await payer.client.rpc("record_bill_payment", {
      p_bill_id: billId,
      p_member_id: rows.payer,
      p_amount: 200,
      p_paid_on: dhakaToday(),
    });
    expect(error).toBeNull();
    claim = data!;
    const { data: row } = await admin
      .from("bill_payments")
      .select("status")
      .eq("id", claim)
      .single();
    expect(row!.status).toBe("pending");
  });

  it("a member can't record someone else's payment or decide their own", async () => {
    const other = await payer.client.rpc("record_bill_payment", {
      p_bill_id: billId,
      p_member_id: rows.manager,
      p_amount: 100,
      p_paid_on: dhakaToday(),
    });
    expect(other.error?.message).toBe("not_allowed");
    const self = await payer.client.rpc("decide_bill_payment", {
      p_id: claim,
      p_approve: true,
    });
    expect(self.error?.message).toBe("not_manager");
  });

  it("the bill's collector confirms claims and records money received", async () => {
    const confirm = await collector.client.rpc("decide_bill_payment", {
      p_id: claim,
      p_approve: true,
    });
    expect(confirm.error).toBeNull();
    const received = await collector.client.rpc("record_bill_payment", {
      p_bill_id: billId,
      p_member_id: rows.manager,
      p_amount: 100,
      p_paid_on: dhakaToday(),
    });
    expect(received.error).toBeNull();
    const { data } = await admin
      .from("bill_payments")
      .select("member_id, status")
      .eq("bill_id", billId)
      .order("created_at");
    expect(data).toEqual([
      { member_id: rows.payer, status: "approved" },
      { member_id: rows.manager, status: "approved" },
    ]);
  });

  it("rejects zero amounts and people from another mess", async () => {
    const zero = await manager.client.rpc("record_bill_payment", {
      p_bill_id: billId,
      p_member_id: rows.payer,
      p_amount: 0,
      p_paid_on: dhakaToday(),
    });
    expect(zero.error?.message).toBe("invalid");
    const stranger = await outsider.client.rpc("record_bill_payment", {
      p_bill_id: billId,
      p_member_id: rows.payer,
      p_amount: 100,
      p_paid_on: dhakaToday(),
    });
    expect(stranger.error?.message).toBe("not_member");
  });

  it("members read payments; outsiders don't; nobody writes the table directly", async () => {
    const mine = await payer.client.from("bill_payments").select("id");
    expect(mine.data!.length).toBe(2);
    const theirs = await outsider.client.from("bill_payments").select("id");
    expect(theirs.data).toEqual([]);
    const direct = await manager.client.from("bill_payments").insert({
      mess_id: mess,
      month_id: "00000000-0000-0000-0000-000000000000",
      bill_id: billId,
      member_id: rows.payer,
      amount_poisha: 5,
    });
    expect(direct.error).not.toBeNull();
  });

  it("only the payer (while it waits) or a manager/collector can remove a payment", async () => {
    const { data: id } = await payer.client.rpc("record_bill_payment", {
      p_bill_id: billId,
      p_member_id: rows.payer,
      p_amount: 1,
      p_paid_on: dhakaToday(),
    });
    const notYours = await outsider.client.rpc("delete_bill_payment", {
      p_id: id!,
    });
    expect(notYours.error).not.toBeNull();
    const own = await payer.client.rpc("delete_bill_payment", { p_id: id! });
    expect(own.error).toBeNull();
  });
});

describe("no gaps when a value is missing", () => {
  it("outsiders can't decide payments, and members can't record others' on a bill with no collector", async () => {
    const { data: id } = await payer.client.rpc("record_bill_payment", {
      p_bill_id: billId,
      p_member_id: rows.payer,
      p_amount: 2,
      p_paid_on: dhakaToday(),
    });
    const decide = await outsider.client.rpc("decide_bill_payment", {
      p_id: id!,
      p_approve: true,
    });
    expect(decide.error?.message).toBe("not_manager");
    await payer.client.rpc("delete_bill_payment", { p_id: id! });

    const { data: month } = await admin
      .from("bills")
      .select("month_id, category_id")
      .eq("id", billId)
      .single();
    const noCollector = await manager.client.rpc("save_bill", {
      p_id: null as unknown as string,
      p_month_id: month!.month_id,
      p_category_id: month!.category_id,
      p_amount: 100,
      p_note: "",
      p_paid_by: null as unknown as string,
      p_recurring: false,
      p_shares: null as unknown as Record<string, number>,
    });
    const other = await payer.client.rpc("record_bill_payment", {
      p_bill_id: noCollector.data!,
      p_member_id: rows.manager,
      p_amount: 5,
      p_paid_on: dhakaToday(),
    });
    expect(other.error?.message).toBe("not_allowed");
  });
});

describe("closing", () => {
  it("leaves separately collected bills out of the cash check, and the server can close without a person", async () => {
    const prev = previousMonth();
    const { data: month } = await admin
      .from("months")
      .insert({ mess_id: mess, year: prev.year, month: prev.month })
      .select("id")
      .single();
    const { data: rent } = await admin
      .from("bill_categories")
      .select("id")
      .eq("mess_id", mess)
      .eq("key", "rent")
      .single();
    const bill = await manager.client.rpc("save_bill", {
      p_id: null as unknown as string,
      p_month_id: month!.id,
      p_category_id: rent!.id,
      p_amount: 900,
      p_note: "",
      p_paid_by: null as unknown as string, // pooled, this would come out of the cash
      p_recurring: false,
      p_shares: null as unknown as Record<string, number>,
    });
    expect(bill.error).toBeNull();
    // Separate: cash in hand is 0, so empty balances match.
    const closed = await admin.rpc("close_month", {
      p_month_id: month!.id,
      p_actor: null as unknown as string,
      p_balances: {},
    });
    expect(closed.error).toBeNull();
    const { data } = await admin
      .from("months")
      .select("status, closed_by")
      .eq("id", month!.id)
      .single();
    expect(data).toEqual({ status: "closed", closed_by: null });
  });

  it("a person can't use the automatic close", async () => {
    const { error } = await manager.client.rpc("close_month", {
      p_month_id: "00000000-0000-0000-0000-000000000000",
      p_actor: null as unknown as string,
      p_balances: {},
    });
    expect(error).not.toBeNull();
  });
});

describe("a member without an account claims their row", () => {
  it("by an email invite: signing in links the account, history stays", async () => {
    const { data: nabil } = await manager.client
      .from("mess_members")
      .insert({ mess_id: mess, display_name: "Nabil", joined_on: dhakaToday() })
      .select("id")
      .single();
    const email = testEmail("nabil");
    const invite = await manager.client.from("mess_invites").insert({
      mess_id: mess,
      email,
      display_name: "Nabil Real",
      member_id: nabil!.id,
    });
    expect(invite.error).toBeNull();

    const person = await newUser("Nabil", email);
    const { data: joined, error } = await person.client.rpc(
      "accept_email_invite",
    );
    expect(error).toBeNull();
    expect(joined).toBe(mess);
    const { data: rowsNow } = await admin
      .from("mess_members")
      .select("id, display_name")
      .eq("user_id", person.id);
    // The same row (history kept), now with the name given in the invite.
    expect(rowsNow).toEqual([{ id: nabil!.id, display_name: "Nabil Real" }]);
    const { data: log } = await admin
      .from("audit_log")
      .select("actor_id, action")
      .eq("table_name", "mess_members")
      .eq("row_id", nabil!.id)
      .eq("action", "UPDATE");
    expect(log).toEqual([{ actor_id: person.id, action: "UPDATE" }]);
  });

  it("by approving a join request as that member", async () => {
    const { data: rakib } = await manager.client
      .from("mess_members")
      .insert({
        mess_id: mess,
        display_name: "Rakib",
        joined_on: dhakaToday(),
      })
      .select("id")
      .single();
    const person = await newUser("Rakib");
    const { data: m } = await admin
      .from("messes")
      .select("invite_code")
      .eq("id", mess)
      .single();
    await person.client.rpc("request_join", {
      p_code: m!.invite_code,
      p_display_name: "Jak",
    });
    const { data: request } = await manager.client
      .from("join_requests")
      .select("id")
      .eq("user_id", person.id)
      .single();
    const { error } = await manager.client.rpc("decide_join", {
      p_request_id: request!.id,
      p_approve: true,
      p_member_id: rakib!.id,
    });
    expect(error).toBeNull();
    const { data } = await admin
      .from("mess_members")
      .select("id")
      .eq("user_id", person.id);
    expect(data).toEqual([{ id: rakib!.id }]);
  });

  it("can't point an invite at someone who already has an account", async () => {
    const { error } = await manager.client.from("mess_invites").insert({
      mess_id: mess,
      email: testEmail("x"),
      display_name: "X",
      member_id: rows.payer,
    });
    expect(error?.message).toBe("invalid");
  });
});

describe("a month in one call", () => {
  it("gives members the month list, settings and the month's data", async () => {
    const { data, error } = await payer.client.rpc("get_month_data", {
      p_mess_id: mess,
      p_month: null as unknown as string,
    });
    expect(error).toBeNull();
    const json = data as {
      months: { year: number; month: number }[];
      mess: { bills_mode: string };
      month: { year: number; month: number };
      data: { members: unknown[]; bills: { bill_shares: unknown[] }[] };
    };
    expect(json.month).toMatchObject({
      year: Number(dhakaToday().slice(0, 4)),
      month: Number(dhakaToday().slice(5, 7)),
    });
    expect(json.mess.bills_mode).toBe("separate");
    expect(json.data.members.length).toBeGreaterThanOrEqual(3);
    expect(json.data.bills.some((b) => b.bill_shares.length === 3)).toBe(true);
  });

  it("refuses people from another mess, by mess or by month", async () => {
    const byMess = await outsider.client.rpc("get_month_data", {
      p_mess_id: mess,
      p_month: null as unknown as string,
    });
    expect(byMess.error?.message).toBe("not_member");
    const { data: month } = await admin
      .from("months")
      .select("id")
      .eq("mess_id", mess)
      .limit(1)
      .single();
    const byMonth = await outsider.client.rpc("get_month", {
      p_month_id: month!.id,
    });
    expect(byMonth.error?.message).toBe("not_member");
  });
});

describe("chosen meals, future dates, removing members", () => {
  const nextWeek = () => {
    const d = new Date(`${dhakaToday()}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 7);
    return d.toISOString().slice(0, 10);
  };

  it("a manager's change marks the meal as chosen; regular-meal changes leave it alone", async () => {
    const day = firstOfNextMonth();
    await manager.client
      .from("meals")
      .update({ dinner: 0.5 })
      .eq("member_id", rows.payer)
      .eq("date", day);
    const { data: set } = await admin
      .from("meals")
      .select("dinner, dinner_set, breakfast_set")
      .eq("member_id", rows.payer)
      .eq("date", day)
      .single();
    expect(set).toEqual({
      dinner: 0.5,
      dinner_set: true,
      breakfast_set: false,
    });
    // The member's regular meals change (manager does it): only the unchosen breakfast follows.
    await manager.client
      .from("mess_members")
      .update({ default_breakfast: false, default_dinner: false })
      .eq("id", rows.payer);
    const { data: after } = await admin
      .from("meals")
      .select("breakfast, dinner")
      .eq("member_id", rows.payer)
      .eq("date", day)
      .single();
    expect(after).toEqual({ breakfast: 0, dinner: 0.5 });
  });

  it("accepts bazar and deposits dated later this month (the sheet has them; they count in the month)", async () => {
    const bazar = await manager.client
      .from("bazar_entries")
      .insert({ mess_id: mess, date: nextWeek(), amount_poisha: 100 });
    expect(bazar.error).toBeNull();
    const deposit = await manager.client.from("deposits").insert({
      mess_id: mess,
      member_id: rows.payer,
      date: nextWeek(),
      amount_poisha: 100,
    });
    expect(deposit.error).toBeNull();
  });

  describe("bazar paid from own money", () => {
    const linked = async (bazarId: string) =>
      (
        await admin
          .from("deposits")
          .select("member_id, amount_poisha, date, status, type, note")
          .eq("bazar_entry_id", bazarId)
      ).data ?? [];

    it("becomes a deposit for the shopper, follows edits, and goes with the bazar", async () => {
      const day = dhakaToday();
      const { data: entry } = await manager.client
        .from("bazar_entries")
        .insert({
          mess_id: mess,
          date: day,
          amount_poisha: 26500,
          note: "chicken",
          paid_by_member_id: rows.payer,
        })
        .select("id")
        .single()
        .throwOnError();
      expect(await linked(entry!.id)).toEqual([
        {
          member_id: rows.payer,
          amount_poisha: 26500,
          date: day,
          status: "approved",
          type: "deposit",
          note: "Bazar paid from own money",
        },
      ]);

      await manager.client
        .from("bazar_entries")
        .update({ amount_poisha: 30000 })
        .eq("id", entry!.id)
        .throwOnError();
      expect((await linked(entry!.id))[0].amount_poisha).toBe(30000);

      // Nobody changes the deposit directly: change the bazar instead.
      const dep = await admin
        .from("deposits")
        .select("id")
        .eq("bazar_entry_id", entry!.id)
        .single();
      const edit = await manager.client
        .from("deposits")
        .update({ amount_poisha: 1 })
        .eq("id", dep.data!.id);
      expect(edit.error?.message).toBe("linked_to_bazar");
      const del = await manager.client
        .from("deposits")
        .delete()
        .eq("id", dep.data!.id);
      expect(del.error?.message).toBe("linked_to_bazar");

      // Switching it to mess cash removes the deposit; switching back brings it back.
      await manager.client
        .from("bazar_entries")
        .update({ paid_by_member_id: null })
        .eq("id", entry!.id)
        .throwOnError();
      expect(await linked(entry!.id)).toEqual([]);
      await manager.client
        .from("bazar_entries")
        .update({ paid_by_member_id: rows.payer })
        .eq("id", entry!.id)
        .throwOnError();
      expect(await linked(entry!.id)).toHaveLength(1);

      await manager.client
        .from("bazar_entries")
        .delete()
        .eq("id", entry!.id)
        .throwOnError();
      const { count } = await admin
        .from("deposits")
        .select("id", { count: "exact", head: true })
        .eq("bazar_entry_id", entry!.id);
      expect(count).toBe(0);
    });

    it("a member's own-money bazar waits, and its deposit is approved or refused together with it", async () => {
      const { data: entry } = await payer.client
        .from("bazar_entries")
        .insert({
          mess_id: mess,
          date: dhakaToday(),
          amount_poisha: 8000,
          paid_by_member_id: rows.payer,
        })
        .select("id")
        .single()
        .throwOnError();
      expect((await linked(entry!.id))[0].status).toBe("pending");
      await manager.client
        .from("bazar_entries")
        .update({ status: "approved" })
        .eq("id", entry!.id)
        .throwOnError();
      expect((await linked(entry!.id))[0].status).toBe("approved");
      await manager.client
        .from("bazar_entries")
        .update({ status: "rejected" })
        .eq("id", entry!.id)
        .throwOnError();
      expect((await linked(entry!.id))[0].status).toBe("rejected");
    });

    it("a finished month with own-money bazar still closes (the cash check counts that bazar)", async () => {
      // Three months back, so it can't clash with the month the "closing" tests use.
      const [y, m] = dhakaToday().split("-").map(Number);
      const back = new Date(Date.UTC(y, m - 1 - 3, 1));
      const year = back.getUTCFullYear();
      const month = back.getUTCMonth() + 1;
      const day = `${year}-${String(month).padStart(2, "0")}-10`;
      const { data: mo } = await admin
        .from("months")
        .insert({ mess_id: mess, year, month })
        .select("id")
        .single()
        .throwOnError();
      await admin
        .from("meals")
        .upsert(
          {
            mess_id: mess,
            month_id: mo!.id,
            member_id: rows.payer,
            date: day,
            breakfast: 1,
          },
          { onConflict: "member_id,date" },
        )
        .throwOnError();
      const { data: bazar } = await admin
        .from("bazar_entries")
        .insert({
          mess_id: mess,
          date: day,
          amount_poisha: 50000,
          paid_by_member_id: rows.payer,
        })
        .select("id")
        .single()
        .throwOnError();
      // Without a manager behind it the entry starts waiting; the manager approves it.
      await manager.client
        .from("bazar_entries")
        .update({ status: "approved" })
        .eq("id", bazar!.id)
        .throwOnError();
      // Deposit +500 and bazar −500: the cash is 0, so everyone's balances add up to 0.
      const closed = await admin.rpc("close_month", {
        p_month_id: mo!.id,
        p_actor: null as unknown as string,
        p_balances: {},
      });
      expect(closed.error).toBeNull();
    });
  });

  it("removes a member with no history completely, and ends one with history", async () => {
    const { data: fresh } = await manager.client
      .from("mess_members")
      .insert({ mess_id: mess, display_name: "Typo", joined_on: dhakaToday() })
      .select("id")
      .single();
    const gone = await manager.client.rpc("remove_member", {
      p_member_id: fresh!.id,
    });
    expect(gone.data).toBe("deleted");
    const { data: none } = await admin
      .from("mess_members")
      .select("id")
      .eq("id", fresh!.id);
    expect(none).toEqual([]);

    const ended = await manager.client.rpc("remove_member", {
      p_member_id: rows.payer,
    });
    expect(ended.data).toBe("left"); // has bill payments
    const { data: payer } = await admin
      .from("mess_members")
      .select("left_on")
      .eq("id", rows.payer)
      .single();
    expect(payer!.left_on).toBe(dhakaToday());

    const notManager = await collector.client.rpc("remove_member", {
      p_member_id: rows.collector,
    });
    expect(notManager.error?.message).toBe("not_manager");
  });
});
