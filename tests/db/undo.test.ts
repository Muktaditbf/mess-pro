import { execSync } from "node:child_process";
import { beforeAll, expect, it } from "vitest";
import { admin, dhakaToday, newUser, type Client } from "./helpers";

// Undoing a delete must bring back exactly what was there: amounts, who added it, its status, shares and payments.
let manager: { id: string; client: Client };
let member: { id: string; client: Client };
let mess: string;
let month: string;
let managerRow: string;
let memberRow: string;

const row = async (table: "bazar_entries" | "deposits" | "bills", id: string) =>
  (await admin.from(table).select("*").eq("id", id).maybeSingle()).data;
const undo = (c: Client, table: string, id: string) =>
  c.rpc("undo_delete", { p_table: table, p_id: id });
const remove = async (
  c: Client,
  table: "bazar_entries" | "deposits" | "bills",
  id: string,
) => {
  const { data, error } = await c
    .from(table)
    .delete()
    .eq("id", id)
    .select("id");
  expect(error).toBeNull();
  expect(data).toHaveLength(1);
};

beforeAll(async () => {
  [manager, member] = await Promise.all([newUser("Boss"), newUser("Karim")]);
  mess = (
    await manager.client
      .rpc("create_mess", { p_name: "Undo", p_display_name: "Boss" })
      .throwOnError()
  ).data as string;
  const { data: m } = await manager.client
    .from("messes")
    .select("id, invite_code")
    .single()
    .throwOnError();
  mess = m.id;
  await member.client
    .rpc("request_join", { p_code: m.invite_code, p_display_name: "Karim" })
    .throwOnError();
  const { data: request } = await manager.client
    .from("join_requests")
    .select("id")
    .single()
    .throwOnError();
  await manager.client
    .rpc("decide_join", { p_request_id: request.id, p_approve: true })
    .throwOnError();
  const { data: rows } = await admin
    .from("mess_members")
    .select("id, user_id")
    .eq("mess_id", mess)
    .throwOnError();
  managerRow = rows.find((r) => r.user_id === manager.id)!.id;
  memberRow = rows.find((r) => r.user_id === member.id)!.id;
  const [y, mo] = dhakaToday().split("-").map(Number);
  month = (
    await admin
      .from("months")
      .select("id")
      .match({ mess_id: mess, year: y, month: mo })
      .single()
      .throwOnError()
  ).data.id;
});

const addBazar = async (c: Client, paidBy: string | null) =>
  (
    await c
      .from("bazar_entries")
      .insert({
        mess_id: mess,
        date: dhakaToday(),
        amount_poisha: 125_000,
        note: "Rice",
        paid_by_member_id: paidBy,
        shopper_ids: [memberRow],
      })
      .select("id")
      .single()
      .throwOnError()
  ).data.id;

it("brings back a bazar and its own-money deposit, exactly", async () => {
  const id = await addBazar(manager.client, memberRow);
  const before = await row("bazar_entries", id);
  await remove(manager.client, "bazar_entries", id);
  expect((await undo(manager.client, "bazar_entries", id)).error).toBeNull();
  expect(await row("bazar_entries", id)).toEqual(before);
  const { data: linked } = await admin
    .from("deposits")
    .select("amount_poisha, status, member_id")
    .eq("bazar_entry_id", id);
  expect(linked).toEqual([
    { amount_poisha: 125_000, status: "approved", member_id: memberRow },
  ]);
  // Twice does nothing more.
  expect((await undo(manager.client, "bazar_entries", id)).error?.code).toBe(
    "23505",
  );
});

it("a manager's undo of a waiting entry keeps it waiting and keeps its owner", async () => {
  const id = await addBazar(member.client, memberRow);
  const before = await row("bazar_entries", id);
  expect(before).toMatchObject({ status: "pending", created_by: member.id });
  await remove(manager.client, "bazar_entries", id);
  expect((await undo(manager.client, "bazar_entries", id)).error).toBeNull();
  expect(await row("bazar_entries", id)).toEqual(before);
  const { data: linked } = await admin
    .from("deposits")
    .select("status")
    .eq("bazar_entry_id", id);
  expect(linked).toEqual([{ status: "pending" }]);
});

it("brings back a bill with its shares and payments", async () => {
  const { data: category } = await manager.client
    .from("bill_categories")
    .select("id")
    .eq("mess_id", mess)
    .limit(1)
    .single()
    .throwOnError();
  const { data: id } = await manager.client
    .rpc("save_bill", {
      p_id: null as unknown as string,
      p_month_id: month,
      p_category_id: category.id,
      p_amount: 10_000,
      p_note: "",
      p_paid_by: managerRow,
      p_recurring: true,
      p_shares: { [managerRow]: 4_000, [memberRow]: 6_000 },
    })
    .throwOnError();
  await manager.client
    .rpc("record_bill_payment", {
      p_bill_id: id!,
      p_member_id: memberRow,
      p_amount: 6_000,
      p_paid_on: dhakaToday(),
    })
    .throwOnError();
  const all = async () => [
    await row("bills", id!),
    (await admin.from("bill_shares").select("*").eq("bill_id", id!)).data?.sort(
      (a, b) => a.amount_poisha - b.amount_poisha,
    ),
    (await admin.from("bill_payments").select("*").eq("bill_id", id!)).data,
  ];
  const before = await all();
  await remove(manager.client, "bills", id!);
  expect((await undo(manager.client, "bills", id!)).error).toBeNull();
  expect(await all()).toEqual(before);
});

it("only for the person who deleted it, and only for 10 minutes", async () => {
  const id = await addBazar(manager.client, null);
  await remove(manager.client, "bazar_entries", id);
  expect((await undo(member.client, "bazar_entries", id)).error?.message).toBe(
    "undo_expired",
  );
  await admin
    .from("audit_log")
    .update({ created_at: new Date(Date.now() - 11 * 60_000).toISOString() })
    .match({ row_id: id, action: "DELETE" })
    .throwOnError();
  expect((await undo(manager.client, "bazar_entries", id)).error?.message).toBe(
    "undo_expired",
  );
  expect(await row("bazar_entries", id)).toBeNull();
});

it("not into a closed month, and not for other tables", async () => {
  const id = await addBazar(manager.client, null);
  await remove(manager.client, "bazar_entries", id);
  await admin
    .from("months")
    .update({ status: "closed" })
    .eq("id", month)
    .throwOnError();
  expect((await undo(manager.client, "bazar_entries", id)).error?.message).toBe(
    "month_closed",
  );
  await admin
    .from("months")
    .update({ status: "open" })
    .eq("id", month)
    .throwOnError();
  expect((await undo(manager.client, "mess_members", id)).error?.message).toBe(
    "undo_expired",
  );
});

it("the error log is for the server only", async () => {
  expect(
    (
      await manager.client.rpc("log_app_error", {
        p_place: "x",
        p_message: "y",
      })
    ).error,
  ).not.toBeNull();
  const read = await manager.client.from("app_errors").select("*");
  expect(read.data ?? []).toEqual([]);
  const place = `test-${mess}`;
  for (let i = 0; i < 2; i++)
    await admin
      .rpc("log_app_error", { p_place: place, p_message: "same" })
      .throwOnError();
  const { data } = await admin
    .from("app_errors")
    .select("count")
    .eq("place", place);
  expect(data).toEqual([{ count: 2 }]);
  await admin.from("app_errors").delete().eq("place", place);
});

it("keeps a deleted bazar's photo for undo, then the nightly job clears it", async () => {
  const { API_URL, SECRET_KEY } = JSON.parse(
    execSync("npx supabase status -o json", {
      stdio: ["ignore", "pipe", "ignore"],
    }).toString(),
  );
  process.env.NEXT_PUBLIC_SUPABASE_URL = API_URL;
  process.env.SUPABASE_SECRET_KEY = SECRET_KEY;
  const { removeDeletedReceipts } = await import("@/lib/deleted-receipts");
  const photo = async (name: string) => {
    const path = `${mess}/${name}.png`;
    await admin.storage
      .from("receipts")
      .upload(path, new Blob(["x"], { type: "image/png" }));
    const id = await addBazar(manager.client, null);
    await admin
      .from("bazar_entries")
      .update({ receipt_path: path })
      .eq("id", id)
      .throwOnError();
    await remove(manager.client, "bazar_entries", id);
    return id;
  };
  const left = async () =>
    (await admin.storage.from("receipts").list(mess)).data
      ?.map((f) => f.name)
      .sort();
  const age = (id: string) =>
    admin
      .from("audit_log")
      .update({ created_at: new Date(Date.now() - 2 * 3600_000).toISOString() })
      .match({ row_id: id, action: "DELETE" })
      .throwOnError();
  const undone = await photo("undone");
  await undo(manager.client, "bazar_entries", undone).throwOnError();
  await age(undone);
  await age(await photo("old"));
  await photo("just-now");
  expect(await left()).toEqual(["just-now.png", "old.png", "undone.png"]);
  await removeDeletedReceipts();
  expect(await left()).toEqual(["just-now.png", "undone.png"]);
});
