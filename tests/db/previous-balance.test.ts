import { beforeAll, expect, it } from "vitest";
import { admin, dhakaToday, newUser, type Client } from "./helpers";

// A due (or extra money) from before the app is part of the starting balance, and closing the month before it,
// again and again, must never wipe it or count it twice.
let manager: { id: string; client: Client };
let mess: string;
let person: string;
let lastMonth: string;
let thisMonth: string;

const set = (c: Client, month: string, amount: number, member = person) =>
  c.rpc("set_previous_balance", {
    p_month_id: month,
    p_member_id: member,
    p_amount: amount,
  });
const opening = async (month: string) =>
  (
    await admin
      .from("opening_balances")
      .select("amount_poisha, by_hand_poisha")
      .match({ month_id: month, member_id: person })
      .maybeSingle()
      .throwOnError()
  ).data;
const close = (balances: Record<string, number>) =>
  admin.rpc("close_month", {
    p_month_id: lastMonth,
    p_actor: manager.id,
    p_balances: balances,
  });

beforeAll(async () => {
  manager = await newUser("Boss");
  await manager.client
    .rpc("create_mess", { p_name: "Old dues", p_display_name: "Boss" })
    .throwOnError();
  mess = (
    await manager.client.from("messes").select("id").single().throwOnError()
  ).data.id;
  person = (
    await manager.client
      .from("mess_members")
      .select("id")
      .eq("mess_id", mess)
      .single()
      .throwOnError()
  ).data.id;
  const [y, m] = dhakaToday().split("-").map(Number);
  thisMonth = (
    await admin
      .from("months")
      .select("id")
      .match({ mess_id: mess, year: y, month: m })
      .single()
      .throwOnError()
  ).data.id;
  lastMonth = (
    await admin
      .from("months")
      .insert({
        mess_id: mess,
        year: m === 1 ? y - 1 : y,
        month: m === 1 ? 12 : m - 1,
      })
      .select("id")
      .single()
      .throwOnError()
  ).data.id;
});

it("a manager sets, changes and removes it; the activity log says so once each", async () => {
  expect((await set(manager.client, thisMonth, -50_000)).error).toBeNull();
  expect(await opening(thisMonth)).toEqual({
    amount_poisha: -50_000,
    by_hand_poisha: -50_000,
  });
  expect((await set(manager.client, thisMonth, -50_000)).error).toBeNull(); // saved twice: nothing new
  expect((await set(manager.client, thisMonth, 20_000)).error).toBeNull();
  expect((await set(manager.client, thisMonth, 0)).error).toBeNull();
  expect((await opening(thisMonth))?.amount_poisha).toBe(0);
  const { data } = await manager.client
    .from("audit_log")
    .select("new")
    .match({ mess_id: mess, table_name: "previous_balance" })
    .order("id")
    .throwOnError();
  expect(
    data.map((r) => (r.new as { amount_poisha: number }).amount_poisha),
  ).toEqual([-50_000, 20_000, 0]);
});

it("survives closing, reopening and closing the month before", async () => {
  await set(manager.client, lastMonth, -30_000).throwOnError();
  await set(manager.client, thisMonth, -50_000).throwOnError();
  // Last month: they started at -300 and nothing happened, so -300 comes over, on top of the -500.
  expect((await close({ [person]: -30_000 })).error).toBeNull();
  const both = { amount_poisha: -80_000, by_hand_poisha: -50_000 };
  expect(await opening(thisMonth)).toEqual(both);

  // The closed month is locked for this too.
  expect((await set(manager.client, lastMonth, 0)).error?.message).toBe(
    "month_closed",
  );
  await manager.client
    .rpc("reopen_month", { p_month_id: lastMonth, p_reason: "check" })
    .throwOnError();
  expect((await close({ [person]: -30_000 })).error).toBeNull();
  expect(await opening(thisMonth)).toEqual(both);

  // Removing the due leaves what came over.
  await set(manager.client, thisMonth, 0).throwOnError();
  expect((await opening(thisMonth))?.amount_poisha).toBe(-30_000);
});

it("only this mess's managers, for this mess's people, within limits", async () => {
  const stranger = await newUser("Stranger");
  expect((await set(stranger.client, thisMonth, -100)).error?.message).toBe(
    "not_manager",
  );
  const member = await newUser("Karim");
  await admin
    .from("mess_members")
    .insert({
      mess_id: mess,
      user_id: member.id,
      display_name: "Karim",
      joined_on: dhakaToday(),
    })
    .throwOnError();
  expect((await set(member.client, thisMonth, -100)).error?.message).toBe(
    "not_manager",
  );
  // Nor by writing the table directly.
  const direct = await manager.client
    .from("opening_balances")
    .update({ by_hand_poisha: 1 })
    .eq("month_id", thisMonth);
  expect(direct.error).not.toBeNull();
  expect(
    (await set(manager.client, thisMonth, -100, mess)).error?.message,
  ).toBe("invalid");
  expect(
    (await set(manager.client, thisMonth, -2_000_000_000)).error?.message,
  ).toBe("invalid");
});
